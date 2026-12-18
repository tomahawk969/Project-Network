/* Linux server Bash emulator — window.NetSim.linuxCli */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel;
  const L = (text, cls) => ({ text, cls: cls || 'out' });
  const pad = (s, n) => (String(s) + ' '.repeat(n)).slice(0, n);
  const NAMED = { http: 80, https: 443, ssh: 22, oracle: 1521 };

  function create(deviceId) { return { deviceId, history: [] }; }
  function prompt(state, s) {
    const h = (state && s && state.devices[s.deviceId] && state.devices[s.deviceId].hostname) || 'ubuntu-web-db';
    return 'admin@' + h + ':~$';
  }

  function parsePort(s) {
    const m = /^(\d{1,5})(?:\/(tcp|udp))?$/i.exec(s);
    if (m) { const p = +m[1]; return p >= 1 && p <= 65535 ? { port: p, proto: (m[2] || 'tcp').toLowerCase() } : null; }
    if (NAMED[s.toLowerCase()]) return { port: NAMED[s.toLowerCase()], proto: 'tcp' };
    return null;
  }
  function ufwStatus(dev, mode) {
    const u = dev.ufw;
    if (!u.enabled) return ['Status: inactive'];
    const o = ['Status: active'];
    if (mode === 'verbose') o.push('Logging: on (low)', 'Default: deny (incoming), allow (outgoing), disabled (routed)', 'New profiles: skip');
    o.push('');
    const numbered = mode === 'numbered';
    o.push(pad(numbered ? '     To' : 'To', 27) + pad('Action', 12) + 'From', pad(numbered ? '     --' : '--', 27) + pad('------', 12) + '----');
    let n = 1;
    u.rules.forEach((r) => o.push((numbered ? pad('[ ' + n++ + '] ' + r.port + '/' + r.proto, 27) : pad(r.port + '/' + r.proto, 27)) + pad(r.action, 12) + 'Anywhere'));
    u.rules.forEach((r) => o.push((numbered ? pad('[ ' + n++ + '] ' + r.port + '/' + r.proto + ' (v6)', 27) : pad(r.port + '/' + r.proto + ' (v6)', 27)) + pad(r.action, 12) + 'Anywhere (v6)'));
    return o;
  }
  function svcName(n) { n = n.replace(/\.service$/, ''); return n === 'ssh' ? 'sshd' : n; }

  function execute(state, s, rawLine) {
    const dev = state.devices[s.deviceId], f = dev.interfaces.eth0;
    const out = { lines: [], mutated: false, trigger: null };
    const line = rawLine.trim();
    if (!line) return out;
    let toks = line.split(/\s+/);
    let sudo = false;
    if (toks[0] === 'sudo') { sudo = true; toks = toks.slice(1); }
    const cmd = toks[0] || '';
    if (cmd === 'clear') { out.clear = true; return out; }
    if (cmd === 'help') {
      out.lines = ['Supported commands:', '  ip addr | ip route', '  ss -tulpn', '  sudo ufw status [verbose|numbered]', '  sudo ufw allow <port>[/tcp] | deny <port> | delete allow <port> | enable | disable', '  systemctl status <oracle-listener|nginx|ssh>', '  sudo systemctl start|stop|restart <service>', '  ping <ip>', '  clear'].map((t) => L(t)); return out;
    }
    if (cmd === 'ip') {
      const a = toks[1] || '';
      if (a === 'a' || a === 'addr' || a === 'address') {
        const l = state.links.find((x) => x.a.dev === dev.id || x.b.dev === dev.id);
        const up = !!(f.adminUp && l && M.evaluateLinkStatus(state, l).status !== 'down');
        out.lines = ['1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 qdisc noqueue state UNKNOWN group default qlen 1000', '    link/loopback 00:00:00:00:00:00 brd 00:00:00:00:00:00', '    inet 127.0.0.1/8 scope host lo',
          '2: eth0: <BROADCAST,MULTICAST' + (f.adminUp ? ',UP' : '') + (up ? ',LOWER_UP' : '') + '> mtu 1500 qdisc fq_codel state ' + (up ? 'UP' : 'DOWN') + ' group default qlen 1000', '    link/ether ' + f.mac.toLowerCase() + ' brd ff:ff:ff:ff:ff:ff', '    inet ' + f.ip + '/' + U.maskToCidr(f.mask) + ' brd ' + f.ip.replace(/\d+$/, '255') + ' scope global eth0'].map((t) => L(t)); return out;
      }
      if (a === 'r' || a === 'route') { out.lines = ['default via ' + f.gateway + ' dev eth0 proto static', U.getNetworkAddress(f.ip, f.mask) + '/' + U.maskToCidr(f.mask) + ' dev eth0 proto kernel scope link src ' + f.ip].map((t) => L(t)); return out; }
      out.lines = [L('Usage: ip addr | ip route', 'dim')]; return out;
    }
    if (cmd === 'ss') {
      out.lines.push(L(pad('Netid', 7) + pad('State', 9) + pad('Recv-Q', 8) + pad('Send-Q', 8) + pad('Local Address:Port', 24) + pad('Peer Address:Port', 20) + 'Process'));
      let pid = 800;
      Object.keys(dev.services).forEach((k) => { const v = dev.services[k]; pid += 17; if (v.running) out.lines.push(L(pad(v.proto, 7) + pad('LISTEN', 9) + pad('0', 8) + pad('128', 8) + pad('0.0.0.0:' + v.port, 24) + pad('0.0.0.0:*', 20) + 'users:(("' + v.proc + '",pid=' + pid + ',fd=6))')); });
      out.lines.push(L(pad('udp', 7) + pad('UNCONN', 9) + pad('0', 8) + pad('0', 8) + pad('127.0.0.53%lo:53', 24) + pad('0.0.0.0:*', 20) + 'users:(("systemd-resolve",pid=612,fd=13))'));
      return out;
    }
    if (cmd === 'ufw') {
      if (!sudo) { out.lines = [L('ERROR: You need to be root to run this script', 'err')]; return out; }
      const a = toks[1], u = dev.ufw;
      if (a === 'status') { out.lines = ufwStatus(dev, toks[2]).map((t) => L(t)); return out; }
      if (a === 'enable') { u.enabled = true; out.mutated = true; out.lines = [L('Firewall is active and enabled on system startup', 'ok')]; return out; }
      if (a === 'disable') { u.enabled = false; out.mutated = true; out.lines = [L('Firewall stopped and disabled on system startup', 'warn')]; return out; }
      if (a === 'allow' || a === 'deny') {
        const p = toks[2] && parsePort(toks[2]);
        if (!p) { out.lines = [L('ERROR: Bad port \'' + (toks[2] || '') + '\'', 'err')]; return out; }
        const act = a.toUpperCase(), ex = u.rules.find((r) => r.port === p.port && r.proto === p.proto);
        if (ex && ex.action === act) { out.lines = [L('Skipping adding existing rule', 'warn'), L('Skipping adding existing rule (v6)', 'warn')]; return out; }
        if (ex) ex.action = act; else u.rules.push({ port: p.port, proto: p.proto, action: act });
        out.mutated = true; out.lines = [L(ex ? 'Rule updated' : 'Rule added', 'ok'), L(ex ? 'Rule updated (v6)' : 'Rule added (v6)', 'ok')]; return out;
      }
      if (a === 'delete') {
        const p = toks[3] && parsePort(toks[3]);
        if (!p) { out.lines = [L('ERROR: Invalid syntax. Usage: sudo ufw delete allow <port>[/tcp]', 'err')]; return out; }
        const i = u.rules.findIndex((r) => r.port === p.port && r.proto === p.proto);
        if (i < 0) { out.lines = [L('Could not delete non-existent rule', 'err')]; return out; }
        u.rules.splice(i, 1); out.mutated = true; out.lines = [L('Rule deleted', 'ok'), L('Rule deleted (v6)', 'ok')]; return out;
      }
      out.lines = [L('ERROR: Invalid syntax. Try: sudo ufw status | allow <port>/tcp | deny <port>/tcp | delete allow <port>/tcp | enable | disable', 'err')]; return out;
    }
    if (cmd === 'systemctl') {
      const a = toks[1], name = toks[2] ? svcName(toks[2]) : null;
      if (!a || !name) { out.lines = [L('Usage: systemctl status|start|stop|restart <service>', 'dim')]; return out; }
      const svc = dev.services[name];
      if (!svc) { out.lines = [L('Unit ' + toks[2].replace(/\.service$/, '') + '.service could not be found.', 'err')]; return out; }
      if (a === 'status') {
        const u = svc.unit + '.service';
        out.lines = [L((svc.running ? '● ' : '○ ') + u + ' - ' + svc.desc, svc.running ? 'ok' : 'warn'), L('     Loaded: loaded (/lib/systemd/system/' + u + '; enabled; vendor preset: enabled)'),
          L(svc.running ? '     Active: active (running) since Sat 2026-12-12 08:00:12 UTC; 4h 58min ago' : '     Active: inactive (dead)', svc.running ? 'ok' : 'err')];
        if (svc.running) out.lines.push(L('   Main PID: ' + (900 + svc.port % 97) + ' (' + svc.proc + ')'), L('      Tasks: 4 (limit: 4557)'), L('     Status: "Listening on 0.0.0.0:' + svc.port + '/' + svc.proto + '"'));
        return out;
      }
      if (a === 'start' || a === 'stop' || a === 'restart') {
        if (!sudo) { out.lines = [L('Failed to ' + a + ' ' + svc.unit + '.service: Interactive authentication required.', 'err')]; return out; }
        svc.running = a !== 'stop'; out.mutated = true; return out;
      }
      out.lines = [L('Unknown command verb ' + a + '.', 'err')]; return out;
    }
    if (cmd === 'ping') {
      const ip = toks.filter((t) => U.isValidIp(t))[0];
      if (!ip) { out.lines = [L('ping: usage error: Destination address required', 'err')]; return out; }
      const r = NS.packetEngine.simulateTraffic(state, { srcId: dev.id, protocol: 'ICMP', dstIp: ip });
      out.trigger = { result: r };
      out.lines.push(L('PING ' + ip + ' (' + ip + ') 56(84) bytes of data.'));
      for (let i = 1; i <= 4; i++) {
        if (r.success) out.lines.push(L('64 bytes from ' + ip + ': icmp_seq=' + i + ' ttl=63 time=' + (1 + i * 0.3).toFixed(2) + ' ms', 'ok'));
        else if (r.failedLayer === 3 && !r.returnPath) out.lines.push(L('From ' + (r.hops[r.dropHopIndex].ip || f.ip) + ' icmp_seq=' + i + ' Destination Host Unreachable', 'err'));
      }
      out.lines.push(L(''), L('--- ' + ip + ' ping statistics ---'), L('4 packets transmitted, ' + (r.success ? 4 : 0) + ' received, ' + (r.success ? '0' : '100') + '% packet loss, time 3004ms'));
      return out;
    }
    if (cmd === 'whoami') { out.lines = [L('admin')]; return out; }
    out.lines = [L(cmd + ': command not found', 'err')];
    return out;
  }

  NS.linuxCli = { create, prompt, execute };
})(window.NetSim);
