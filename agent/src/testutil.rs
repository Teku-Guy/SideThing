//! Helpers shared by this crate's tests: a temporary folder that removes
//! itself, and a small XML reader, so the task definition is checked the way
//! Task Scheduler reads it back rather than searched for as text.
//!
//! Nothing here is Windows-only: the definition is only text, and only Windows
//! refuses to move a file that is still open, which the log tests lean on.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

/// A folder under the system's temporary folder, removed again when the test
/// that made one finishes. Every test writes only inside its own, and tests run
/// side by side, so the name carries the test's tag and a count as well as the
/// process's own number.
pub struct TempDir {
    path: PathBuf,
}

impl TempDir {
    pub fn new(tag: &str) -> TempDir {
        static COUNT: AtomicUsize = AtomicUsize::new(0);
        let path = std::env::temp_dir().join(format!(
            "sidething-agent-{tag}-{}-{}",
            std::process::id(),
            COUNT.fetch_add(1, Ordering::Relaxed)
        ));
        // A run that was killed part way through can leave the folder behind.
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).expect("the test could not make its temporary folder");
        TempDir { path }
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn join(&self, name: impl AsRef<Path>) -> PathBuf {
        self.path.join(name)
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        // Whatever a test left behind goes with it. An open file would hold the
        // folder on Windows, so a test that keeps a file open closes it first.
        let _ = fs::remove_dir_all(&self.path);
    }
}

/// One element of a document: its attributes, the elements inside it, and the
/// text written directly inside it, with the entities the writer escapes turned
/// back into what they stand for.
pub struct Xml {
    pub name: String,
    pub attributes: Vec<(String, String)>,
    pub children: Vec<Xml>,
    pub text: String,
}

impl Xml {
    /// The child named `name`, or none when the element holds no such child —
    /// which is how a setting that was left out, or named wrongly, shows up.
    pub fn child(&self, name: &str) -> Option<&Xml> {
        self.children.iter().find(|child| child.name == name)
    }

    pub fn attribute(&self, name: &str) -> &str {
        self.attributes
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
            .unwrap_or("")
    }

    /// The text of the only element at this path, or "" when any step of it is
    /// missing.
    pub fn text_at(&self, path: &[&str]) -> String {
        match self.follow(path) {
            Some(found) => found.text.clone(),
            None => String::new(),
        }
    }

    /// The attribute of the only element at this path, or "" when any step of
    /// it is missing.
    pub fn attribute_at(&self, path: &[&str], attribute: &str) -> String {
        match self.follow(path) {
            Some(found) => found.attribute(attribute).to_string(),
            None => String::new(),
        }
    }

    fn follow(&self, path: &[&str]) -> Option<&Xml> {
        let (first, rest) = path.split_first()?;
        let found = self.child(first)?;
        if rest.is_empty() {
            return Some(found);
        }
        found.follow(rest)
    }
}

/// Read back what a definition wrote: the UTF-16 little endian bytes undone
/// first, then the XML inside, so a definition that came out unreadable fails
/// here rather than looking empty.
pub fn read_document(bytes: &[u8]) -> Xml {
    let text = utf16_text(bytes).expect("the definition is not UTF-16 little endian with a mark");
    parse_document(&text)
}

/// What the bytes after the byte order mark hold, or nothing at all when they
/// do not start with the little-endian mark or stop mid-character.
pub fn utf16_text(bytes: &[u8]) -> Option<String> {
    if bytes.len() < 2
        || bytes[0] != 0xFF
        || bytes[1] != 0xFE
        || !(bytes.len() - 2).is_multiple_of(2)
    {
        return None;
    }
    let characters: Vec<u16> = bytes[2..]
        .chunks(2)
        .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
        .collect();
    String::from_utf16(&characters).ok()
}

/// Parse a document into elements. Only what a Task Scheduler export needs:
/// the declaration, elements, attributes, text, self-closing tags, and the five
/// entities `task::escape` writes.
fn parse_document(text: &str) -> Xml {
    let mut parser = Parser { text, at: 0 };
    parser.skip_declaration();
    parser.element()
}

/// Where a tag's name stops.
fn is_name_end(character: char) -> bool {
    matches!(character, '>' | '/') || character.is_whitespace()
}

/// Where an attribute's name stops.
fn is_attribute_end(character: char) -> bool {
    is_name_end(character) || character == '='
}

struct Parser<'a> {
    text: &'a str,
    at: usize,
}

