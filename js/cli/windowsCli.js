/* Windows client CMD emulator — window.NetSim.windowsCli */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel, P = () => NS.packetEngine;
  const L = (text, cls) => ({ text, cls: cls || 'out' });
  const dots = (label, w) => ('   ' + label + ' ' + '. '.repeat(40)).slice(0, w || 38) + ': ';

  function create(deviceId) { return { deviceId, history: [], ssh: null, ftp: null }; }
  function prompt(state, s) {
    if (s.ssh && NS.ciscoCli && state.devices[s.ssh.targetId]) {
      return NS.ciscoCli.prompt(state, s.ssh.ciscoSession);
    }
    if (s.ftp) {
      if (s.ftp.stage === 'user') return 'User (' + s.ftp.serverIp + '):';
      if (s.ftp.stage === 'pass') return 'Password:';
      return 'ftp>';
    }
    return 'C:\\Users\\' + (s.deviceId === 'pc-1' ? 'Admin' : s.deviceId === 'pc-2' ? 'Staff' : 'User') + '>';
  }

  function connectedAp(state, dev) {
    const l = state.links.find((x) => x.wireless && (x.a.dev === dev.id || x.b.dev === dev.id));
    if (!l) return null;
    const apId = l.a.dev === dev.id ? l.b.dev : l.a.dev;
    return state.devices[apId] || null;
  }
  function isAssociated(state, dev) {
    if (!dev.wireless) return true;
    const wr = connectedAp(state, dev);
    if (!wr) return false;
    return !M.macFilterBlocks(wr, M.primaryIface(dev).mac) && wr.interfaces.WLAN0.adminUp;
  }
  function adapterTitle(dev) { return dev.wireless ? 'Wireless LAN adapter Wi-Fi' : 'Ethernet adapter Ethernet0'; }

  function ipconfig(state, dev, all) {
    const f = M.primaryIface(dev), o = ['Windows IP Configuration', ''];
    if (all) {
      o.push(dots('Host Name', 38) + dev.name, dots('Primary Dns Suffix', 38), dots('Node Type', 38) + 'Hybrid', dots('IP Routing Enabled', 38) + 'No', '');
    }
    o.push(adapterTitle(dev) + ':', '');
    const hasIp = f.ip && f.ip !== '0.0.0.0';
    if (!f.adminUp) { o.push('   Media State . . . . . . . . . . . : Media disconnected', '   Connection-specific DNS Suffix  . :'); return o; }
    o.push(dots('Connection-specific DNS Suffix', 36));
    if (all) {
      o.push(dots('Description', 36) + (dev.wireless ? 'Intel(R) Wi-Fi 6 AX201 160MHz' : 'Intel(R) Ethernet Connection I219-V'));
      o.push(dots('Physical Address', 36) + U.macWin(f.mac));
      o.push(dots('DHCP Enabled', 36) + (f.dhcp ? 'Yes' : 'No'));
      o.push(dots('Autoconfiguration Enabled', 36) + 'Yes');
    }
    o.push(dots('IPv4 Address', 36) + (hasIp ? f.ip : '0.0.0.0') + (all && hasIp ? '(Preferred)' : ''));
    o.push(dots('Subnet Mask', 36) + (hasIp ? f.mask : '0.0.0.0'));
    if (all && f.dhcp && hasIp) o.push(dots('Lease Obtained', 36) + 'Saturday, December 12, 2026 12:58:31', dots('Lease Expires', 36) + 'Sunday, December 13, 2026 12:58:31');
    o.push(dots('Default Gateway', 36) + (hasIp && f.gateway ? f.gateway : ''));
    if (all) {
      if (f.dhcp && f.dhcpServer && hasIp) o.push(dots('DHCP Server', 36) + f.dhcpServer);
      o.push(dots('DNS Servers', 36) + (f.dns || ''));
    }
    return o;
  }

  function replyFrom(state, res) {
    const h = res.hops[res.dropHopIndex];
    if (!h) return res.srcIp;
    if (h.ip) return h.ip;
    const d = state.devices[h.deviceId];
    return d.lanIp || res.srcIp;
  }
  function pingLines(state, dev, ip, res) {
    const o = [L('Pinging ' + ip + ' with 32 bytes of data:')];
    const fwdRouters = res.hops.filter((h) => h.dir === 'fwd' && state.devices[h.deviceId].type === 'cisco-router').length;
    const dst = M.findDeviceByIp(state, ip);
    const ttl = (dst && dst.device.type === 'linux-server' ? 64 : dst && dst.device.type === 'cisco-router' ? 255 : 128) - Math.max(0, fwdRouters - (dst && dst.device.type === 'cisco-router' ? 0 : 0)) + (fwdRouters ? 0 : 0);
    const t = fwdRouters ? 2 : 1;
    let msg = null, rf = null;
    if (!res.success) {
      const layer = res.failedLayer, fd = res.failedDeviceId;
      if (layer === 3 && !res.returnPath) { rf = replyFrom(state, res); msg = fd === dev.id ? 'Destination host unreachable.' : 'Destination host unreachable.'; }
      else if (layer === 1 && fd === 'core-router') { rf = replyFrom(state, res); msg = 'Destination net unreachable.'; }
      else msg = 'Request timed out.';
    }
    for (let i = 0; i < 4; i++) {
      if (res.success) o.push(L('Reply from ' + ip + ': bytes=32 time=' + (t + (i % 2)) + 'ms TTL=' + ttl, 'ok'));
      else if (rf) o.push(L('Reply from ' + rf + ': ' + msg, 'err'));
      else o.push(L(msg, 'err'));
    }
    const rec = res.success ? 4 : 0;
    o.push(L(''), L('Ping statistics for ' + ip + ':'), L('    Packets: Sent = 4, Received = ' + rec + ', Lost = ' + (4 - rec) + ' (' + (rec ? 0 : 100) + '% loss),'));
    if (rec) o.push(L('Approximate round trip times in milli-seconds:'), L('    Minimum = ' + t + 'ms, Maximum = ' + (t + 1) + 'ms, Average = ' + t + 'ms'));
    return o;
  }

  function setAddress(state, dev, toks) {
    // toks after "address"
    let t = toks.slice();
    let name = null;
    if (/^name=/i.test(t[0])) { name = t[0].slice(5); if (!name && t[1]) { name = t[1]; t.shift(); } t.shift(); }
    else { name = t.shift(); }
    if (!name) return { lines: [L('The syntax supplied for this command is not valid. Check help for the correct syntax.', 'err')] };
    name = name.replace(/"/g, '');
    const f = M.primaryIface(dev);
    if (!(f.name.toLowerCase().startsWith(name.toLowerCase()) || name.toLowerCase().startsWith(f.name.toLowerCase().replace(/\d+$/, '')))) {
      return { lines: [L('The interface "' + name + '" was not found. Available: ' + f.name, 'err')] };
    }
    const mode = (t.shift() || '').toLowerCase();
    if (mode === 'dhcp') {
      f.dhcp = true;
      const r = P().simulateTraffic(state, { srcId: dev.id, protocol: 'DHCP', mutateDhcp: true });
      return { lines: [L('Ok.', 'ok')], mutated: true, trigger: { result: r } };
    }
    if (mode !== 'static' || t.length < 2) return { lines: [L('The syntax supplied for this command is not valid. Check help for the correct syntax.', 'err'), L('netsh interface ip set address <name> static <ip> <mask> [gateway]', 'dim')] };
    let [ip, mask, gw] = t;
    if (/^address=/i.test(ip)) { ip = ip.slice(8); mask = (t[1] || '').replace(/^mask=/i, ''); gw = (t[2] || '').replace(/^gateway=/i, ''); }
    if (!U.isValidIp(ip)) return { lines: [L('The parameter is incorrect. Invalid IP address: ' + ip, 'err')] };
    if (!U.isValidMask(mask)) return { lines: [L('The parameter is incorrect. Invalid subnet mask: ' + mask, 'err')] };
    if (gw && !U.isValidIp(gw)) return { lines: [L('The parameter is incorrect. Invalid gateway: ' + gw, 'err')] };
    f.dhcp = false; f.ip = ip; f.mask = mask; f.gateway = gw || null; f.dhcpServer = null;
    const lines = [L('Ok.', 'ok')];
    if (M.findDuplicateIps) {
      const dups = M.findDuplicateIps(state, dev.id, f.name, ip);
      if (dups.length) lines.push(L(NS.i18n.t('dupIpWarn', { ip, devs: dups.map((d) => d.device.name).join(', ') }), 'warn'));
    }
    return { lines, mutated: true };
  }

  function execute(state, s, rawLine) {
    const dev = state.devices[s.deviceId], f = M.primaryIface(dev);
    if (M.ensureHostExtras) M.ensureHostExtras(dev);
    const out = { lines: [], mutated: false, trigger: null };
    const line = rawLine.trim();

    if (s.ssh) {
      if (!line) return out;
      const lc = line.toLowerCase();
      if (lc === 'logout' || (lc === 'exit' && s.ssh.ciscoSession.mode === 'user')) {
        out.lines = [L('Connection to ' + s.ssh.targetIp + ' closed.', 'dim')];
        s.ssh = null; return out;
      }
      const r = NS.ciscoCli.execute(state, s.ssh.ciscoSession, rawLine, { strict: false });
      out.lines = r.lines; out.mutated = !!r.mutated; out.trigger = r.trigger || null;
      return out;
    }

    if (s.ftp) {
      const srv = state.devices[s.ftp.serverId];
      const ps = srv && (M.ensurePtServices ? M.ensurePtServices(srv) : srv.ptServices);
      if (!srv || !ps || !ps.ftp || !ps.ftp.enabled) {
        s.ftp = null; out.lines = [L('421 Service not available, closing control connection.', 'err')]; return out;
      }
      if (s.ftp.stage === 'user') {
        s.ftp.pendingUser = line;
        s.ftp.stage = 'pass';
        out.lines = [L('331 Password required for ' + line + '.', 'dim')];
        return out;
      }
      if (s.ftp.stage === 'pass') {
        const u = (ps.ftp.users || []).find((x) => x.user === s.ftp.pendingUser && x.pass === line);
        if (!u) { s.ftp = null; out.lines = [L('530 Login incorrect.', 'err')]; return out; }
        s.ftp.user = u; s.ftp.stage = 'ready';
        out.lines = [L('230 User ' + u.user + ' logged in.', 'ok')];
        return out;
      }
      if (!line) return out;
      const ft = line.split(/\s+/), fc = ft[0].toLowerCase(), fa = ft[1];
      if (fc === 'quit' || fc === 'bye') { s.ftp = null; out.lines = [L('221 Goodbye.', 'dim')]; return out; }
      if (fc === 'dir' || fc === 'ls') {
        const names = Object.keys(ps.ftp.files || {});
        out.lines = [L('200 PORT command successful.'), L('150 Opening ASCII mode data connection.')];
        names.forEach((n) => out.lines.push(L('  ' + pad(n, 28) + String((ps.ftp.files[n] || '').length) + ' bytes')));
        if (!names.length) out.lines.push(L('  (directory empty)', 'dim'));
        out.lines.push(L('226 Transfer complete.', 'ok'));
        return out;
      }
      if (fc === 'get' && fa) {
        if (!s.ftp.user.r) { out.lines = [L('550 Permission denied (no read permission).', 'err')]; return out; }
        if (!(fa in ps.ftp.files)) { out.lines = [L('550 ' + fa + ': No such file or directory.', 'err')]; return out; }
        dev.files[fa] = ps.ftp.files[fa]; out.mutated = true;
        out.lines = [L('226 Transfer complete (' + dev.files[fa].length + ' bytes downloaded to ' + dev.name + ').', 'ok')];
        return out;
      }
      if (fc === 'put' && fa) {
        if (!s.ftp.user.w) { out.lines = [L('550 Permission denied (no write permission).', 'err')]; return out; }
        if (!(fa in dev.files)) { out.lines = [L('Local file ' + fa + ' not found. Use Text Editor or "dir" to check local files.', 'err')]; return out; }
        ps.ftp.files[fa] = dev.files[fa]; out.mutated = true;
        out.lines = [L('226 Transfer complete (' + dev.files[fa].length + ' bytes uploaded to ' + srv.name + ').', 'ok')];
        return out;
      }
      if (fc === 'delete' && fa) {
        if (!s.ftp.user.d) { out.lines = [L('550 Permission denied (no delete permission).', 'err')]; return out; }
        if (!(fa in ps.ftp.files)) { out.lines = [L('550 File not found.', 'err')]; return out; }
        delete ps.ftp.files[fa]; out.mutated = true;
        out.lines = [L('250 DELE command successful.', 'ok')];
        return out;
      }
      out.lines = [L('FTP commands: dir, get <file>, put <file>, delete <file>, quit', 'dim')];
      return out;
    }

    if (!line) return out;
    const toks = line.split(/\s+/), cmd = toks[0].toLowerCase(), a1 = (toks[1] || '').toLowerCase();

    if (cmd === 'cls' || cmd === 'clear') { out.clear = true; return out; }
    if (cmd === 'help') {
      out.lines = ['Supported commands:', '  ipconfig [/all | /release | /renew]', '  ping <ip>', '  tracert <ip>', '  nslookup <domain> [dns-server]', '  arp -a', '  dir', '  ssh <user>@<ip>', '  ftp <ip>', '  netsh wlan show interfaces | profiles | networks [mode=ssid|bssid]', '  netsh interface ip set address <name> static <ip> <mask> [gateway]', '  netsh interface ip set address <name> dhcp', '  cls'].map((t) => L(t));
      return out;
    }
    if (cmd === 'dir') {
      const files = dev.files || {};
      const names = Object.keys(files);
      out.lines = [L(' Directory of C:\\Users\\Documents'), L('')];
      names.forEach((n) => out.lines.push(L('  ' + pad(String(files[n].length) + ' B', 12) + n)));
      if (!names.length) out.lines.push(L('  (no files — create one in Desktop Text Editor)', 'dim'));
      return out;
    }
    if (cmd === 'ssh') {
      let user = null, ip = null;
      if (toks[1] === '-l' && toks[2] && toks[3]) { user = toks[2]; ip = toks[3]; }
      else if (toks[1] && toks[1].includes('@')) { [user, ip] = toks[1].split('@'); }
      if (!user || !U.isValidIp(ip)) { out.lines = [L('Usage: ssh <username>@<ip> | ssh -l <username> <ip>', 'dim')]; return out; }
      const r = P().simulateTraffic(state, { srcId: dev.id, protocol: 'SSH', dstIp: ip, dstPort: 22 });
      out.trigger = { result: r };
      if (!r.success) { out.lines = [L('ssh: connect to host ' + ip + ' port 22 failed (' + r.dropReason + ')', 'err')]; return out; }
      const owner = M.findDeviceByIp(state, ip);
      const td = owner && owner.device;
      if (!td) { out.lines = [L('ssh: host unreachable', 'err')]; return out; }
      const users = (td.ssh && td.ssh.users) || [];
      if (users.length && !users.some((u) => u.user === user)) {
        out.lines = [L('Permission denied (user "' + user + '" not in local database).', 'err')]; return out;
      }
      s.ssh = { targetId: td.id, targetIp: ip, user, ciscoSession: NS.ciscoCli.create(td.id) };
      out.lines = [];
      if (td.security && td.security.bannerMotd) out.lines.push(L(td.security.bannerMotd, 'warn'));
      out.lines.push(L('Connected to ' + td.hostname + ' (' + ip + ') via SSH v2 as ' + user + '. Type "logout" to disconnect.', 'ok'));
      return out;
    }
    if (cmd === 'ftp') {
      const ip = toks[1];
      if (!U.isValidIp(ip)) { out.lines = [L('Usage: ftp <ip>', 'dim')]; return out; }
      const r = P().simulateTraffic(state, { srcId: dev.id, protocol: 'FTP', dstIp: ip, dstPort: 21 });
      out.trigger = { result: r };
      if (!r.success) { out.lines = [L('ftp: connect to ' + ip + ' failed (' + r.dropReason + ')', 'err')]; return out; }
      const owner = M.findDeviceByIp(state, ip);
      const srv = owner && owner.device;
      const ps = srv && srv.type === 'pt-server' && (M.ensurePtServices ? M.ensurePtServices(srv) : srv.ptServices);
      if (!ps || !ps.ftp || !ps.ftp.enabled) { out.lines = [L('ftp: connection refused on port 21.', 'err')]; return out; }
      if (toks[2] && toks[3]) {
        const u = (ps.ftp.users || []).find((x) => x.user === toks[2] && x.pass === toks[3]);
        if (!u) { out.lines = [L('530 Login incorrect.', 'err')]; return out; }
        s.ftp = { serverId: srv.id, serverIp: ip, stage: 'ready', user: u };
        out.lines = [L('Connected to ' + ip + '.', 'info'), L('220 ' + srv.name + ' FTP Server Ready.'), L('230 User ' + u.user + ' logged in.', 'ok')];
        return out;
      }
      s.ftp = { serverId: srv.id, serverIp: ip, stage: 'user' };
      out.lines = [L('Connected to ' + ip + '.', 'info'), L('220 ' + srv.name + ' FTP Server Ready.'), L('Enter username (default: cisco):', 'dim')];
      return out;
    }
    if (cmd === 'ipconfig') {
      if (a1 === '/release') {
        if (!f.dhcp) { out.lines = [L('The operation failed as no adapter is in the state permissible for this operation.', 'err')]; return out; }
        f.ip = '0.0.0.0'; f.mask = '0.0.0.0'; f.gateway = null; f.dhcpServer = null; out.mutated = true;
        out.lines = ipconfig(state, dev, false).map((t) => L(t)); return out;
      }
      if (a1 === '/renew') {
        if (!f.dhcp) { out.lines = [L('An error occurred while renewing interface ' + f.name + ' : The operation failed as no adapter is in the state permissible for this operation.', 'err')]; return out; }
        const r = P().simulateTraffic(state, { srcId: dev.id, protocol: 'DHCP', mutateDhcp: true });
        out.trigger = { result: r }; out.mutated = true;
        if (r.dhcpOffer) out.lines = ipconfig(state, dev, false).map((t) => L(t));
        else out.lines = [L('An error occurred while renewing interface ' + f.name + ' : unable to contact your DHCP server. Request has timed out.', 'err')];
        return out;
      }
      if (a1 === '/all') { out.lines = ipconfig(state, dev, true).map((t) => L(t)); return out; }
      if (!a1) { out.lines = ipconfig(state, dev, false).map((t) => L(t)); return out; }
      out.lines = [L('Error: unrecognized or incomplete command line.', 'err')]; return out;
    }
    if (cmd === 'ping') {
      const ip = toks[toks.length - 1];
      if (toks.length < 2) { out.lines = [L('Usage: ping <ip>', 'dim')]; return out; }
      if (!U.isValidIp(ip)) { out.lines = [L('Ping request could not find host ' + ip + '. Please check the name and try again.', 'err')]; return out; }
      const r = P().simulateTraffic(state, { srcId: dev.id, protocol: 'ICMP', dstIp: ip });
      out.trigger = { result: r };
      out.lines = pingLines(state, dev, ip, r); return out;
    }
    if (cmd === 'tracert') {
      const ip = toks[1];
      if (!U.isValidIp(ip)) { out.lines = [L('Unable to resolve target system name ' + (ip || '') + '.', 'err')]; return out; }
      const tr = P().simulateTracert(state, dev.id, ip);
      out.trigger = { result: tr.result };
      out.lines.push(L('Tracing route to ' + ip + ' over a maximum of 30 hops'), L(''));
      let n = 1;
      tr.rows.forEach((r) => { out.lines.push(L('  ' + pad(n++, 3) + pad(n === 2 ? '<1 ms' : '1 ms', 9) + pad('<1 ms', 9) + pad('1 ms', 9) + r.ip + (r.ok ? '' : '  [' + 'blocked' + ']'))); });
      if (!tr.result.success) { for (let i = 0; i < 2; i++) out.lines.push(L('  ' + pad(n++, 3) + pad('*', 9) + pad('*', 9) + pad('*', 9) + 'Request timed out.', 'err')); }
      out.lines.push(L(''), L(tr.result.success ? 'Trace complete.' : 'Trace aborted (destination not reached).', tr.result.success ? 'ok' : 'warn'));
      return out;
    }
    if (cmd === 'nslookup') {
      if (toks.length < 2) { out.lines = [L('Usage: nslookup <domain> [dns-server]', 'dim')]; return out; }
      const r = P().resolveDns(state, dev.id, toks[1], toks[2]);
      if (r.result) out.trigger = { result: r.result };
      out.lines.push(L('Server:  ' + (r.serverName || 'UnKnown')), L('Address:  ' + (r.serverIp || '0.0.0.0')), L(''));
      if (r.ok) {
        out.lines.push(L('Name:    ' + r.domain), L('Address:  ' + r.address, 'ok'));
      } else {
        out.lines.push(L(r.error || 'DNS request timed out.', 'err'));
      }
      return out;
    }
    if (cmd === 'arp') {
      if (a1 !== '-a') { out.lines = [L('Displays and modifies the IP-to-Physical address translation tables. Usage: arp -a', 'dim')]; return out; }
      out.lines.push(L('Interface: ' + (f.ip || '0.0.0.0') + ' --- 0x5'), L('  Internet Address      Physical Address      Type'));
      let count = 0;
      Object.values(state.devices).forEach((d) => {
        if (d.id === dev.id) return;
        const targets = d.type === 'wireless-router' ? [{ ip: d.lanIp, mac: d.interfaces.LAN1.mac }] : Object.values(d.interfaces).filter((x) => x.ip).map((x) => ({ ip: x.ip, mac: x.mac }));
        targets.forEach((t) => {
          if (!f.ip || f.ip === '0.0.0.0' || !U.sameSubnet(f.ip, f.mask, t.ip)) return;
          const r = P().simulateTraffic(state, { srcId: dev.id, protocol: 'ICMP', dstIp: t.ip });
          if (r.hops.length && r.hops.some((h) => h.dir === 'fwd' && h.deviceId !== dev.id)) { out.lines.push(L('  ' + pad(t.ip, 22) + pad(U.macWin(t.mac).toLowerCase(), 22) + 'dynamic')); count++; }
        });
      });
      if (!count) out.lines.push(L('  (no entries — nothing answered ARP on the local segment)', 'dim'));
      return out;
    }
    if (cmd === 'netsh') {
      const rest = toks.slice(1).join(' ').toLowerCase();
      if (/^wlan show interfaces?$/.test(rest)) {
        if (!dev.wireless) { out.lines = [L('There is no wireless interface on the system.', 'err')]; return out; }
        const wr = connectedAp(state, dev), assoc = isAssociated(state, dev);
        const o = ['', 'There is 1 interface on the system:', '', '    Name                   : Wi-Fi', '    Description            : Intel(R) Wi-Fi 6 AX201 160MHz', '    GUID                   : 6f1c2a90-3d11-4c7e-9b0a-1f0c9a77e100', '    Physical address       : ' + U.macWin(f.mac).toLowerCase().replace(/-/g, ':'), '    State                  : ' + (assoc ? 'connected' : 'disconnected')];
        if (assoc && wr) o.push('    SSID                   : ' + dev.wifi.ssid, '    BSSID                  : ' + wr.interfaces.WLAN0.mac.toLowerCase(), '    Network type           : Infrastructure', '    Radio type             : ' + dev.wifi.radio, '    Authentication         : ' + (wr.security === 'WPA3' ? 'WPA3-Personal' : 'WPA2-Personal'), '    Cipher                 : CCMP', '    Channel                : ' + dev.wifi.channel, '    Receive rate (Mbps)    : 144.4', '    Signal                 : ' + dev.wifi.signal);
        else o.push('    Last association       : ' + (wr ? 'FAILED — access point rejected the association request (802.11 status 12: denied by access policy / MAC filter)' : 'No wireless access point connected in topology'));
        out.lines = o.map((t) => L(t, 'out')); if (!assoc) out.lines[out.lines.length - 1].cls = 'err';
        return out;
      }
      if (/^wlan show profiles?$/.test(rest)) {
        if (!dev.wireless) { out.lines = [L('There is no wireless interface on the system.', 'err')]; return out; }
        out.lines = ['', 'Profiles on interface Wi-Fi:', '', 'Group policy profiles (read only)', '---------------------------------', '    <None>', '', 'User profiles', '-------------', '    All User Profile     : ' + dev.wifi.profile].map((t) => L(t)); return out;
      }
      if (/^wlan show networks?(?:\s+mode=(ssid|bssid))?$/.test(rest)) {
        if (!dev.wireless) { out.lines = [L('There is no wireless interface on the system.', 'err')]; return out; }
        const showBssid = /mode=bssid/.test(rest);
        const aps = Object.values(state.devices).filter((d) => d.type === 'wireless-router' && d.interfaces.WLAN0 && d.interfaces.WLAN0.adminUp !== false);
        const o = ['', 'Interface name : Wi-Fi', 'There are ' + aps.length + ' networks currently visible.', ''];
        aps.forEach((ap, idx) => {
          const auth = ap.security === 'Open' ? 'Open' : ap.security === 'WPA3' ? 'WPA3-Personal' : 'WPA2-Personal';
          const enc = ap.security === 'Open' ? 'None' : 'CCMP';
          o.push('SSID ' + (idx + 1) + ' : ' + (ap.ssidBroadcast === false ? '(hidden SSID)' : ap.ssid));
          o.push('    Network type            : Infrastructure');
          o.push('    Authentication          : ' + auth);
          o.push('    Encryption              : ' + enc);
          if (showBssid) {
            o.push('    BSSID 1                 : ' + ap.interfaces.WLAN0.mac.toLowerCase());
            o.push('         Signal             : 92%');
            o.push('         Radio type         : 802.11n');
            o.push('         Channel            : 6');
          }
          o.push('');
        });
        out.lines = o.map((t) => L(t));
        return out;
      }
      if (/^interface ip set address/.test(rest)) {
        const idx = toks.findIndex((x) => x.toLowerCase() === 'address');
        const r = setAddress(state, dev, toks.slice(idx + 1));
        out.lines = r.lines; out.mutated = !!r.mutated; out.trigger = r.trigger || null; return out;
      }
      out.lines = [L('The following command was not found: ' + toks.slice(1).join(' ') + '.', 'err')]; return out;
    }
    out.lines = [L("'" + toks[0] + "' is not recognized as an internal or external command, operable program or batch file.", 'err')];
    return out;
  }
  function pad(s, n) { return (String(s) + ' '.repeat(n)).slice(0, n); }

  NS.windowsCli = { create, prompt, execute };
})(window.NetSim);
