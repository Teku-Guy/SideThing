//! Deck actions. Defined in config, edited in the companion app.

#[allow(dead_code)]
pub enum Action {
    Launch { target: String, args: Vec<String> },
    Hotkey { keys: Vec<String> },
    Multi { steps: Vec<(Action, u64)> },
    Script { path: String },
}
