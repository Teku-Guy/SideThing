"""Finds every command in a shell block, taken branches or not, without running it.

Knows only the shell the document uses. Anything else (backquotes, here-documents,
`case`, process substitution) raises an error instead of being guessed at."""

import re
from collections import namedtuple

Command = namedtuple("Command", "words assigned redirects")
KEYWORDS = {"if", "then", "elif", "else", "fi", "do", "done", "while", "until", "!", "{", "}"}
ASSIGNMENT = re.compile(r"([A-Za-z_]\w*)\+?=")


class _Reader:
    def __init__(self, text):
        self.text, self.at, self.found = text, 0, []

    def dollar(self):
        """At a `$`: the raw text of the expansion. Commands inside `$( )` are collected."""
        text, start = self.text, self.at
        if text.startswith("$((", start):
            end = text.index("))", start) + 2
            if "$(" in text[start + 3:end]:
                raise ValueError("command inside arithmetic")
            self.at = end
        elif text.startswith("$(", start):
            self.at += 2
            self.list(inside=True)
        elif text.startswith("${", start):
            self.at = text.index("}", start) + 1
            if "$(" in text[start:self.at] or "`" in text[start:self.at]:
                raise ValueError("command inside ${ }")
        else:
            self.at += 1
        return text[start:self.at]

    def word(self):
        text, out = self.text, ""
        while self.at < len(text):
            c = text[self.at]
            if c in " \t\n;&|<>()":
                break
            if c == "`":
                raise ValueError("backquotes")
            if c == "\\":
                raise ValueError("backslash outside quotes")
            if c == "'":
                end = text.index("'", self.at + 1) + 1
                out, self.at = out + text[self.at:end], end
            elif c == '"':
                out, self.at = out + c, self.at + 1
                while text[self.at] != '"':
                    if text[self.at] in "`\\":
                        raise ValueError("backquote or backslash in quotes")
                    if text[self.at] == "$":
                        out += self.dollar()
                    else:
                        out, self.at = out + text[self.at], self.at + 1
                out, self.at = out + '"', self.at + 1
            elif c == "$":
                out += self.dollar()
            else:
                out, self.at = out + c, self.at + 1
        return out

    def list(self, inside=False):
        text, depth = self.text, 0
        words, assigned, redirects = [], [], []

        def finish():
            if words or assigned or redirects:
                self.found.append(Command(tuple(words), tuple(assigned), tuple(redirects)))
            words.clear(), assigned.clear(), redirects.clear()

        while self.at < len(text):
            c = text[self.at]
            if c in " \t":
                self.at += 1
            elif c == "#":
                self.at = (text + "\n").index("\n", self.at)
            elif c in "\n;&|":
                if c == "&" and text[self.at:self.at + 2] != "&&":
                    raise ValueError("background job")
                finish()
                self.at += 1 + (text[self.at:self.at + 2] in ("&&", "||"))
            elif c == "(":
                if len(words) == 1 and text.startswith("()", self.at):
                    words.clear()  # the head of a function; its body is read as commands
                    self.at += 2
                elif words:
                    raise ValueError("unexpected bracket")
                else:
                    depth, self.at = depth + 1, self.at + 1
            elif c == ")":
                finish()
                self.at += 1
                if inside and depth == 0:
                    return
                depth -= 1
            elif c in "<>":
                if text[self.at + 1] in "<>&(|":
                    raise ValueError("unusual redirect")
                self.at += 1
                while text[self.at] in " \t":
                    self.at += 1
                redirects.append((c, self.word()))
            else:
                word = self.word()
                if text[self.at:self.at + 1] in ("<", ">") and word.isdigit():
                    raise ValueError("numbered redirect")
                if not words and word in KEYWORDS:
                    continue
                if not words and ASSIGNMENT.match(word):
                    assigned.append(word)
                else:
                    words.append(word)
        if inside or depth:
            raise ValueError("a bracket is never closed")
        finish()


def commands(text):
    reader = _Reader(text)
    reader.list()
    return reader.found