impl<'a> Parser<'a> {
    /// What is left to read. The text outlives the parser, so this stays usable
    /// across the moves of `at` that follow.
    fn rest(&self) -> &'a str {
        &self.text[self.at..]
    }

    fn skip_declaration(&mut self) {
        self.skip_space();
        if let Some(end) = self
            .rest()
            .strip_prefix("<?")
            .and_then(|start| start.find("?>"))
        {
            self.at += 2 + end + 2;
        }
    }

    fn skip_space(&mut self) {
        while self.rest().starts_with(char::is_whitespace) {
            self.at += 1;
        }
    }

    /// Read one element, from its `<` to its `>`. The text of an element is
    /// only what comes directly inside it, so a value always lands on the
    /// element the tests name.
    fn element(&mut self) -> Xml {
        self.skip_space();
        if !self.rest().starts_with('<') {
            panic!("the definition was expected to hold an element here");
        }
        self.at += 1;
        let name = self.take(is_name_end);
        let attributes = self.attributes();
        self.skip_space();
        if let Some(rest) = self.rest().strip_prefix("/>") {
            self.at = self.text.len() - rest.len();
            return Xml {
                name,
                attributes,
                children: vec![],
                text: String::new(),
            };
        }
        let rest = self
            .rest()
            .strip_prefix('>')
            .expect("an element was left open in the definition");
        self.at = self.text.len() - rest.len();

        let mut children = vec![];
        let mut text = String::new();
        loop {
            let rest = self.rest();
            if let Some(closing) = rest.strip_prefix("</") {
                let end = closing
                    .find('>')
                    .expect("an element was closed without naming itself");
                self.at += 2 + end + 1;
                return Xml {
                    name,
                    attributes,
                    children,
                    text: unescape(text.trim()),
                };
            }
            if rest.starts_with('<') {
                children.push(self.element());
                continue;
            }
            let end = rest
                .find('<')
                .expect("the definition stopped in the middle of an element");
            text.push_str(&rest[..end]);
            self.at += end;
        }
    }

    fn attributes(&mut self) -> Vec<(String, String)> {
        let mut found = vec![];
        loop {
            self.skip_space();
            let rest = self.rest();
            if rest.starts_with('>') || rest.starts_with("/>") || rest.is_empty() {
                return found;
            }
            let name = self.take(is_attribute_end);
            // Past the `=` between the name and its value: taking a prefix of a
            // slice does not move the reader along, so this has to say so.
            let value = if self.rest().starts_with('=') {
                self.at += 1;
                self.quoted()
            } else {
                String::new()
            };
            found.push((name, value));
        }
    }

    fn quoted(&mut self) -> String {
        let rest = self
            .rest()
            .strip_prefix('"')
            .expect("an attribute value was expected");
        let end = rest
            .find('"')
            .expect("an attribute value was left open in the definition");
        // Past the closing quote: one for the opening quote this slice left out,
        // and one for the closing quote itself.
        self.at += end + 2;
        unescape(&rest[..end])
    }

    fn take(&mut self, stop: impl Fn(char) -> bool) -> String {
        let rest = self.rest();
        let end = rest.find(stop).unwrap_or(rest.len());
        self.at += end;
        rest[..end].to_string()
    }
}

/// Turn back what `task::escape` wrote, so a path with an `&` in it comes out
/// as the path that went in.
fn unescape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('&') {
        out.push_str(&rest[..at]);
        let after = &rest[at..];
        let (entity, held) = match after {
            _ if after.starts_with("&amp;") => ("&amp;", "&"),
            _ if after.starts_with("&lt;") => ("&lt;", "<"),
            _ if after.starts_with("&gt;") => ("&gt;", ">"),
            _ if after.starts_with("&quot;") => ("&quot;", "\""),
            _ if after.starts_with("&apos;") => ("&apos;", "'"),
            _ => {
                out.push('&');
                rest = &rest[at + 1..];
                continue;
            }
        };
        out.push_str(held);
        rest = &after[entity.len()..];
    }
    out.push_str(rest);
    out
}

/// The task definition read back in Task Scheduler's own element names. A
/// setting the definition leaves out, or names wrongly, reads back as "".
pub struct TaskFile(pub Xml);

impl TaskFile {
    pub fn read(bytes: &[u8]) -> TaskFile {
        TaskFile(read_document(bytes))
    }

    pub fn version(&self) -> String {
        self.0.attribute("version").to_string()
    }

    pub fn logon_user(&self) -> String {
        self.0.text_at(&["Triggers", "LogonTrigger", "UserId"])
    }

    /// "" when there is no Duration, which is what keeps the check going for
    /// good.
    pub fn check_duration(&self) -> String {
        self.0
            .text_at(&["Triggers", "TimeTrigger", "Repetition", "Duration"])
    }

    pub fn principal_id(&self) -> String {
        self.0.attribute_at(&["Principals", "Principal"], "id")
    }

    pub fn principal_user(&self) -> String {
        self.0.text_at(&["Principals", "Principal", "UserId"])
    }

    /// Both "" when there is no RestartOnFailure at all.
    pub fn restart_on_failure(&self) -> (String, String) {
        (
            self.0
                .text_at(&["Settings", "RestartOnFailure", "Interval"]),
            self.0.text_at(&["Settings", "RestartOnFailure", "Count"]),
        )
    }

    pub fn actions_context(&self) -> String {
        self.0.attribute_at(&["Actions"], "Context")
    }

    pub fn command(&self) -> String {
        self.0.text_at(&["Actions", "Exec", "Command"])
    }
}
