//! Side Thing agent. See SPEC.md. Scaffold only: modules define the shapes to fill in.
#![allow(dead_code)] // scaffold: shapes are filled in feature by feature

mod actions;
mod engines;
mod media;
mod power;
mod stats;

fn main() {
    let rig = std::env::var("SIDETHING_RIG").unwrap_or_else(|_| "desktop".to_string());
    println!(
        "sidething-agent {} for rig '{}'",
        env!("CARGO_PKG_VERSION"),
        rig
    );
    // TODO: load config, start the WebSocket server on :7420, start pollers.
    let _ = (stats::Snapshot::default(), media::MediaState::default());
    let _ = engines::all();
    let _ = actions::Action::Launch {
        target: String::new(),
        args: vec![],
    };
    let _ = power::PowerCommand::Sleep;
}
