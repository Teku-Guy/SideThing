//! Windows media sessions (GSMTC). Maps to `media.state` / `media.command`.

#[derive(Debug, Default, Clone)]
pub struct MediaState {
    pub app: String,
    pub title: String,
    pub artist: String,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub playing: bool,
    pub can_seek: bool,
}

#[allow(dead_code)]
pub enum MediaCommand {
    PlayPause,
    Next,
    Prev,
    Seek(u64),
    SkipSeconds(i32),
    Volume(f32),
}
