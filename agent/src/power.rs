//! Sleep, shutdown, Wake-on-LAN. Maps to `power.command`.

#[allow(dead_code)]
pub enum PowerCommand {
    Sleep,
    Shutdown,
    Wake { mac: [u8; 6] },
}

/// Wake-on-LAN magic packet: 6 x 0xFF then the MAC 16 times.
#[allow(dead_code)]
pub fn magic_packet(mac: [u8; 6]) -> [u8; 102] {
    let mut p = [0xFFu8; 102];
    for i in 0..16 {
        p[6 + i * 6..12 + i * 6].copy_from_slice(&mac);
    }
    p
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn magic_packet_layout() {
        let mac = [1, 2, 3, 4, 5, 6];
        let p = magic_packet(mac);
        assert_eq!(&p[..6], &[0xFF; 6]);
        assert_eq!(&p[6..12], &mac);
        assert_eq!(&p[96..102], &mac);
    }
}
