/* Fault scenarios, hints and verification — window.NetSim.faultScenarios */
window.NetSim = window.NetSim || {};
(function (NS) {
  const E = () => NS.packetEngine;
  const T = (st, srcId, protocol, dstIp) => E().simulateTraffic(st, { srcId, protocol, dstIp });
  const SRV = '192.168.50.10';
  const LAPTOP_MAC = '00:1A:2B:30:00:99';

  function res(ok, message, partial) { return { ok, message, partial: !!partial }; }

  const scenarios = [
    {
      id: 'l1-shutdown', number: 1, title: 'Shutdown Interface', layerBadge: 'L1/L2',
      ticketTitle: 'Server segment unreachable from every client',
      ticketDescription: 'Nobody in the branch can reach Linux-Web-DB-Server (192.168.50.10). Local LAN traffic between clients still works. A critical router interface is suspected.',
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: SRV },
      apply(st) { st.devices['core-router'].interfaces['FastEthernet0/1'].adminUp = false; },
      verify(st) {
        const r = T(st, 'pc-1', 'ICMP', SRV);
        return r.success ? res(true, 'PC-1 can ping the server again.') : res(false, 'PC-1 → server still fails: ' + r.dropReason);
      },
      hints: [
        'Layer 1 (Physical) on Core-Router. The failure is on a link/interface, not in addressing or services.',
        'Click Core-Router and run: show ip interface brief — look at the Status / Protocol columns.',
        'Core-Router FastEthernet0/1 is "administratively down". Fix: configure terminal → interface FastEthernet0/1 → no shutdown.'
      ],
      summary: {
        rootCause: 'Core-Router FastEthernet0/1 (the server-facing interface) was administratively shut down, so the connected route to 192.168.50.0/24 was withdrawn.',
        fix: 'configure terminal → interface FastEthernet0/1 → no shutdown'
      }
    },
    {
      id: 'l2-trunk', number: 2, title: 'VLAN / Trunk Misconfiguration', layerBadge: 'L2',
      ticketTitle: 'PC-1 cannot reach VLAN 10 hosts across switches',
      ticketDescription: 'PC-1 (VLAN 10) cannot ping Laptop-WiFi (also VLAN 10) or anything beyond Switch-1. Both devices work fine on their own switches. Suspect the switch-to-switch uplink GigabitEthernet0/1.',
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.10.50' },
      apply(st) { const p = st.devices['switch-1'].interfaces['GigabitEthernet0/1']; p.vlanMode = 'access'; p.accessVlan = 1; },
      verify(st) {
        const a = T(st, 'pc-1', 'ICMP', '192.168.10.50');
        const b = T(st, 'pc-1', 'ICMP', SRV);
        const p = st.devices['switch-1'].interfaces['GigabitEthernet0/1'];
        if (a.success && b.success && p.vlanMode === 'trunk' && p.trunkAllowed.includes(10)) return res(true, 'VLAN 10 now crosses the trunk.');
        return res(false, 'Still broken: ' + (a.dropReason || b.dropReason || 'uplink is not a trunk allowing VLAN 10'));
      },
      hints: [
        'Layer 2 (Data Link) between Switch-1 and Switch-2. IP addressing is fine; frames are discarded by a switch.',
        'On Switch-1 run: show interface trunk and show running-config — is GigabitEthernet0/1 really a trunk?',
        'Switch-1 GigabitEthernet0/1 is in "switchport mode access". Fix: configure terminal → interface GigabitEthernet0/1 → switchport mode trunk.'
      ],
      summary: {
        rootCause: 'Switch-1 uplink GigabitEthernet0/1 was configured as an access port (VLAN 1) while Switch-2 expected an 802.1Q trunk, so tagged VLAN 10/20 frames were discarded.',
        fix: 'configure terminal → interface GigabitEthernet0/1 → switchport mode trunk'
      }
    },
    {
      id: 'l3-gateway', number: 3, title: 'Wrong Default Gateway', layerBadge: 'L3',
      ticketTitle: 'PC-1 reaches local hosts but nothing remote',
      ticketDescription: 'PC-1 can still ping Laptop-WiFi (192.168.10.50) but cannot reach the server or PC-2. Other users are unaffected.',
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: SRV },
      apply(st) { st.devices['pc-1'].interfaces.Ethernet0.gateway = '192.168.10.254'; },
      verify(st) {
        const a = T(st, 'pc-1', 'ICMP', SRV);
        const b = T(st, 'pc-1', 'ICMP', '192.168.20.10');
        return a.success && b.success ? res(true, 'PC-1 reaches remote subnets again.') : res(false, 'Remote traffic still fails: ' + (a.dropReason || b.dropReason));
      },
      hints: [
        'Layer 3 (Network) on PC-1. Notice that pinging a host in its own subnet works.',
        'On PC-1 run ipconfig /all and compare the Default Gateway with Core-Router "show ip interface brief" (sub-interface Fa0/0.10).',
        'PC-1 gateway is 192.168.10.254 but the router owns 192.168.10.1. Fix: netsh interface ip set address Ethernet0 static 192.168.10.10 255.255.255.0 192.168.10.1 (or use the IPv4 Adapter tab).'
      ],
      summary: {
        rootCause: 'PC-1 had default gateway 192.168.10.254; no device owns that address, so ARP for the gateway failed and all off-subnet packets died at PC-1.',
        fix: 'netsh interface ip set address Ethernet0 static 192.168.10.10 255.255.255.0 192.168.10.1'
      }
    },
    {
      id: 'l3-rogue-dhcp', number: 4, title: 'Rogue DHCP on Cascaded Router', layerBadge: 'L3/Services',
      ticketTitle: 'Wi-Fi clients get 192.168.1.x and have no connectivity',
      ticketDescription: 'Laptop-WiFi receives 192.168.1.100 with gateway 192.168.1.1 and cannot reach the server. Wireless-Router-2 was recently cascaded into the LAN via its LAN port.',
      defaultTest: { srcId: 'laptop-wifi', protocol: 'ICMP', dstIp: SRV },
      apply(st) {
        const wr = st.devices['wireless-router-2'];
        wr.portMode = 'LAN'; wr.dhcpEnabled = true;
        const f = st.devices['laptop-wifi'].interfaces['Wi-Fi0'];
        Object.assign(f, { ip: '192.168.1.100', mask: '255.255.255.0', gateway: '192.168.1.1', dns: '192.168.1.1', dhcpServer: '192.168.1.1' });
      },
      verify(st) {
        const wr = st.devices['wireless-router-2'];
        const f = st.devices['laptop-wifi'].interfaces['Wi-Fi0'];
        if (wr.dhcpEnabled) return res(false, 'Wireless-Router-2 DHCP server is still enabled.');
        if (!/^192\.168\.10\./.test(f.ip)) return res(false, 'Rogue DHCP is disabled, but Laptop-WiFi still holds the bad lease (' + f.ip + '). Run ipconfig /release then ipconfig /renew on Laptop-WiFi.', true);
        const r = T(st, 'laptop-wifi', 'ICMP', SRV);
        return r.success ? res(true, 'Laptop-WiFi has a valid lease and reaches the server.') : res(false, 'Laptop still fails: ' + r.dropReason);
      },
      hints: [
        'Layer 3 / DHCP services. Look at Wireless-Router-2 and the addressing handed to Laptop-WiFi.',
        'On Laptop-WiFi run ipconfig /all — which DHCP Server issued the lease? Is 192.168.1.1 part of your VLAN 10 design?',
        'Open Wireless-Router-2 (Web Admin 192.168.1.1) → disable the DHCP Server → Save. Then on Laptop-WiFi: ipconfig /release and ipconfig /renew.'
      ],
      summary: {
        rootCause: 'Wireless-Router-2 was cabled LAN-to-LAN with its own DHCP server still enabled. It answered DHCPDISCOVER first and leased 192.168.1.100 / gateway 192.168.1.1, a router with no route to the real network.',
        fix: 'Web Admin: DHCP Server → Disabled → Save; Laptop-WiFi: ipconfig /release, ipconfig /renew'
      }
    },
    {
      id: 'l4-firewall', number: 5, title: 'Firewall Blocking Service Port', layerBadge: 'L4',
      ticketTitle: 'Server pings fine but web & Oracle time out',
      ticketDescription: 'Ping to 192.168.50.10 succeeds, yet HTTP (80) and Oracle listener (1521) connections time out from every client.',
      defaultTest: { srcId: 'pc-1', protocol: 'SQL', dstIp: SRV },
      apply(st) { const u = st.devices['linux-server'].ufw; u.rules = u.rules.filter((r) => r.port !== 80 && r.port !== 1521); },
      verify(st) {
        const h = T(st, 'pc-1', 'HTTP', SRV), s = T(st, 'pc-1', 'SQL', SRV);
        if (h.success && s.success) return res(true, 'HTTP and Oracle ports are reachable.');
        if (h.success || s.success) return res(false, 'Partially fixed: ' + (h.success ? 'HTTP 80 works' : 'Oracle 1521 works') + ', but ' + (h.success ? '1521' : '80') + '/tcp is still blocked.', true);
        return res(false, 'Ports 80 and 1521 are still blocked.');
      },
      hints: [
        'Layer 4 (Transport) on Linux-Web-DB-Server. ICMP works, so L1–L3 are healthy.',
        'On the server run: sudo ufw status, ss -tulpn and systemctl status oracle-listener.',
        'ufw has no ALLOW rule for 80/tcp and 1521/tcp. Fix: sudo ufw allow 80/tcp and sudo ufw allow 1521/tcp.'
      ],
      summary: {
        rootCause: 'ufw (default deny incoming) lacked ALLOW rules for 80/tcp and 1521/tcp, so TCP SYNs were silently dropped while ICMP was still permitted.',
        fix: 'sudo ufw allow 80/tcp ; sudo ufw allow 1521/tcp'
      }
    },
    {
      id: 'l2-mac-filter', number: 6, title: 'MAC Filter Lockout', layerBadge: 'L2/Wireless',
      ticketTitle: 'Laptop-WiFi cannot associate to the Wi-Fi network',
      ticketDescription: 'Laptop-WiFi sees the SSID but gets no network access at all. Wired users are fine. Wireless-Router-2 security settings were changed yesterday.',
      defaultTest: { srcId: 'laptop-wifi', protocol: 'ICMP', dstIp: SRV },
      apply(st) { const wr = st.devices['wireless-router-2']; wr.macFilterEnabled = true; wr.macFilterMode = 'permit'; wr.macFilterList = ['AA:BB:CC:11:22:33']; },
      verify(st) {
        const r = T(st, 'laptop-wifi', 'ICMP', SRV);
        return r.success ? res(true, 'Laptop-WiFi is associated and reaches the server.') : res(false, 'Laptop-WiFi still fails: ' + r.dropReason);
      },
      hints: [
        'Layer 2 (Wireless Data Link) between Laptop-WiFi and Wireless-Router-2.',
        'On Laptop-WiFi run netsh wlan show interfaces and ipconfig /all to read the adapter MAC (' + LAPTOP_MAC + ').',
        'Open Wireless-Router-2 → MAC Filter is in Permit mode and the laptop MAC is not whitelisted. Add ' + LAPTOP_MAC + ' (or disable the filter) and Save.'
      ],
      summary: {
        rootCause: 'Wireless-Router-2 MAC filtering was in Permit (Allow) mode with a whitelist that did not contain the laptop MAC ' + LAPTOP_MAC + ', so the association was rejected at Layer 2.',
        fix: 'Web Admin → Wireless MAC Filter → add ' + LAPTOP_MAC + ' to the whitelist (or disable filtering) → Save'
      }
    }
  ];

  function byId(id) { return scenarios.find((s) => s.id === id); }
  function inject(state, id) { const s = byId(id); s.apply(state); state.faultId = id; return s; }
  function verify(state) { const s = byId(state.faultId); return s ? s.verify(state) : null; }
  function randomId() { return scenarios[Math.floor(Math.random() * scenarios.length)].id; }

  NS.faultScenarios = { scenarios, byId, inject, verify, randomId };
})(window.NetSim);
