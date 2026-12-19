//! CPU, RAM and GPU stats. Maps to `stats.snapshot` in protocol/PROTOCOL.md.

#[derive(Debug, Default, Clone)]
pub struct Gpu {
    pub name: String,
    pub usage_pct: f32,
    pub vram_used_mb: u64,
    pub vram_total_mb: u64,
    pub power_w: f32,
    pub temp_c: f32,
}

#[derive(Debug, Default, Clone)]
pub struct Snapshot {
    pub cpu_usage_pct: f32,
    pub cpu_power_w: Option<f32>,
    pub cpu_temp_c: Option<f32>,
    pub ram_used_mb: u64,
    pub ram_total_mb: u64,
    pub gpus: Vec<Gpu>,
}
