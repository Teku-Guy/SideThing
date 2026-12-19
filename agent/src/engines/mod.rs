//! Inference engine plugins. Each one reports `engine.status`. Read the loaded model live: models change often.

pub struct EngineStatus {
    pub engine: &'static str,
    pub up: bool,
    pub model: Option<String>,
    pub tokens_per_s: Option<f32>,
}

pub trait Engine {
    fn name(&self) -> &'static str;
    /// Base URL, e.g. http://127.0.0.1:8080 for llama.cpp or http://127.0.0.1:<basalt-port> for Basalt.
    fn base_url(&self) -> &str;
    fn poll(&mut self) -> EngineStatus;
}

pub fn all() -> Vec<&'static str> {
    vec!["llama.cpp", "basalt", "strata"]
}
