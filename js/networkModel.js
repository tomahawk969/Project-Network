/* Baseline network state, Packet Tracer topology builder, curriculum presets & link evaluation — window.NetSim.networkModel */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils;

  function swPort(name, o) {
    return Object.assign({
      name, kind: 'switchport', adminUp: true, vlanMode: 'access', accessVlan: 1,
      trunkAllowed: [1, 10, 20], nativeVlan: 1, description: '',
      portSecurity: { enabled: false, sticky: false, maxMacs: 1, violation: 'shutdown', macs: [], violations: 0, errDisabled: false }
    }, o || {});
  }
  function trunkPort(name, o) {
    return swPort(name, Object.assign({ vlanMode: 'trunk', trunkAllowed: [10, 20] }, o || {}));
  }
  function macHex(n, pfx) {
    const h = (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
    return '00:1A:2B:' + pfx + ':' + h;
  }

  function createBaselineState() {
    const devices = {
      'pc-1': {
        id: 'pc-1', name: 'PC-1', subtitle: 'Admin - VLAN 10', type: 'windows', os: 'windows', primary: 'Ethernet0', x: 130, y: 100,
        interfaces: { Ethernet0: { name: 'Ethernet0', adminUp: true, mac: '00:1A:2B:10:00:01', ip: '192.168.10.10', mask: '255.255.255.0', gateway: '192.168.10.1', dns: '192.168.50.10', dhcp: false, dhcpServer: null } }
      },
      'pc-2': {
        id: 'pc-2', name: 'PC-2', subtitle: 'Staff - VLAN 20', type: 'windows', os: 'windows', primary: 'Ethernet0', x: 130, y: 265,
        interfaces: { Ethernet0: { name: 'Ethernet0', adminUp: true, mac: '00:1A:2B:20:00:02', ip: '192.168.20.10', mask: '255.255.255.0', gateway: '192.168.20.1', dns: '192.168.50.10', dhcp: false, dhcpServer: null } }
      },
      'laptop-wifi': {
        id: 'laptop-wifi', name: 'Laptop-WiFi', subtitle: 'Wireless client', type: 'windows', os: 'windows', primary: 'Wi-Fi0', wireless: true, x: 130, y: 435,
        wifi: { ssid: 'Corp-Branch-WiFi', profile: 'Corp-Branch-WiFi', signal: '92%', channel: 6, radio: '802.11n' },
        interfaces: { 'Wi-Fi0': { name: 'Wi-Fi0', adminUp: true, mac: '00:1A:2B:30:00:99', ip: '192.168.10.50', mask: '255.255.255.0', gateway: '192.168.10.1', dns: '192.168.50.10', dhcp: true, dhcpServer: '192.168.10.1' } }
      },
      'switch-1': {
        id: 'switch-1', name: 'Switch-1', subtitle: 'Cisco 2960', type: 'cisco-switch', os: 'ios', hostname: 'Switch-1', x: 360, y: 100,
        vtp: { mode: 'server', domain: '', password: '', revision: 0 },
        vlans: { 1: 'default', 10: 'Admin', 20: 'Staff' },
        interfaces: {
          'FastEthernet0/1': swPort('FastEthernet0/1', { accessVlan: 10, mac: '00:1A:2B:51:00:01' }),
          'FastEthernet0/2': swPort('FastEthernet0/2', { accessVlan: 10, mac: '00:1A:2B:51:00:02' }),
          'FastEthernet0/3': swPort('FastEthernet0/3', { accessVlan: 10, mac: '00:1A:2B:51:00:03' }),
          'FastEthernet0/4': swPort('FastEthernet0/4', { accessVlan: 10, mac: '00:1A:2B:51:00:04' }),
          'GigabitEthernet0/1': trunkPort('GigabitEthernet0/1', { mac: '00:1A:2B:51:00:11' }),
          'GigabitEthernet0/2': swPort('GigabitEthernet0/2', { accessVlan: 1, mac: '00:1A:2B:51:00:12' })
        }
      },
      'switch-2': {
        id: 'switch-2', name: 'Switch-2', subtitle: 'Cisco 2960', type: 'cisco-switch', os: 'ios', hostname: 'Switch-2', x: 540, y: 265,
        vtp: { mode: 'server', domain: '', password: '', revision: 0 },
        vlans: { 1: 'default', 10: 'Admin', 20: 'Staff' },
        interfaces: {
          'GigabitEthernet0/1': trunkPort('GigabitEthernet0/1', { mac: '00:1A:2B:52:00:11' }),
          'FastEthernet0/1': swPort('FastEthernet0/1', { accessVlan: 10, mac: '00:1A:2B:52:00:01' }),
          'FastEthernet0/2': swPort('FastEthernet0/2', { accessVlan: 20, mac: '00:1A:2B:52:00:02' }),
          'FastEthernet0/3': swPort('FastEthernet0/3', { accessVlan: 10, mac: '00:1A:2B:52:00:03' }),
          'FastEthernet0/4': swPort('FastEthernet0/4', { accessVlan: 20, mac: '00:1A:2B:52:00:04' }),
          'GigabitEthernet0/2': trunkPort('GigabitEthernet0/2', { mac: '00:1A:2B:52:00:12' })
        }
      },
      'wireless-router-2': {
        id: 'wireless-router-2', name: 'Wireless-Router-2', subtitle: 'Cascaded AP/Router', type: 'wireless-router', os: 'web', x: 360, y: 435,
        portMode: 'LAN', lanIp: '192.168.1.1', lanMask: '255.255.255.0', dhcpEnabled: false, dhcpPoolStart: '192.168.1.100',
        ssid: 'Corp-Branch-WiFi', ssidBroadcast: true, security: 'WPA2-PSK', passphrase: 'BranchNet2026!',
        macFilterEnabled: false, macFilterMode: 'permit', macFilterList: ['AA:BB:CC:11:22:33'],
        interfaces: {
          LAN1: { name: 'LAN1', adminUp: true, mac: '00:1A:2B:AA:00:01' },
          LAN2: { name: 'LAN2', adminUp: true, mac: '00:1A:2B:AA:00:03' },
          WLAN0: { name: 'WLAN0', adminUp: true, mac: '00:1A:2B:AA:00:02' }
        }
      },
      'core-router': {
        id: 'core-router', name: 'Core-Router', subtitle: 'Cisco 1841', type: 'cisco-router', os: 'ios', hostname: 'Core-Router', x: 790, y: 265,
        staticRoutes: [],
        interfaces: {
          'FastEthernet0/0': { name: 'FastEthernet0/0', kind: 'router', adminUp: true, mac: '00:1A:2B:CC:00:01', ip: null, mask: null, description: '' },
          'FastEthernet0/0.10': { name: 'FastEthernet0/0.10', kind: 'router', parent: 'FastEthernet0/0', vlan: 10, adminUp: true, mac: '00:1A:2B:CC:00:01', ip: '192.168.10.1', mask: '255.255.255.0', description: '' },
          'FastEthernet0/0.20': { name: 'FastEthernet0/0.20', kind: 'router', parent: 'FastEthernet0/0', vlan: 20, adminUp: true, mac: '00:1A:2B:CC:00:01', ip: '192.168.20.1', mask: '255.255.255.0', description: '' },
          'FastEthernet0/1': { name: 'FastEthernet0/1', kind: 'router', adminUp: true, mac: '00:1A:2B:CC:00:02', ip: '192.168.50.1', mask: '255.255.255.0', description: '' },
          'FastEthernet0/2': { name: 'FastEthernet0/2', kind: 'router', adminUp: true, mac: '00:1A:2B:CC:00:03', ip: null, mask: null, description: '' }
        },
        dhcpPools: {
          10: { name: 'VLAN10', network: '192.168.10.0', mask: '255.255.255.0', offer: '192.168.10.50', gateway: '192.168.10.1', dns: '192.168.50.10' },
          20: { name: 'VLAN20', network: '192.168.20.0', mask: '255.255.255.0', offer: '192.168.20.50', gateway: '192.168.20.1', dns: '192.168.50.10' }
        }
      },
      'linux-server': {
        id: 'linux-server', name: 'Linux-Web-DB-Server', subtitle: 'Ubuntu · HTTP:80 · Oracle:1521', type: 'linux-server', os: 'linux', primary: 'eth0', hostname: 'ubuntu-web-db', x: 910, y: 435,
        interfaces: { eth0: { name: 'eth0', adminUp: true, mac: '00:1A:2B:50:00:10', ip: '192.168.50.10', mask: '255.255.255.0', gateway: '192.168.50.1', dns: '8.8.8.8', dhcp: false } },
        ufw: {
          enabled: true, allowIcmp: true,
          rules: [
            { port: 22, proto: 'tcp', action: 'ALLOW' },
            { port: 80, proto: 'tcp', action: 'ALLOW' },
            { port: 1521, proto: 'tcp', action: 'ALLOW' }
          ]
        },
        services: {
          sshd: { unit: 'ssh', running: true, port: 22, proto: 'tcp', proc: 'sshd', desc: 'OpenBSD Secure Shell server' },
          nginx: { unit: 'nginx', running: true, port: 80, proto: 'tcp', proc: 'nginx', desc: 'A high performance web server' },
          'oracle-listener': { unit: 'oracle-listener', running: true, port: 1521, proto: 'tcp', proc: 'tnslsnr', desc: 'Oracle Net Listener (XE)' }
        }
      }
    };
    const links = [
      { id: 'L1', a: { dev: 'pc-1', iface: 'Ethernet0' }, b: { dev: 'switch-1', iface: 'FastEthernet0/1' }, cableType: 'straight' },
      { id: 'L2', a: { dev: 'switch-1', iface: 'GigabitEthernet0/1' }, b: { dev: 'switch-2', iface: 'GigabitEthernet0/1' }, cableType: 'crossover' },
      { id: 'L3', a: { dev: 'pc-2', iface: 'Ethernet0' }, b: { dev: 'switch-2', iface: 'FastEthernet0/2' }, cableType: 'straight' },
      { id: 'L4', a: { dev: 'wireless-router-2', iface: 'LAN1' }, b: { dev: 'switch-2', iface: 'FastEthernet0/3' }, cableType: 'crossover' },
      { id: 'L5', a: { dev: 'switch-2', iface: 'GigabitEthernet0/2' }, b: { dev: 'core-router', iface: 'FastEthernet0/0' }, cableType: 'straight' },
      { id: 'L6', a: { dev: 'core-router', iface: 'FastEthernet0/1' }, b: { dev: 'linux-server', iface: 'eth0' }, cableType: 'crossover' },
      { id: 'L7', a: { dev: 'wireless-router-2', iface: 'WLAN0' }, b: { dev: 'laptop-wifi', iface: 'Wi-Fi0' }, wireless: true, cableType: 'wireless' }
    ];
    return {
      devices, links, notes: [], faultId: null,
      seq: { pc: 3, laptop: 2, sw: 3, sw2950: 1, l3sw: 1, rt: 2, r1941: 1, wr: 3, srv: 2, ptsrv: 1, link: 8, note: 1 }
    };
  }

  function createBlankState() {
    return {
      devices: {}, links: [], notes: [], faultId: null,
      seq: { pc: 1, laptop: 1, sw: 1, sw2950: 1, l3sw: 1, rt: 1, r1941: 1, wr: 1, srv: 1, ptsrv: 1, link: 1, note: 1 }
    };
  }

  function ensureSeq(state) {
    if (!state.seq) state.seq = { pc: 10, laptop: 10, sw: 10, sw2950: 10, l3sw: 10, rt: 10, r1941: 10, wr: 10, srv: 10, ptsrv: 10, link: 20, note: 10 };
    if (state.seq.l3sw == null) state.seq.l3sw = 1;
    if (state.seq.sw2950 == null) state.seq.sw2950 = 1;
    if (state.seq.r1941 == null) state.seq.r1941 = 1;
    if (state.seq.ptsrv == null) state.seq.ptsrv = 1;
    if (!state.notes) state.notes = [];
    return state.seq;
  }

  function usedIps(state) {
    const s = new Set();
    Object.values(state.devices).forEach((d) => Object.values(d.interfaces).forEach((f) => { if (f.ip) s.add(f.ip); }));
    return s;
  }
  function nextHostIp(state, prefix, startOctet) {
    const used = usedIps(state);
    for (let i = startOctet; i < 250; i++) { const ip = prefix + '.' + i; if (!used.has(ip)) return ip; }
    return prefix + '.' + startOctet;
  }

  function createDevice(state, kind, x, y) {
    const seq = ensureSeq(state);
    const px = Math.round(Math.max(60, Math.min(980, x || 520)));
    const py = Math.round(Math.max(50, Math.min(480, y || 270)));
    let d;
    if (kind === 'pc') {
      const n = seq.pc++, id = 'pc-' + n;
      d = {
        id, name: 'PC-' + n, subtitle: 'Workstation', type: 'windows', os: 'windows', primary: 'Ethernet0', x: px, y: py,
        interfaces: { Ethernet0: { name: 'Ethernet0', adminUp: true, mac: macHex(n, '10:00'), ip: nextHostIp(state, '192.168.10', 10 + n), mask: '255.255.255.0', gateway: '192.168.10.1', dns: '192.168.50.10', dhcp: false, dhcpServer: null } }
      };
    } else if (kind === 'laptop') {
      const n = seq.laptop++, id = 'laptop-' + n;
      d = {
        id, name: 'Laptop-' + n, subtitle: 'Wireless client', type: 'windows', os: 'windows', primary: 'Wi-Fi0', wireless: true, x: px, y: py,
        wifi: { ssid: 'Corp-Branch-WiFi', profile: 'Corp-Branch-WiFi', signal: '90%', channel: 6, radio: '802.11n' },
        interfaces: { 'Wi-Fi0': { name: 'Wi-Fi0', adminUp: true, mac: macHex(150 + n, '30:00'), ip: nextHostIp(state, '192.168.10', 50 + n), mask: '255.255.255.0', gateway: '192.168.10.1', dns: '192.168.50.10', dhcp: true, dhcpServer: '192.168.10.1' } }
      };
    } else if (kind === 'switch') {
      const n = seq.sw++, id = 'switch-' + n;
      const pfx = (50 + n).toString(16).toUpperCase().padStart(2, '0') + ':00';
      d = {
        id, name: 'Switch-' + n, subtitle: 'Cisco 2960', type: 'cisco-switch', os: 'ios', hostname: 'Switch-' + n, x: px, y: py,
        vtp: { mode: 'server', domain: '', password: '', revision: 0 },
        vlans: { 1: 'default' },
        interfaces: {
          'FastEthernet0/1': swPort('FastEthernet0/1', { accessVlan: 1, mac: macHex(1, pfx) }),
          'FastEthernet0/2': swPort('FastEthernet0/2', { accessVlan: 1, mac: macHex(2, pfx) }),
          'FastEthernet0/3': swPort('FastEthernet0/3', { accessVlan: 1, mac: macHex(3, pfx) }),
          'FastEthernet0/4': swPort('FastEthernet0/4', { accessVlan: 1, mac: macHex(4, pfx) }),
          'GigabitEthernet0/1': swPort('GigabitEthernet0/1', { accessVlan: 1, mac: macHex(11, pfx) }),
          'GigabitEthernet0/2': swPort('GigabitEthernet0/2', { accessVlan: 1, mac: macHex(12, pfx) })
        }
      };
    } else if (kind === 'switch-2950') {
      const n = seq.sw2950++, id = 'switch-2950-' + n;
      const pfx = (80 + n).toString(16).toUpperCase().padStart(2, '0') + ':00';
      const ifaces = {};
      for (let i = 1; i <= 24; i++) ifaces['FastEthernet0/' + i] = swPort('FastEthernet0/' + i, { accessVlan: 1, mac: macHex(i, pfx) });
      d = {
        id, name: 'Switch2950-' + n, subtitle: 'Cisco 2950-24', type: 'cisco-switch', model: '2950-24', os: 'ios', hostname: 'Switch2950-' + n, x: px, y: py,
        vtp: { mode: 'server', domain: '', password: '', revision: 0 },
        vlans: { 1: 'default' },
        interfaces: ifaces
      };
    } else if (kind === 'router-1941') {
      const n = seq.r1941++, id = 'router-1941-' + n;
      const pfx = (200 + n).toString(16).toUpperCase().padStart(2, '0') + ':00';
      d = {
        id, name: 'Router1941-' + n, subtitle: 'Cisco 1941 ISR', type: 'cisco-router', model: '1941', os: 'ios', hostname: 'Router1941-' + n, x: px, y: py,
        staticRoutes: [], dhcpPools: {}, dhcpExcluded: [], ospf: null, acls: {}, ssh: {}, security: {},
        interfaces: {
          'GigabitEthernet0/0': { name: 'GigabitEthernet0/0', kind: 'router', adminUp: true, mac: macHex(1, pfx), ip: null, mask: null, description: '' },
          'GigabitEthernet0/1': { name: 'GigabitEthernet0/1', kind: 'router', adminUp: true, mac: macHex(2, pfx), ip: null, mask: null, description: '' }
        }
      };
    } else if (kind === 'pt-server') {
      const n = seq.ptsrv++, id = 'pt-server-' + n;
      const ip = nextHostIp(state, '192.168.50', 20 + n);
      d = {
        id, name: 'Server-PT-' + n, subtitle: 'PT Server · HTTP/DHCP/DNS/Mail', type: 'pt-server', os: 'pt-server', primary: 'FastEthernet0', hostname: 'Server-PT-' + n, x: px, y: py,
        interfaces: { FastEthernet0: { name: 'FastEthernet0', adminUp: true, mac: macHex(20 + n, '60:00'), ip, mask: '255.255.255.0', gateway: '192.168.50.1', dns: '127.0.0.1', dhcp: false } },
        ptServices: defaultPtServices(ip)
      };
    } else if (kind === 'l3switch') {
      const n = seq.l3sw++, id = 'l3switch-' + n;
      const pfx = (70 + n).toString(16).toUpperCase().padStart(2, '0') + ':00';
      d = {
        id, name: 'L3-Switch-' + n, subtitle: 'Cisco 3560-24PS', type: 'cisco-l3switch', os: 'ios', hostname: 'L3-Switch-' + n, x: px, y: py,
        ipRouting: false, staticRoutes: [], dhcpPools: {},
        vtp: { mode: 'server', domain: '', password: '', revision: 0 },
        vlans: { 1: 'default' },
        interfaces: {
          'FastEthernet0/1': swPort('FastEthernet0/1', { accessVlan: 1, mac: macHex(1, pfx) }),
          'FastEthernet0/2': swPort('FastEthernet0/2', { accessVlan: 1, mac: macHex(2, pfx) }),
          'FastEthernet0/3': swPort('FastEthernet0/3', { accessVlan: 1, mac: macHex(3, pfx) }),
          'FastEthernet0/4': swPort('FastEthernet0/4', { accessVlan: 1, mac: macHex(4, pfx) }),
          'GigabitEthernet0/1': swPort('GigabitEthernet0/1', { accessVlan: 1, mac: macHex(11, pfx) }),
          'GigabitEthernet0/2': swPort('GigabitEthernet0/2', { accessVlan: 1, mac: macHex(12, pfx) })
        }
      };
    } else if (kind === 'router') {
      const n = seq.rt++, id = 'router-' + n;
      const pfx = (190 + n).toString(16).toUpperCase().padStart(2, '0') + ':00';
      d = {
        id, name: 'Router-' + n, subtitle: 'Cisco 1841', type: 'cisco-router', os: 'ios', hostname: 'Router-' + n, x: px, y: py,
        staticRoutes: [], dhcpPools: {},
        interfaces: {
          'FastEthernet0/0': { name: 'FastEthernet0/0', kind: 'router', adminUp: true, mac: macHex(1, pfx), ip: null, mask: null, description: '' },
          'FastEthernet0/1': { name: 'FastEthernet0/1', kind: 'router', adminUp: true, mac: macHex(2, pfx), ip: null, mask: null, description: '' },
          'FastEthernet0/2': { name: 'FastEthernet0/2', kind: 'router', adminUp: true, mac: macHex(3, pfx), ip: null, mask: null, description: '' }
        }
      };
    } else if (kind === 'wireless-router') {
      const n = seq.wr++, id = 'wireless-router-' + n;
      const pfx = (160 + n).toString(16).toUpperCase().padStart(2, '0') + ':00';
      d = {
        id, name: 'Wireless-AP-' + n, subtitle: 'Cascaded AP/Router', type: 'wireless-router', os: 'web', x: px, y: py,
        portMode: 'LAN', lanIp: '192.168.1.' + n, lanMask: '255.255.255.0', dhcpEnabled: false, dhcpPoolStart: '192.168.1.100',
        ssid: 'Corp-Branch-WiFi', ssidBroadcast: true, security: 'WPA2-PSK', passphrase: 'BranchNet2026!',
        macFilterEnabled: false, macFilterMode: 'permit', macFilterList: [],
        interfaces: {
          LAN1: { name: 'LAN1', adminUp: true, mac: macHex(1, pfx) },
          LAN2: { name: 'LAN2', adminUp: true, mac: macHex(3, pfx) },
          WLAN0: { name: 'WLAN0', adminUp: true, mac: macHex(2, pfx) }
        }
      };
    } else if (kind === 'server') {
      const n = seq.srv++, id = 'linux-server-' + n;
      d = {
        id, name: 'Linux-Server-' + n, subtitle: 'Ubuntu · HTTP:80 · Oracle:1521', type: 'linux-server', os: 'linux', primary: 'eth0', hostname: 'ubuntu-srv-' + n, x: px, y: py,
        interfaces: { eth0: { name: 'eth0', adminUp: true, mac: macHex(16 + n, '50:00'), ip: nextHostIp(state, '192.168.50', 10 + n), mask: '255.255.255.0', gateway: '192.168.50.1', dns: '8.8.8.8', dhcp: false } },
        ufw: { enabled: true, allowIcmp: true, rules: [{ port: 22, proto: 'tcp', action: 'ALLOW' }, { port: 80, proto: 'tcp', action: 'ALLOW' }, { port: 1521, proto: 'tcp', action: 'ALLOW' }] },
        services: {
          sshd: { unit: 'ssh', running: true, port: 22, proto: 'tcp', proc: 'sshd', desc: 'OpenBSD Secure Shell server' },
          nginx: { unit: 'nginx', running: true, port: 80, proto: 'tcp', proc: 'nginx', desc: 'A high performance web server' },
          'oracle-listener': { unit: 'oracle-listener', running: true, port: 1521, proto: 'tcp', proc: 'tnslsnr', desc: 'Oracle Net Listener (XE)' }
        }
      };
    } else return null;
    state.devices[d.id] = d;
    return d;
  }

  function isSwitchType(t) { return t === 'cisco-switch' || t === 'cisco-l3switch'; }

  function isPortUsed(state, devId, ifName) {
    const dev = state.devices[devId];
    if (dev && dev.type === 'wireless-router' && ifName === 'WLAN0') return false;
    return state.links.some((l) => (l.a.dev === devId && l.a.iface === ifName) || (l.b.dev === devId && l.b.iface === ifName));
  }

  function getFreePorts(state, devId, cableType) {
    const d = state.devices[devId];
    if (!d) return [];
    const wantWireless = cableType === 'wireless';
    return Object.keys(d.interfaces).filter((n) => {
      const f = d.interfaces[n];
      if (f.parent || f.kind === 'svi') return false;
      const isW = n === 'WLAN0' || n === 'Wi-Fi0';
      if (wantWireless !== isW) return false;
      return !isPortUsed(state, devId, n);
    });
  }

  function addLink(state, devA, ifA, devB, ifB, cableType) {
    const seq = ensureSeq(state);
    if (!devA || !devB || devA === devB) return { ok: false, error: 'Cannot connect a device to itself' };
    const A = state.devices[devA], B = state.devices[devB];
    if (!A || !B || !A.interfaces[ifA] || !B.interfaces[ifB]) return { ok: false, error: 'Invalid port' };
    if (isPortUsed(state, devA, ifA)) return { ok: false, error: A.name + ' ' + ifA + ' is already connected' };
    if (isPortUsed(state, devB, ifB)) return { ok: false, error: B.name + ' ' + ifB + ' is already connected' };
    if (state.links.some((l) => (l.a.dev === devA && l.b.dev === devB) || (l.a.dev === devB && l.b.dev === devA))) {
      return { ok: false, error: 'Link already exists between ' + A.name + ' and ' + B.name };
    }
    const wireless = cableType === 'wireless' || ifA === 'WLAN0' || ifB === 'WLAN0' || ifA === 'Wi-Fi0' || ifB === 'Wi-Fi0';
    const link = { id: 'L' + (seq.link++), a: { dev: devA, iface: ifA }, b: { dev: devB, iface: ifB }, wireless, cableType: wireless ? 'wireless' : (cableType || 'straight') };
    state.links.push(link);
    return { ok: true, link };
  }

  function portCableGroup(dev, ifName) {
    if (ifName === 'WLAN0' || ifName === 'Wi-Fi0') return 'wireless';
    if (isSwitchType(dev.type)) return 'switch';
    if (dev.type === 'wireless-router' && /^LAN/i.test(ifName || '')) return 'switch';
    return 'host';
  }
  function requiredCableType(devA, ifA, devB, ifB) {
    const ga = portCableGroup(devA, ifA), gb = portCableGroup(devB, ifB);
    if (ga === 'wireless' || gb === 'wireless') return 'wireless';
    return ga === gb ? 'crossover' : 'straight';
  }

  function autoConnect(state, devAId, devBId) {
    const A = state.devices[devAId], B = state.devices[devBId];
    if (!A || !B || devAId === devBId) return { ok: false, error: 'Select two different devices' };
    const isWiFiPair = (A.wireless && B.type === 'wireless-router') || (B.wireless && A.type === 'wireless-router');
    const pa = getFreePorts(state, devAId, isWiFiPair ? 'wireless' : 'wired');
    const pb = getFreePorts(state, devBId, isWiFiPair ? 'wireless' : 'wired');
    if (!pa.length) return { ok: false, error: 'No free compatible ports on ' + A.name };
    if (!pb.length) return { ok: false, error: 'No free compatible ports on ' + B.name };
    const pick = (list, dev, other) => (isSwitchType(dev.type) && (isSwitchType(other.type) || other.type === 'cisco-router'))
      ? (list.find((p) => p.startsWith('Gigabit')) || list[0])
      : (list.find((p) => p.startsWith('FastEthernet')) || list[0]);
    const ifA = pick(pa, A, B), ifB = pick(pb, B, A);
    const cType = requiredCableType(A, ifA, B, ifB);
    return addLink(state, devAId, ifA, devBId, ifB, cType);
  }

  function removeDevice(state, devId) {
    if (!state.devices[devId]) return false;
    delete state.devices[devId];
    state.links = state.links.filter((l) => l.a.dev !== devId && l.b.dev !== devId);
    return true;
  }

  function removeLink(state, linkId) {
    const n = state.links.length;
    state.links = state.links.filter((l) => l.id !== linkId);
    return state.links.length !== n;
  }

  function addNote(state, x, y, text) {
    const seq = ensureSeq(state);
    const n = { id: 'N' + (seq.note++), x: Math.round(x), y: Math.round(y), text: String(text || 'Note').slice(0, 80) };
    state.notes.push(n);
    return n;
  }
  function updateNote(state, id, text) { const n = (state.notes || []).find((x) => x.id === id); if (n) n.text = String(text || '').slice(0, 80); }
  function removeNote(state, id) { state.notes = (state.notes || []).filter((x) => x.id !== id); }

  /* VTP synchronization from VTP server switch across trunk links */
  function syncVtp(state, srcId) {
    const src = state.devices[srcId];
    if (!src || !isSwitchType(src.type) || !src.vtp) return [];
    let srv = src;
    if (src.vtp.mode === 'client') {
      // Find reachable VTP server with matching domain & password
      const q = [srcId], seen = new Set([srcId]);
      srv = null;
      while (q.length) {
        const cid = q.shift(), cdev = state.devices[cid];
        if (cid !== srcId && cdev && isSwitchType(cdev.type) && cdev.vtp && cdev.vtp.mode === 'server' && cdev.vtp.domain && cdev.vtp.domain === src.vtp.domain && cdev.vtp.password === src.vtp.password) {
          srv = cdev; break;
        }
        state.links.forEach((l) => {
          const nid = l.a.dev === cid ? l.b.dev : l.b.dev === cid ? l.a.dev : null;
          if (!nid || seen.has(nid)) return;
          const a = state.devices[l.a.dev], b = state.devices[l.b.dev];
          if (a && b && isSwitchType(a.type) && isSwitchType(b.type) && a.interfaces[l.a.iface].vlanMode === 'trunk' && b.interfaces[l.b.iface].vlanMode === 'trunk') {
            seen.add(nid); q.push(nid);
          }
        });
      }
      if (!srv) return [];
    }
    if (srv.vtp.mode !== 'server' || !srv.vtp.domain) return [];
    const synced = [], q = [srv.id], seen = new Set([srv.id]);
    while (q.length) {
      const cid = q.shift();
      state.links.forEach((l) => {
        const nid = l.a.dev === cid ? l.b.dev : l.b.dev === cid ? l.a.dev : null;
        if (!nid || seen.has(nid)) return;
        const nd = state.devices[nid];
        const a = state.devices[l.a.dev], b = state.devices[l.b.dev];
        if (!nd || !isSwitchType(nd.type) || !a || !b) return;
        const ia = a.interfaces[l.a.iface], ib = b.interfaces[l.b.iface];
        if (ia.vlanMode !== 'trunk' || ib.vlanMode !== 'trunk' || !ia.adminUp || !ib.adminUp) return;
        seen.add(nid);
        q.push(nid);
        if (nd.vtp && nd.vtp.mode === 'client' && nd.vtp.domain === srv.vtp.domain && nd.vtp.password === srv.vtp.password) {
          nd.vlans = JSON.parse(JSON.stringify(srv.vlans));
          nd.vtp.revision = srv.vtp.revision;
          synced.push(nd.id);
        }
      });
    }
    return synced;
  }

  /* Curriculum Lab Presets (from ICT Lecture Slides 3.3, 3.4, 4.1, 4.2) */
  function createVtpPortSecLab() {
    const st = createBlankState();
    const sw0 = createDevice(st, 'switch', 500, 175); sw0.name = 'Switch0'; sw0.hostname = 'Switch0';
    const sw1 = createDevice(st, 'switch', 500, 385); sw1.name = 'Switch1'; sw1.hostname = 'Switch1';
    const pc1 = createDevice(st, 'pc', 180, 175); pc1.name = 'PC1'; pc1.interfaces.Ethernet0.ip = '192.168.10.10'; pc1.interfaces.Ethernet0.gateway = null;
    const pc2 = createDevice(st, 'pc', 820, 175); pc2.name = 'PC2'; pc2.interfaces.Ethernet0.ip = '192.168.10.20'; pc2.interfaces.Ethernet0.gateway = null;
    const pc3 = createDevice(st, 'pc', 350, 65); pc3.name = 'PC3'; pc3.interfaces.Ethernet0.ip = '192.168.10.30'; pc3.interfaces.Ethernet0.gateway = null;
    const pc4 = createDevice(st, 'pc', 180, 385); pc4.name = 'PC4'; pc4.interfaces.Ethernet0.ip = '192.168.10.40'; pc4.interfaces.Ethernet0.gateway = null;
    const pc5 = createDevice(st, 'pc', 820, 385); pc5.name = 'PC5'; pc5.interfaces.Ethernet0.ip = '192.168.10.50'; pc5.interfaces.Ethernet0.gateway = null;
    sw0.vlans = { 1: 'default', 10: 'Admin', 20: 'Staff' };
    sw1.vlans = { 1: 'default', 10: 'Admin', 20: 'Staff' };
    sw0.interfaces['FastEthernet0/1'].accessVlan = 10;
    sw0.interfaces['FastEthernet0/2'].accessVlan = 20;
    sw0.interfaces['FastEthernet0/3'].accessVlan = 10;
    sw0.interfaces['GigabitEthernet0/1'].vlanMode = 'trunk';
    sw0.interfaces['GigabitEthernet0/1'].trunkAllowed = [1, 10, 20];
    sw1.interfaces['FastEthernet0/1'].accessVlan = 10;
    sw1.interfaces['FastEthernet0/2'].accessVlan = 20;
    sw1.interfaces['GigabitEthernet0/1'].vlanMode = 'trunk';
    sw1.interfaces['GigabitEthernet0/1'].trunkAllowed = [1, 10, 20];
    addLink(st, pc1.id, 'Ethernet0', sw0.id, 'FastEthernet0/1', 'straight');
    addLink(st, pc2.id, 'Ethernet0', sw0.id, 'FastEthernet0/2', 'straight');
    addLink(st, pc3.id, 'Ethernet0', sw0.id, 'FastEthernet0/3', 'straight');
    addLink(st, sw0.id, 'GigabitEthernet0/1', sw1.id, 'GigabitEthernet0/1', 'crossover');
    addLink(st, pc4.id, 'Ethernet0', sw1.id, 'FastEthernet0/1', 'straight');
    addLink(st, pc5.id, 'Ethernet0', sw1.id, 'FastEthernet0/2', 'straight');
    addNote(st, 420, 32, 'Slide 3.3 / 3.4: VTP & Port-Security Lab');
    return st;
  }

  function createRouterGatewayLab() {
    const st = createBlankState();
    const r0 = createDevice(st, 'router', 520, 220); r0.name = 'Router0'; r0.hostname = 'Router0';
    const pc0 = createDevice(st, 'pc', 210, 300); pc0.name = 'PC0';
    pc0.interfaces.Ethernet0.ip = '192.168.10.10'; pc0.interfaces.Ethernet0.gateway = '192.168.10.1';
    const pc1 = createDevice(st, 'pc', 830, 300); pc1.name = 'PC1';
    pc1.interfaces.Ethernet0.ip = '192.168.20.20'; pc1.interfaces.Ethernet0.gateway = '192.168.20.1';
    addLink(st, pc0.id, 'Ethernet0', r0.id, 'FastEthernet0/0', 'crossover');
    addLink(st, r0.id, 'FastEthernet0/1', pc1.id, 'Ethernet0', 'crossover');
    addNote(st, 380, 90, 'Slide 4.1: Configure Router0 Fa0/0 & Fa0/1 Gateways');
    return st;
  }

  function createL3SwitchLab() {
    const st = createBlankState();
    const l3 = createDevice(st, 'l3switch', 520, 130); l3.name = 'Multilayer-Switch0'; l3.hostname = 'Switch';
    const sw0 = createDevice(st, 'switch', 520, 320); sw0.name = 'Switch0'; sw0.hostname = 'Switch0';
    const pc1 = createDevice(st, 'pc', 210, 320); pc1.name = 'PC1';
    pc1.interfaces.Ethernet0.ip = '192.168.10.10'; pc1.interfaces.Ethernet0.gateway = '192.168.10.1';
    const pc2 = createDevice(st, 'pc', 830, 320); pc2.name = 'PC2';
    pc2.interfaces.Ethernet0.ip = '192.168.20.20'; pc2.interfaces.Ethernet0.gateway = '192.168.20.1';
    l3.vlans = { 1: 'default', 10: 'Admin', 20: 'Staff' };
    sw0.vlans = { 1: 'default', 10: 'Admin', 20: 'Staff' };
    sw0.interfaces['FastEthernet0/1'].accessVlan = 10;
    sw0.interfaces['FastEthernet0/2'].accessVlan = 20;
    sw0.interfaces['FastEthernet0/3'].vlanMode = 'trunk';
    sw0.interfaces['FastEthernet0/3'].trunkAllowed = [10, 20];
    l3.interfaces['FastEthernet0/3'].vlanMode = 'trunk';
    l3.interfaces['FastEthernet0/3'].trunkAllowed = [1, 10, 20];
    addLink(st, pc1.id, 'Ethernet0', sw0.id, 'FastEthernet0/1', 'straight');
    addLink(st, pc2.id, 'Ethernet0', sw0.id, 'FastEthernet0/2', 'straight');
    addLink(st, sw0.id, 'FastEthernet0/3', l3.id, 'FastEthernet0/3', 'crossover');
    addNote(st, 360, 45, 'Slide 4.2: Layer 3 Switch Inter-VLAN Routing (VLAN 10 & 20)');
    return st;
  }

  function exportState(state) { return JSON.stringify(state, null, 2); }
  function importState(jsonStr) {
    const obj = JSON.parse(jsonStr);
    if (!obj || typeof obj !== 'object' || !obj.devices || !Array.isArray(obj.links)) throw new Error('Invalid topology');
    if (!Array.isArray(obj.notes)) obj.notes = [];
    ensureSeq(obj);
    return obj;
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function primaryIface(dev) { return dev && dev.primary ? dev.interfaces[dev.primary] : null; }

  function findDeviceByIp(state, ip) {
    if (!U.isValidIp(ip)) return null;
    for (const id of Object.keys(state.devices)) {
      const d = state.devices[id];
      if (d.type === 'wireless-router') {
        if (d.lanIp === ip) return { device: d, iface: d.interfaces.LAN1, ifaceName: 'LAN1' };
        continue;
      }
      for (const n of Object.keys(d.interfaces)) {
        const f = d.interfaces[n];
        if (f.ip === ip) return { device: d, iface: f, ifaceName: n };
      }
    }
    return null;
  }

  function linkBetween(state, idA, idB) {
    for (const l of state.links) {
      if (l.a.dev === idA && l.b.dev === idB) return { link: l, aIface: l.a.iface, bIface: l.b.iface };
      if (l.a.dev === idB && l.b.dev === idA) return { link: l, aIface: l.b.iface, bIface: l.a.iface };
    }
    return null;
  }

  function macFilterBlocks(wr, mac) {
    if (!wr || !wr.macFilterEnabled) return false;
    const m = U.normalizeMac(mac);
    const inList = (wr.macFilterList || []).map(U.normalizeMac).includes(m);
    return wr.macFilterMode === 'permit' ? !inList : inList;
  }

  function activeNonDefaultVlans() {
    const s = new Set();
    for (let i = 0; i < arguments.length; i++) {
      const dev = arguments[i];
      if (!dev || !dev.interfaces) continue;
      Object.values(dev.interfaces).forEach((f) => {
        if (f.kind === 'switchport' && f.vlanMode === 'access' && f.accessVlan && f.accessVlan !== 1) s.add(f.accessVlan);
        else if (f.kind === 'svi' && f.ip && /^Vlan(\d+)$/i.test(f.name)) {
          const vid = +f.name.slice(4);
          if (vid && vid !== 1) s.add(vid);
        }
      });
    }
    return Array.from(s);
  }

  function trunkProblem(swIf, vlans) {
    if (swIf.vlanMode !== 'trunk') return 'port is in ' + swIf.vlanMode + ' mode (trunk expected)';
    for (const v of vlans) if (!swIf.trunkAllowed.includes(v)) return 'VLAN ' + v + ' not in allowed list';
    return null;
  }

  function evaluateLinkStatus(state, link) {
    const A = state.devices[link.a.dev], B = state.devices[link.b.dev];
    if (!A || !B) return { status: 'down', reason: 'Endpoint missing' };
    if (A.poweredOn === false) return { status: 'down', poweredOff: true, reason: A.name + ' is powered off' };
    if (B.poweredOn === false) return { status: 'down', poweredOff: true, reason: B.name + ' is powered off' };
    const ia = A.interfaces[link.a.iface], ib = B.interfaces[link.b.iface];
    if (!ia || !ib) return { status: 'down', reason: 'Interface missing' };
    if (ia.portSecurity && ia.portSecurity.errDisabled) return { status: 'down', reason: A.name + ' ' + link.a.iface + ' is err-disabled (Port-Security violation)' };
    if (ib.portSecurity && ib.portSecurity.errDisabled) return { status: 'down', reason: B.name + ' ' + link.b.iface + ' is err-disabled (Port-Security violation)' };
    if (ia.adminUp === false) return { status: 'down', reason: A.name + ' ' + link.a.iface + ' is administratively down' };
    if (ib.adminUp === false) return { status: 'down', reason: B.name + ' ' + link.b.iface + ' is administratively down' };
    if (!link.wireless && link.cableType && link.cableType !== 'auto') {
      const req = requiredCableType(A, link.a.iface, B, link.b.iface);
      if (link.cableType !== req) {
        return {
          status: 'down', cableMismatch: true, expectedCable: req, actualCable: link.cableType,
          reason: NS.i18n ? NS.i18n.t('linkCableMismatch', { a: A.name, b: B.name, actual: link.cableType, expected: req }) : ('Wrong cable (' + link.cableType + ', expected ' + req + ')')
        };
      }
    }
    if (link.wireless) {
      const wr = A.type === 'wireless-router' ? A : B;
      const cl = A.type === 'wireless-router' ? B : A;
      const pf = primaryIface(cl);
      if (pf && wr.type === 'wireless-router' && macFilterBlocks(wr, pf.mac)) return { status: 'down', reason: 'MAC filter (' + wr.macFilterMode + ') rejects ' + pf.mac };
      return { status: 'up', reason: 'Associated to ' + (wr.ssid || 'Wi-Fi') };
    }
    if (isSwitchType(A.type) && isSwitchType(B.type)) {
      if (ia.vlanMode !== ib.vlanMode) return { status: 'warning', reason: 'Trunk mismatch: ' + A.name + ' ' + ia.vlanMode + ' / ' + B.name + ' ' + ib.vlanMode };
      if (ia.vlanMode === 'trunk') {
        const req = activeNonDefaultVlans(A, B);
        const need = req.length ? req : [1];
        const p = trunkProblem(ia, need) || trunkProblem(ib, need);
        if (p) return { status: 'warning', reason: 'Trunk VLAN issue: ' + p };
      } else if (ia.accessVlan !== ib.accessVlan) {
        return { status: 'warning', reason: 'VLAN mismatch: ' + A.name + ' VLAN ' + ia.accessVlan + ' / ' + B.name + ' VLAN ' + ib.accessVlan };
      }
    }
    if ((isSwitchType(A.type) && B.type === 'cisco-router') || (isSwitchType(B.type) && A.type === 'cisco-router')) {
      const swDev = isSwitchType(A.type) ? A : B;
      const rtDev = isSwitchType(A.type) ? B : A;
      const sw = isSwitchType(A.type) ? ia : ib;
      const rtIfName = isSwitchType(A.type) ? link.b.iface : link.a.iface;
      const subVlans = [...new Set(Object.values(rtDev.interfaces || {}).filter((f) => f.parent === rtIfName && f.vlan).map((f) => f.vlan))];
      if (subVlans.length) {
        const p = trunkProblem(sw, subVlans);
        if (p) return { status: 'warning', reason: 'Trunk to router: ' + p };
      } else if (sw.vlanMode === 'trunk') {
        const req = activeNonDefaultVlans(swDev);
        const p = trunkProblem(sw, req.length ? req : [1]);
        if (p) return { status: 'warning', reason: 'Trunk to router: ' + p };
      }
    }
    if (A.type === 'wireless-router' || B.type === 'wireless-router') {
      const wr = A.type === 'wireless-router' ? A : B;
      if (wr.portMode === 'LAN' && wr.dhcpEnabled) return { status: 'warning', reason: 'Rogue DHCP server active on LAN port of ' + wr.name };
    }
    return { status: 'up', reason: 'Link up' };
  }

  function evaluateAllLinks(state) {
    const out = {};
    for (const l of state.links) out[l.id] = evaluateLinkStatus(state, l);
    return out;
  }

  function getBroadcastDomainEndpoints(state, startDevId, startIfName) {
    const startDev = state.devices[startDevId];
    if (!startDev) return [];
    const startIf = startDev.interfaces[startIfName];
    if (!startIf) return [];
    const physStart = startIf.parent || startIfName;
    const endpoints = [];
    const seenEp = new Set();
    const recordEp = (dev, ifName) => {
      const key = dev.type === 'wireless-router' ? dev.id : (dev.id + ':' + ifName);
      if (seenEp.has(key)) return;
      seenEp.add(key);
      const iface = dev.interfaces[ifName];
      endpoints.push({ device: dev, ifaceName: ifName, iface, ip: dev.type === 'wireless-router' ? dev.lanIp : (iface && iface.ip) });
    };
    recordEp(startDev, startIfName);

    const visited = new Set();
    const q = [];
    if (startIf.kind === 'svi' && startIf.vlan) {
      Object.values(startDev.interfaces).forEach((outIf) => {
        if (outIf.kind !== 'switchport' || outIf.adminUp === false || (outIf.portSecurity && outIf.portSecurity.errDisabled)) return;
        if (outIf.vlanMode === 'access' && outIf.accessVlan === startIf.vlan) q.push({ devId: startDevId, ifName: outIf.name, vlan: startIf.vlan, tagged: false });
        else if (outIf.vlanMode === 'trunk' && outIf.trunkAllowed.includes(startIf.vlan)) q.push({ devId: startDevId, ifName: outIf.name, vlan: startIf.vlan, tagged: startIf.vlan !== outIf.nativeVlan });
      });
    } else {
      q.push({ devId: startDevId, ifName: physStart, vlan: startIf.vlan || null, tagged: !!startIf.vlan });
    }
    while (q.length) {
      const cur = q.shift();
      const l = state.links.find((x) => (x.a.dev === cur.devId && x.a.iface === cur.ifName) || (x.b.dev === cur.devId && x.b.iface === cur.ifName));
      if (!l) continue;
      const lst = evaluateLinkStatus(state, l);
      if (lst.status === 'down') continue;
      const peerId = l.a.dev === cur.devId ? l.b.dev : l.a.dev;
      const peerIfName = l.a.dev === cur.devId ? l.b.iface : l.a.iface;
      const peerDev = state.devices[peerId], peerIf = peerDev && peerDev.interfaces[peerIfName];
      if (!peerDev || !peerIf) continue;

      if (isSwitchType(peerDev.type)) {
        let effVlan = null;
        if (peerIf.vlanMode === 'access') {
          if (cur.tagged) continue;
          effVlan = peerIf.accessVlan;
        } else {
          effVlan = cur.tagged ? cur.vlan : peerIf.nativeVlan;
          if (!peerIf.trunkAllowed.includes(effVlan)) continue;
        }
        if (!peerDev.vlans[effVlan]) continue;
        const vKey = peerId + ':v' + effVlan;
        if (visited.has(vKey)) continue;
        visited.add(vKey);
        Object.values(peerDev.interfaces).forEach((sv) => {
          if (sv.kind === 'svi' && sv.vlan === effVlan && sv.adminUp !== false) recordEp(peerDev, sv.name);
        });
        Object.values(peerDev.interfaces).forEach((outIf) => {
          if (outIf.name === peerIfName || outIf.kind !== 'switchport') return;
          if (outIf.adminUp === false || (outIf.portSecurity && outIf.portSecurity.errDisabled)) return;
          if (outIf.vlanMode === 'access') {
            if (outIf.accessVlan !== effVlan) return;
            q.push({ devId: peerId, ifName: outIf.name, vlan: effVlan, tagged: false });
          } else {
            if (!outIf.trunkAllowed.includes(effVlan)) return;
            q.push({ devId: peerId, ifName: outIf.name, vlan: effVlan, tagged: effVlan !== outIf.nativeVlan });
          }
        });
      } else if (peerDev.type === 'wireless-router') {
        if (peerDev.portMode !== 'LAN') continue;
        recordEp(peerDev, peerIfName);
        const vKey = peerId + ':lan';
        if (visited.has(vKey)) continue;
        visited.add(vKey);
        Object.keys(peerDev.interfaces).forEach((n) => {
          if (n === peerIfName) return;
          const outIf = peerDev.interfaces[n];
          if (outIf && outIf.adminUp !== false) q.push({ devId: peerId, ifName: n, vlan: null, tagged: false });
        });
      } else if (peerDev.type === 'cisco-router') {
        const matchSub = cur.tagged ? Object.values(peerDev.interfaces).find((f) => f.parent === peerIfName && f.vlan === cur.vlan) : peerIf;
        if (matchSub && matchSub.adminUp !== false) recordEp(peerDev, matchSub.name);
      } else {
        recordEp(peerDev, peerIfName);
      }
    }
    return endpoints;
  }

  function defaultPtServices(ip) {
    const sip = ip || '192.168.50.21';
    return {
      http: {
        enabled: true, httpsEnabled: true, port: 80, httpsPort: 443, title: 'PT Web Server',
        files: {
          'index.html': '<h1>Cisco Packet Tracer Server</h1><p>Welcome to Server-PT HTTP Service.</p><p><a href="helloworld.html">Hello World</a> | <a href="image.html">Image Page</a></p>',
          'helloworld.html': '<h2>Hello World!</h2><p>Served live from Server-PT File Manager.</p>',
          'image.html': '<h2>Network Topology Diagram</h2><p>Simulated static media page on Server-PT.</p>'
        }
      },
      dhcp: {
        enabled: false,
        pools: [{ name: 'serverPool', gateway: '192.168.50.1', dns: sip, startIp: '192.168.50.100', mask: '255.255.255.0', maxUsers: 50 }]
      },
      dns: { enabled: true, records: [{ name: 'www.cisco.local', type: 'A', ip: '192.168.50.10' }] },
      syslog: { enabled: true, logs: [] },
      tftp: {
        enabled: true,
        files: {
          'c2960-lanbasek9-mz.bin': '! Cisco 2960 IOS Image (simulated)',
          'c1841-advipservicesk9-mz.bin': '! Cisco 1841 IOS Image (simulated)'
        }
      },
      ftp: {
        enabled: true,
        users: [{ user: 'cisco', pass: 'cisco', r: true, w: true, d: true }],
        files: { 'welcome.txt': 'Welcome to Server-PT FTP Service.\n' }
      },
      email: {
        smtpEnabled: true, pop3Enabled: true, domain: 'lab.local',
        users: [{ user: 'admin', pass: 'cisco' }, { user: 'staff', pass: 'cisco' }],
        mailboxes: { admin: [], staff: [] }
      },
      aaa: {
        enabled: false,
        clients: [{ name: 'Core-Router', ip: '192.168.50.1', secret: 'cisco123', type: 'RADIUS' }],
        users: [{ user: 'netadmin', pass: 'cisco' }]
      },
      ntp: { enabled: true, date: '2026-12-13', time: '12:00:00' }
    };
  }

  function ensurePtServices(d) {
    if (!d) return null;
    const f = primaryIface(d);
    const def = defaultPtServices(f && f.ip);
    if (!d.ptServices) { d.ptServices = def; return d.ptServices; }
    const ps = d.ptServices;
    if (!ps.http) ps.http = def.http;
    else {
      if (ps.http.httpsEnabled == null) ps.http.httpsEnabled = true;
      if (ps.http.port == null) ps.http.port = 80;
      if (ps.http.httpsPort == null) ps.http.httpsPort = 443;
      if (!ps.http.files) {
        ps.http.files = Object.assign({}, def.http.files);
        if (ps.http.body) ps.http.files['index.html'] = ps.http.body;
      }
    }
    if (!ps.dhcp) ps.dhcp = def.dhcp;
    else if (!Array.isArray(ps.dhcp.pools)) {
      ps.dhcp.pools = [{
        name: ps.dhcp.poolName || 'serverPool',
        gateway: ps.dhcp.gateway || '192.168.50.1',
        dns: ps.dhcp.dns || (f && f.ip) || '',
        startIp: ps.dhcp.startIp || '192.168.50.100',
        mask: ps.dhcp.mask || '255.255.255.0',
        maxUsers: ps.dhcp.maxUsers || 50
      }];
    }
    if (!ps.dns) ps.dns = def.dns;
    if (!Array.isArray(ps.dns.records)) ps.dns.records = [];
    if (!ps.syslog) ps.syslog = def.syslog;
    if (!Array.isArray(ps.syslog.logs)) ps.syslog.logs = [];
    if (!ps.tftp) ps.tftp = def.tftp;
    if (!ps.tftp.files) ps.tftp.files = {};
    if (!ps.ftp) ps.ftp = def.ftp;
    if (!Array.isArray(ps.ftp.users)) ps.ftp.users = [];
    if (!ps.ftp.files) ps.ftp.files = {};
    if (!ps.email) ps.email = def.email;
    if (ps.email.smtpEnabled == null) ps.email.smtpEnabled = true;
    if (ps.email.pop3Enabled == null) ps.email.pop3Enabled = true;
    if (!ps.email.domain) ps.email.domain = 'lab.local';
    if (!Array.isArray(ps.email.users)) ps.email.users = [];
    if (!ps.email.mailboxes) ps.email.mailboxes = {};
    if (!ps.aaa) ps.aaa = def.aaa;
    if (!Array.isArray(ps.aaa.clients)) ps.aaa.clients = [];
    if (!Array.isArray(ps.aaa.users)) ps.aaa.users = [];
    if (!ps.ntp) ps.ntp = def.ntp;
    return ps;
  }

  function ensureHostExtras(d) {
    if (!d) return null;
    if (!d.firewall) d.firewall = { enabled: false, rules: [] };
    if (!Array.isArray(d.firewall.rules)) d.firewall.rules = [];
    if (!d.mailConfig) d.mailConfig = { name: d.name || 'User', email: '', incoming: '', outgoing: '', user: '', pass: '' };
    if (!Array.isArray(d.mailInbox)) d.mailInbox = [];
    if (!d.files) d.files = { 'notes.txt': 'Lab notes for ' + (d.name || d.id) + '\n' };
    return d;
  }

  function installRouterModule(state, devId, slotIdx, modType) {
    const dev = state.devices[devId];
    if (!dev || dev.type !== 'cisco-router' || (slotIdx !== 0 && slotIdx !== 1)) return { ok: false, error: 'Invalid router slot' };
    if (dev.poweredOn !== false) return { ok: false, error: NS.i18n ? NS.i18n.t('physErrPowerOn') : 'Cannot add/remove a module when the power is on.' };
    dev.hwicSlots = dev.hwicSlots || [null, null];
    const oldMod = dev.hwicSlots[slotIdx];
    if (oldMod && Array.isArray(oldMod.ports)) {
      oldMod.ports.forEach((pn) => {
        delete dev.interfaces[pn];
        state.links = state.links.filter((l) => !((l.a.dev === devId && l.a.iface === pn) || (l.b.dev === devId && l.b.iface === pn)));
      });
    }
    if (!modType || modType === 'cover') {
      dev.hwicSlots[slotIdx] = null;
      return { ok: true, removed: oldMod ? oldMod.ports : [] };
    }
    if (modType !== 'HWIC-2FE' && modType !== 'HWIC-2GE') return { ok: false, error: 'Unknown module: ' + modType };
    const prefix = modType === 'HWIC-2GE' ? 'GigabitEthernet0/' : 'FastEthernet0/';
    const ports = [];
    let idx = 0;
    while (ports.length < 2 && idx < 32) {
      const cand = prefix + idx;
      if (!dev.interfaces[cand]) ports.push(cand);
      idx++;
    }
    const pfx = (220 + slotIdx * 10 + ports.length).toString(16).toUpperCase().padStart(2, '0') + ':00';
    ports.forEach((pn, k) => {
      dev.interfaces[pn] = { name: pn, kind: 'router', adminUp: true, mac: macHex(k + 1 + slotIdx * 4, pfx), ip: null, mask: null, description: modType };
    });
    dev.hwicSlots[slotIdx] = { type: modType, ports };
    return { ok: true, ports };
  }

  function swapHostNic(state, devId, nicType) {
    const dev = state.devices[devId];
    if (!dev || dev.type !== 'windows') return { ok: false, error: 'Invalid host device' };
    if (dev.poweredOn !== false) return { ok: false, error: NS.i18n ? NS.i18n.t('physErrPowerOn') : 'Cannot add/remove a module when the power is on.' };
    const wantWifi = nicType === 'wireless';
    if (Boolean(dev.wireless) === wantWifi) return { ok: true, primary: dev.primary, unchanged: true };
    const oldName = dev.primary || (dev.wireless ? 'Wi-Fi0' : 'Ethernet0');
    const oldIf = dev.interfaces[oldName] || { adminUp: true, mac: macHex(50, '10:00'), ip: '0.0.0.0', mask: '255.255.255.0', gateway: null, dns: null, dhcp: false, dhcpServer: null };
    state.links = state.links.filter((l) => !((l.a.dev === devId && l.a.iface === oldName) || (l.b.dev === devId && l.b.iface === oldName)));
    dev.wireless = wantWifi;
    dev.primary = wantWifi ? 'Wi-Fi0' : 'Ethernet0';
    dev.interfaces = { [dev.primary]: Object.assign({}, oldIf, { name: dev.primary }) };
    if (wantWifi && !dev.wifi) dev.wifi = { ssid: 'Corp-Branch-WiFi', profile: 'Corp-Branch-WiFi', signal: '92%', channel: 6, radio: '802.11n' };
    return { ok: true, primary: dev.primary };
  }

  function findDuplicateIps(state, devId, ifName, ip) {
    if (!U.isValidIp(ip) || ip === '0.0.0.0') return [];
    const eps = getBroadcastDomainEndpoints(state, devId, ifName);
    return eps.filter((e) => e.ip === ip && !(e.device.id === devId && e.ifaceName === ifName));
  }
  function findIpMatchesInDomain(state, fromDevId, fromIfName, targetIp) {
    if (!U.isValidIp(targetIp) || targetIp === '0.0.0.0') return [];
    const eps = getBroadcastDomainEndpoints(state, fromDevId, fromIfName);
    return eps.filter((e) => e.ip === targetIp);
  }

  NS.networkModel = {
    createBaselineState, createBlankState, createDevice, isPortUsed, getFreePorts, addLink, autoConnect,
    ensurePtServices, ensureHostExtras, installRouterModule, swapHostNic,
    portCableGroup, requiredCableType, getBroadcastDomainEndpoints, findDuplicateIps, findIpMatchesInDomain,
    removeDevice, removeLink, addNote, updateNote, removeNote, exportState, importState,
    syncVtp, createVtpPortSecLab, createRouterGatewayLab, createL3SwitchLab, isSwitchType,
    clone, primaryIface, findDeviceByIp, linkBetween, macFilterBlocks, evaluateLinkStatus, evaluateAllLinks
  };
})(window.NetSim);
