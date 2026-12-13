/* Cisco IOS CLI emulator — window.NetSim.ciscoCli */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel;

  function create(deviceId) { return { deviceId, mode: 'user', ifName: null, ifRange: null, lineName: null, vlanId: null, dhcpPoolKey: null, aclName: null, ospfPid: null, history: [] }; }

  function prompt(state, s) {
    const h = state.devices[s.deviceId].hostname;
    return ({
      user: h + '>', priv: h + '#', config: h + '(config)#',
      'config-if': h + '(config-if)#', 'config-if-range': h + '(config-if-range)#',
      'config-line': h + '(config-line)#', 'config-vlan': h + '(config-vlan)#',
      'dhcp-config': h + '(dhcp-config)#', 'config-router': h + '(config-router)#',
      'config-ext-nacl': h + '(config-ext-nacl)#'
    })[s.mode];
  }

  function canonIf(str) {
    const vm = /^vlan\s*(\d+)$/i.exec(str.trim());
    if (vm) return { name: 'Vlan' + vm[1], vlan: +vm[1], abbreviated: false };
    const m = /^([a-z]+)\s*(\d+\/\d+(?:\.\d+)?)$/i.exec(str.trim());
    if (!m) return null;
    const t = m[1].toLowerCase();
    let full = null;
    if ('gigabitethernet'.startsWith(t)) full = 'GigabitEthernet';
    else if ('fastethernet'.startsWith(t)) full = 'FastEthernet';
    else return null;
    return { name: full + m[2], abbreviated: t !== full.toLowerCase() };
  }

  function parseIfRange(dev, str) {
    const names = [];
    let abbr = false;
    const parts = str.split(',');
    for (const raw of parts) {
      const m = /^([a-z]+)\s*(\d+\/)(\d+)\s*-\s*(\d+)$/i.exec(raw.trim());
      if (m) {
        const t = m[1].toLowerCase();
        let full = null;
        if ('gigabitethernet'.startsWith(t)) full = 'GigabitEthernet';
        else if ('fastethernet'.startsWith(t)) full = 'FastEthernet';
        else return null;
        if (t !== full.toLowerCase()) abbr = true;
        const a = +m[3], b = +m[4];
        if (b < a) return null;
        for (let i = a; i <= b; i++) {
          const ifn = full + m[2] + i;
          if (!dev.interfaces[ifn]) return null;
          if (!names.includes(ifn)) names.push(ifn);
        }
      } else {
        const ci = canonIf(raw);
        if (!ci || !dev.interfaces[ci.name]) return null;
        if (ci.abbreviated) abbr = true;
        if (!names.includes(ci.name)) names.push(ci.name);
      }
    }
    return names.length ? { names, abbreviated: abbr } : null;
  }

  const PORT_ALIASES = { www: 80, http: 80, https: 443, ssh: 22, telnet: 23, domain: 53, dns: 53, ftp: 21 };
  function parseAclRule(action, toks) {
    if (!toks.length) return null;
    let i = 0;
    const proto = toks[i++].toLowerCase();
    if (!['ip', 'tcp', 'udp', 'icmp'].includes(proto)) return null;
    function readAddr() {
      const tok = (toks[i++] || '').toLowerCase();
      if (!tok) return null;
      if (tok === 'any') return { net: 'any', wild: null };
      if (tok === 'host') {
        const ip = toks[i++];
        return U.isValidIp(ip) ? { net: ip, wild: '0.0.0.0' } : null;
      }
      if (!U.isValidIp(tok)) return null;
      const wild = toks[i++];
      if (!U.isValidIp(wild)) return null;
      return { net: tok, wild };
    }
    const src = readAddr(); if (!src) return null;
    const dst = readAddr(); if (!dst) return null;
    let eqPort = null;
    if (toks[i] && toks[i].toLowerCase() === 'eq') {
      i++;
      const pv = (toks[i++] || '').toLowerCase();
      eqPort = PORT_ALIASES[pv] || (/^\d+$/.test(pv) ? +pv : null);
      if (!eqPort) return null;
    }
    return { action, proto, srcNet: src.net, srcWild: src.wild, dstNet: dst.net, dstWild: dst.wild, eqPort, raw: action + ' ' + toks.join(' ') };
  }

  const L = (text, cls) => ({ text, cls: cls || 'out' });
  const err = (t) => L(t, 'err');

  function parseVlanList(str) {
    const out = [];
    for (const part of str.split(',')) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
      if (!m) return null;
      const a = +m[1], b = m[2] ? +m[2] : a;
      if (a < 1 || b > 4094 || b < a) return null;
      for (let v = a; v <= b; v++) out.push(v);
    }
    return out;
  }
  function fmtList(arr) {
    const a = arr.slice().sort((x, y) => x - y), parts = [];
    for (let i = 0; i < a.length;) {
      let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
      parts.push(j > i ? a[i] + '-' + a[j] : '' + a[i]); i = j + 1;
    }
    return parts.join(',') || 'none';
  }

  function linkOf(state, devId, ifName) {
    return state.links.find((l) => (l.a.dev === devId && l.a.iface === ifName) || (l.b.dev === devId && l.b.iface === ifName));
  }
  function ifStatus(state, dev, f) {
    if (!f.adminUp) return ['administratively down', 'down'];
    const phys = f.parent ? dev.interfaces[f.parent] : f;
    if (!phys.adminUp) return ['administratively down', 'down'];
    const l = linkOf(state, dev.id, phys.name);
    if (!l) return ['down', 'down'];
    const st = M.evaluateLinkStatus(state, l);
    return st.status === 'down' ? ['down', 'down'] : ['up', 'up'];
  }
  const pad = (s, n) => (String(s) + ' '.repeat(n)).slice(0, n);

  /* ---------- show helpers ---------- */
  function runningConfig(state, dev) {
    const o = ['Building configuration...', '', 'Current configuration : ' + (900 + Object.keys(dev.interfaces).length * 120) + ' bytes', '!', 'version 15.0', '!', 'hostname ' + dev.hostname, '!'];
    if (dev.security && dev.security.passwordEncryption) o.push('service password-encryption');
    if (dev.security && dev.security.enableSecret) o.push('enable secret 5 $1$sim$' + dev.security.enableSecret.slice(0, 6));
    if (dev.ssh && dev.ssh.domainName) o.push('ip domain-name ' + dev.ssh.domainName);
    if (dev.ssh && dev.ssh.users) dev.ssh.users.forEach((u) => o.push('username ' + u.user + ' privilege ' + u.priv + ' secret 5 $1$sim$hash'));
    if (dev.ssh && dev.ssh.version) o.push('ip ssh version ' + dev.ssh.version);
    if (dev.ipRouting) o.push('ip routing', '!');
    if (dev.dhcpExcluded && dev.dhcpExcluded.length) dev.dhcpExcluded.forEach((ex) => o.push('ip dhcp excluded-address ' + ex.start + (ex.end && ex.end !== ex.start ? ' ' + ex.end : '')));
    if (dev.vlans) { Object.keys(dev.vlans).filter((v) => v !== '1').forEach((v) => { o.push('vlan ' + v, ' name ' + dev.vlans[v], '!'); }); }
    Object.keys(dev.interfaces).forEach((n) => {
      const f = dev.interfaces[n];
      o.push('interface ' + n);
      if (f.description) o.push(' description ' + f.description);
      if (f.kind === 'switchport') {
        if (f.vlanMode === 'trunk') {
          if (dev.type === 'cisco-l3switch') o.push(' switchport trunk encapsulation dot1q');
          o.push(' switchport trunk allowed vlan ' + fmtList(f.trunkAllowed));
          if (f.nativeVlan !== 1) o.push(' switchport trunk native vlan ' + f.nativeVlan);
          o.push(' switchport mode trunk');
        } else {
          o.push(' switchport access vlan ' + f.accessVlan, ' switchport mode access');
          if (f.portSecurity && f.portSecurity.enabled) {
            o.push(' switchport port-security');
            if (f.portSecurity.maxMacs !== 1) o.push(' switchport port-security maximum ' + f.portSecurity.maxMacs);
            if (f.portSecurity.violation !== 'shutdown') o.push(' switchport port-security violation ' + f.portSecurity.violation);
            if (f.portSecurity.sticky) {
              o.push(' switchport port-security mac-address sticky');
              f.portSecurity.macs.forEach((m) => o.push(' switchport port-security mac-address sticky ' + U.macCisco(m)));
            }
          }
        }
        if (f.portfast) o.push(' spanning-tree portfast');
      } else {
        if (f.vlan && f.kind !== 'svi') o.push(' encapsulation dot1Q ' + f.vlan);
        o.push(f.ip ? ' ip address ' + f.ip + ' ' + f.mask : ' no ip address');
        if (f.helperAddress) o.push(' ip helper-address ' + f.helperAddress);
        if (f.aclIn) o.push(' ip access-group ' + f.aclIn + ' in');
        if (f.aclOut) o.push(' ip access-group ' + f.aclOut + ' out');
      }
      if (!f.adminUp) o.push(' shutdown');
      o.push('!');
    });
    if (dev.ospf) {
      o.push('router ospf ' + dev.ospf.processId);
      if (dev.ospf.routerId) o.push(' router-id ' + dev.ospf.routerId);
      (dev.ospf.networks || []).forEach((nw) => o.push(' network ' + nw.network + ' ' + nw.wildcard + ' area ' + nw.area));
      (dev.ospf.passiveInterfaces || []).forEach((pi) => o.push(' passive-interface ' + pi));
      o.push('!');
    }
    if (dev.acls) Object.keys(dev.acls).forEach((name) => {
      o.push('ip access-list extended ' + name);
      dev.acls[name].forEach((r) => o.push(' ' + r.raw));
      o.push('!');
    });
    if (dev.staticRoutes && dev.staticRoutes.length) dev.staticRoutes.forEach((sr) => o.push('ip route ' + sr.network + ' ' + sr.mask + ' ' + sr.nextHop));
    if (dev.dhcpPools) Object.keys(dev.dhcpPools).forEach((v) => { const p = dev.dhcpPools[v]; o.push('ip dhcp pool ' + p.name, ' network ' + p.network + ' ' + p.mask, ' default-router ' + p.gateway, ' dns-server ' + p.dns, '!'); });
    if (dev.syslogServer) o.push('logging host ' + dev.syslogServer);
    if (dev.security && dev.security.bannerMotd) o.push('banner motd ' + dev.security.bannerMotd, '!');
    o.push('line con 0');
    if (dev.security && dev.security.conPass) o.push(' password ' + dev.security.conPass, ' login');
    o.push('!', 'line vty 0 4');
    if (dev.security && dev.security.vtyPass) o.push(' password ' + dev.security.vtyPass);
    if (dev.security && dev.security.vtyLogin) o.push(' ' + dev.security.vtyLogin);
    else o.push(' login');
    if (dev.security && dev.security.vtyTransport) o.push(' transport input ' + dev.security.vtyTransport);
    o.push('!', 'end');
    return o;
  }
  function ipBrief(state, dev) {
    const o = [pad('Interface', 24) + pad('IP-Address', 16) + pad('OK?', 5) + pad('Method', 8) + pad('Status', 22) + 'Protocol'];
    Object.keys(dev.interfaces).forEach((n) => {
      const f = dev.interfaces[n], st = ifStatus(state, dev, f);
      o.push(pad(n, 24) + pad(f.ip || 'unassigned', 16) + pad('YES', 5) + pad(f.ip ? 'manual' : 'unset', 8) + pad(st[0], 22) + st[1]);
    });
    return o;
  }
  function vlanBrief(dev) {
    const o = [pad('VLAN', 5) + pad('Name', 18) + pad('Status', 10) + 'Ports', '---- ---------------- --------- ------------------------------'];
    Object.keys(dev.vlans).sort((a, b) => a - b).forEach((v) => {
      const ports = Object.keys(dev.interfaces).filter((n) => dev.interfaces[n].vlanMode === 'access' && dev.interfaces[n].accessVlan === +v).map((n) => n.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi'));
      o.push(pad(v, 5) + pad(dev.vlans[v], 18) + pad('active', 10) + ports.join(', '));
    });
    return o;
  }
  function trunkInfo(state, dev) {
    const tr = Object.keys(dev.interfaces).filter((n) => dev.interfaces[n].vlanMode === 'trunk');
    if (!tr.length) return [];
    const o = [pad('Port', 12) + pad('Mode', 8) + pad('Encapsulation', 15) + pad('Status', 12) + 'Native vlan'];
    tr.forEach((n) => { const f = dev.interfaces[n]; o.push(pad(n.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa'), 12) + pad('on', 8) + pad('802.1q', 15) + pad(f.adminUp ? 'trunking' : 'not-trunking', 12) + f.nativeVlan); });
    o.push('', pad('Port', 12) + 'Vlans allowed on trunk');
    tr.forEach((n) => o.push(pad(n.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa'), 12) + fmtList(dev.interfaces[n].trunkAllowed)));
    o.push('', pad('Port', 12) + 'Vlans allowed and active in management domain');
    tr.forEach((n) => o.push(pad(n.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa'), 12) + fmtList(dev.interfaces[n].trunkAllowed.filter((v) => dev.vlans[v]))));
    return o;
  }
  function ipRoute(state, dev) {
    const o = ['Codes: C - connected, S - static', '', 'Gateway of last resort is not set', ''];
    Object.keys(dev.interfaces).forEach((n) => {
      const f = dev.interfaces[n];
      if (f.ip && f.adminUp && (!f.parent || dev.interfaces[f.parent].adminUp)) o.push('C    ' + U.getNetworkAddress(f.ip, f.mask) + '/' + U.maskToCidr(f.mask) + ' is directly connected, ' + n);
    });
    if (dev.staticRoutes) dev.staticRoutes.forEach((sr) => { o.push('S    ' + sr.network + '/' + U.maskToCidr(sr.mask) + ' [1/0] via ' + sr.nextHop); });
    return o;
  }
  function macTable(state, dev) {
    const o = ['          Mac Address Table', '-------------------------------------------', pad('Vlan', 8) + pad('Mac Address', 18) + pad('Type', 10) + 'Ports', '----    -----------       --------    -----'];
    state.links.forEach((l) => {
      const mine = l.a.dev === dev.id ? l.a : l.b.dev === dev.id ? l.b : null; if (!mine) return;
      const peer = mine === l.a ? l.b : l.a, pd = state.devices[peer.dev], pi = pd && pd.interfaces[peer.iface];
      const f = dev.interfaces[mine.iface];
      if (pi && pi.mac && f.vlanMode === 'access' && !M.isSwitchType(pd.type)) o.push(pad(f.accessVlan, 8) + pad(U.macCisco(pi.mac), 18) + pad('DYNAMIC', 10) + mine.iface.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi'));
    });
    return o;
  }
  function vtpStatus(dev) {
    const v = dev.vtp || { mode: 'server', domain: '', password: '', revision: 0 };
    return [
      'VTP Version                     : 2',
      'Configuration Revision          : ' + v.revision,
      'Maximum VLANs supported locally : 255',
      'Number of existing VLANs        : ' + Object.keys(dev.vlans || {}).length,
      'VTP Operating Mode              : ' + v.mode[0].toUpperCase() + v.mode.slice(1),
      'VTP Domain Name                 : ' + (v.domain || '(null)'),
      'VTP Pruning Mode                : Disabled',
      'VTP V2 Mode                     : Disabled',
      'VTP Traps Generation            : Disabled'
    ];
  }
  function portSecurityShow(dev) {
    const o = [pad('Secure Port', 14) + pad('MaxSecureAddr', 15) + pad('CurrentAddr', 13) + pad('SecurityViolation', 19) + 'Security Action',
      pad('', 14) + pad('(Count)', 15) + pad('(Count)', 13) + '(Count)',
      '---------------------------------------------------------------------------'];
    Object.values(dev.interfaces).forEach((f) => {
      if (!f.portSecurity || !f.portSecurity.enabled) return;
      const ps = f.portSecurity;
      const sn = f.name.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi');
      o.push(pad(sn, 14) + pad(ps.maxMacs, 15) + pad(ps.macs.length, 13) + pad(ps.violations, 19) + ps.violation[0].toUpperCase() + ps.violation.slice(1));
    });
    return o;
  }

  function pingOut(res, dst) {
    const o = [L('Type escape sequence to abort.'), L('Sending 5, 100-byte ICMP Echos to ' + dst + ', timeout is 2 seconds:')];
    o.push(res.success ? L('!!!!!', 'ok') : L('.....', 'err'));
    o.push(res.success ? L('Success rate is 100 percent (5/5), round-trip min/avg/max = 1/2/4 ms', 'ok') : L('Success rate is 0 percent (0/5)', 'err'));
    if (!res.success) o.push(L('% ' + res.dropReason + ' [dropped at ' + res.failedDeviceId + ', Layer ' + res.failedLayer + ']', 'warn'));
    return o;
  }

  /* ---------- command table ---------- */
  const SW = 'cisco-switch', L3SW = 'cisco-l3switch', RT = 'cisco-router';
  const SW_ALL = [SW, L3SW], RT_ALL = [RT, L3SW], ALL_IOS = [SW, L3SW, RT];
  const ALLP = ['user', 'priv'], CFG = ['config', 'config-if', 'config-if-range', 'config-line', 'config-vlan', 'dhcp-config', 'config-router', 'config-ext-nacl'];
  const IF_MODES = ['config-if', 'config-if-range'];
  const C = []; // {w:[], m:[], t:[types]|null, fn}
  const add = (w, m, fn, t) => C.push({ w: w.split(' '), m, fn, t: t || null });

  add('enable', ['user'], (c) => { c.s.mode = 'priv'; return []; });
  add('disable', ['priv'], (c) => { c.s.mode = 'user'; return []; });
  add('configure terminal', ['priv'], (c) => { c.s.mode = 'config'; return [L('Enter configuration commands, one per line.  End with CNTL/Z.')]; });
  add('exit', ['user', 'priv'].concat(CFG), (c) => {
    const m = c.s.mode;
    if (m === 'config-if-range') c.s.ifRange = null;
    c.s.mode = ['config-if', 'config-if-range', 'config-line', 'config-vlan', 'dhcp-config', 'config-router', 'config-ext-nacl'].includes(m) ? 'config' : m === 'config' ? 'priv' : 'user';
    return [];
  });
  add('end', CFG, (c) => { c.s.mode = 'priv'; c.s.ifRange = null; return []; });
  add('hostname <a>', ['config'], (c, a) => { c.dev.hostname = a[0]; c.dev.name = a[0]; c.mut = true; return []; });
  add('ip routing', ['config'], (c) => { c.dev.ipRouting = true; c.mut = true; return []; }, [L3SW]);
  add('no ip routing', ['config'], (c) => { c.dev.ipRouting = false; c.mut = true; return []; }, [L3SW]);
  add('interface range <rest>', ['config', 'config-if', 'config-if-range'], (c, a) => {
    const r = parseIfRange(c.dev, a.join(' '));
    if (!r) return [err("% Invalid input detected at '^' marker.")];
    c.s.mode = 'config-if-range'; c.s.ifRange = r.names; c.s.ifName = r.names[0];
    return [];
  });
  add('interface <rest>', ['config', 'config-if', 'config-if-range'], (c, a) => {
    const ci = canonIf(a.join(''));
    if (!ci) return [err("% Invalid input detected at '^' marker.")];
    let f = c.dev.interfaces[ci.name];
    if (!f && c.dev.type === RT && /\.\d+$/.test(ci.name)) {
      const parent = ci.name.replace(/\.\d+$/, '');
      if (c.dev.interfaces[parent]) { f = c.dev.interfaces[ci.name] = { name: ci.name, kind: 'router', parent, vlan: null, adminUp: true, mac: c.dev.interfaces[parent].mac, ip: null, mask: null, description: '' }; c.mut = true; }
    }
    if (!f && c.dev.type === L3SW && ci.vlan) {
      if (!c.dev.vlans[ci.vlan]) c.dev.vlans[ci.vlan] = 'VLAN' + String(ci.vlan).padStart(4, '0');
      const mac = Object.values(c.dev.interfaces)[0].mac;
      f = c.dev.interfaces[ci.name] = { name: ci.name, kind: 'svi', vlan: ci.vlan, adminUp: true, mac, ip: null, mask: null, description: '' };
      c.mut = true;
    }
    if (!f) return [err('% Invalid interface type and number')];
    c.s.mode = 'config-if'; c.s.ifName = ci.name; c.s.ifRange = null; return [];
  });
  add('enable secret <rest>', ['config'], (c, a) => { c.dev.security = c.dev.security || {}; c.dev.security.enableSecret = a.join(' '); c.mut = true; return []; });
  add('service password-encryption', ['config'], (c) => { c.dev.security = c.dev.security || {}; c.dev.security.passwordEncryption = true; c.mut = true; return []; });
  add('banner motd <rest>', ['config'], (c, a) => { c.dev.security = c.dev.security || {}; c.dev.security.bannerMotd = a.join(' '); c.mut = true; return []; });
  add('line console <a>', ['config'], (c, a) => { c.s.mode = 'config-line'; c.s.lineName = 'con ' + a[0]; return []; });
  add('line vty <a> <b>', ['config'], (c, a) => { c.s.mode = 'config-line'; c.s.lineName = 'vty ' + a[0] + ' ' + a[1]; return []; });
  add('password <rest>', ['config-line'], (c, a) => {
    c.dev.security = c.dev.security || {};
    if (String(c.s.lineName || '').startsWith('con')) c.dev.security.conPass = a.join(' ');
    else c.dev.security.vtyPass = a.join(' ');
    c.mut = true; return [];
  });
  add('login', ['config-line'], (c) => { c.dev.security = c.dev.security || {}; if (!String(c.s.lineName || '').startsWith('con')) c.dev.security.vtyLogin = 'login'; c.mut = true; return []; });
  add('login local', ['config-line'], (c) => { c.dev.security = c.dev.security || {}; c.dev.security.vtyLogin = 'login local'; c.mut = true; return []; });
  add('transport input <rest>', ['config-line'], (c, a) => { c.dev.security = c.dev.security || {}; c.dev.security.vtyTransport = a.join(' '); c.mut = true; return []; });
  add('exec-timeout <a> <b>', ['config-line'], (c, a) => { c.dev.security = c.dev.security || {}; c.dev.security.execTimeout = a[0] + ' ' + a[1]; c.mut = true; return []; });
  add('shutdown', IF_MODES, (c) => {
    const out = [];
    c.targets.forEach((f) => {
      f.adminUp = false;
      const msg = '%LINK-5-CHANGED: Interface ' + f.name + ', changed state to administratively down';
      out.push(L(msg, 'warn'));
      if (NS.packetEngine && NS.packetEngine.emitSyslog) NS.packetEngine.emitSyslog(c.state, c.dev, msg);
    });
    c.mut = true; return out;
  });
  add('no shutdown', IF_MODES, (c) => {
    const out = [];
    c.targets.forEach((f) => {
      f.adminUp = true;
      if (f.portSecurity) f.portSecurity.errDisabled = false;
      const msg = '%LINK-3-UPDOWN: Interface ' + f.name + ', changed state to up';
      out.push(L(msg, 'ok'));
      if (NS.packetEngine && NS.packetEngine.emitSyslog) NS.packetEngine.emitSyslog(c.state, c.dev, msg);
    });
    c.mut = true; return out;
  });
  add('description <rest>', IF_MODES, (c, a) => { c.targets.forEach((f) => { f.description = a.join(' '); }); c.mut = true; return []; });
  add('spanning-tree portfast', IF_MODES, (c) => { c.targets.forEach((f) => { f.portfast = true; }); c.mut = true; return []; }, SW_ALL);
  add('switchport mode access', IF_MODES, (c) => { c.targets.forEach((f) => { f.vlanMode = 'access'; }); c.mut = true; return []; }, SW_ALL);
  add('switchport mode trunk', IF_MODES, (c) => { c.targets.forEach((f) => { f.vlanMode = 'trunk'; }); c.mut = true; return []; }, SW_ALL);
  add('switchport trunk encapsulation dot1q', IF_MODES, () => [], SW_ALL);
  add('switchport access vlan <a>', IF_MODES, (c, a) => {
    const v = +a[0]; if (!(v >= 1 && v <= 4094)) return [err('% Invalid input detected at \'^\' marker.')];
    if (!c.dev.vlans[v]) c.dev.vlans[v] = 'VLAN' + String(v).padStart(4, '0');
    c.targets.forEach((f) => { f.accessVlan = v; }); c.mut = true; return [];
  }, SW_ALL);
  add('switchport trunk native vlan <a>', IF_MODES, (c, a) => { c.targets.forEach((f) => { f.nativeVlan = +a[0]; }); c.mut = true; return []; }, SW_ALL);
  add('switchport trunk allowed vlan <rest>', IF_MODES, (c, a) => {
    const op = a[0].toLowerCase();
    for (const f of c.targets) {
      if (op === 'all') f.trunkAllowed = Array.from({ length: 4094 }, (_, i) => i + 1);
      else if (op === 'none') f.trunkAllowed = [];
      else if (op === 'add' || op === 'remove' || op === 'except') {
        const l = parseVlanList(a[1] || ''); if (!l) return [err('% Invalid input detected at \'^\' marker.')];
        if (op === 'add') f.trunkAllowed = Array.from(new Set(f.trunkAllowed.concat(l)));
        else if (op === 'remove') f.trunkAllowed = f.trunkAllowed.filter((v) => !l.includes(v));
        else f.trunkAllowed = Array.from({ length: 4094 }, (_, i) => i + 1).filter((v) => !l.includes(v));
      } else {
        const l = parseVlanList(a[0]); if (!l) return [err('% Invalid input detected at \'^\' marker.')];
        f.trunkAllowed = l;
      }
    }
    c.mut = true; return [];
  }, SW_ALL);
  add('switchport port-security', IF_MODES, (c) => {
    if (c.targets.some((f) => !f.portSecurity)) return [err('% Port-security only supported on switchports.')];
    c.targets.forEach((f) => { f.portSecurity.enabled = true; }); c.mut = true; return [];
  }, SW_ALL);
  add('switchport port-security mac-address sticky', IF_MODES, (c) => {
    if (c.targets.some((f) => !f.portSecurity)) return [err('% Port-security only supported on switchports.')];
    c.targets.forEach((f) => {
      f.portSecurity.enabled = true; f.portSecurity.sticky = true;
      const l = linkOf(c.state, c.dev.id, f.name);
      if (l && f.portSecurity.macs.length < f.portSecurity.maxMacs) {
        const peerId = l.a.dev === c.dev.id ? l.b.dev : l.a.dev;
        const peerIf = l.a.dev === c.dev.id ? l.b.iface : l.a.iface;
        const pm = c.state.devices[peerId] && c.state.devices[peerId].interfaces[peerIf] && c.state.devices[peerId].interfaces[peerIf].mac;
        if (pm && !f.portSecurity.macs.includes(pm)) f.portSecurity.macs.push(pm);
      }
    });
    c.mut = true; return [];
  }, SW_ALL);
  add('switchport port-security maximum <a>', IF_MODES, (c, a) => {
    const n = +a[0]; if (!(n >= 1 && n <= 132) || c.targets.some((f) => !f.portSecurity)) return [err('% Invalid maximum value.')];
    c.targets.forEach((f) => { f.portSecurity.maxMacs = n; }); c.mut = true; return [];
  }, SW_ALL);
  add('switchport port-security violation <a>', IF_MODES, (c, a) => {
    const v = a[0].toLowerCase(); if (!['shutdown', 'protect', 'restrict'].includes(v) || c.targets.some((f) => !f.portSecurity)) return [err('% Invalid violation mode.')];
    c.targets.forEach((f) => { f.portSecurity.violation = v === 'protect' ? 'protect' : 'shutdown'; }); c.mut = true; return [];
  }, SW_ALL);
  add('vtp mode <a>', ['config'], (c, a) => {
    const m = a[0].toLowerCase();
    if (!['server', 'client', 'transparent'].includes(m)) return [err('% Invalid VTP mode.')];
    if (!c.dev.vtp) c.dev.vtp = { mode: 'server', domain: '', password: '', revision: 0 };
    c.dev.vtp.mode = m; c.mut = true; M.syncVtp(c.state, c.dev.id);
    return [L('Setting device to VTP ' + m.toUpperCase() + ' mode.')];
  }, SW_ALL);
  add('vtp domain <rest>', ['config'], (c, a) => {
    if (!c.dev.vtp) c.dev.vtp = { mode: 'server', domain: '', password: '', revision: 0 };
    const prev = c.dev.vtp.domain || 'NULL';
    c.dev.vtp.domain = a.join(' '); c.mut = true; M.syncVtp(c.state, c.dev.id);
    return [L('Changing VTP domain name from ' + prev + ' to ' + c.dev.vtp.domain)];
  }, SW_ALL);
  add('vtp password <rest>', ['config'], (c, a) => {
    if (!c.dev.vtp) c.dev.vtp = { mode: 'server', domain: '', password: '', revision: 0 };
    c.dev.vtp.password = a.join(' '); c.mut = true; M.syncVtp(c.state, c.dev.id);
    return [L('Setting device VLAN database password to ' + c.dev.vtp.password)];
  }, SW_ALL);
  add('ip address <a> <b>', IF_MODES, (c, a) => {
    if (!U.isValidIp(a[0]) || !U.isValidMask(a[1])) return [err('% Invalid input detected at \'^\' marker.')];
    c.targets.forEach((f) => { f.ip = a[0]; f.mask = a[1]; }); c.mut = true;
    const out = [];
    if (M.findDuplicateIps && c.targets[0]) {
      const dups = M.findDuplicateIps(c.state, c.dev.id, c.targets[0].name, a[0]);
      if (dups.length) out.push(L(NS.i18n.t('dupIpWarn', { ip: a[0], devs: dups.map((d) => d.device.name).join(', ') }), 'warn'));
    }
    return out;
  }, RT_ALL);
  add('no ip address', IF_MODES, (c) => {
    c.targets.forEach((f) => { f.ip = null; f.mask = null; }); c.mut = true; return [];
  }, RT_ALL);
  add('ip helper-address <a>', IF_MODES, (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Invalid input detected at \'^\' marker.')];
    c.targets.forEach((f) => { f.helperAddress = a[0]; }); c.mut = true; return [];
  }, RT_ALL);
  add('ip dhcp excluded-address <rest>', ['config'], (c, a) => {
    if (!a.length || !U.isValidIp(a[0]) || (a[1] && !U.isValidIp(a[1]))) return [err('% Invalid input detected at \'^\' marker.')];
    c.dev.dhcpExcluded = c.dev.dhcpExcluded || [];
    c.dev.dhcpExcluded.push({ start: a[0], end: a[1] || a[0] });
    c.mut = true; return [];
  }, RT_ALL);
  add('ip dhcp pool <a>', ['config'], (c, a) => {
    const name = a[0];
    if (!c.dev.dhcpPools) c.dev.dhcpPools = {};
    let key = Object.keys(c.dev.dhcpPools).find((k) => c.dev.dhcpPools[k].name.toLowerCase() === name.toLowerCase());
    if (!key) { key = name; c.dev.dhcpPools[key] = { name, network: null, mask: null, offer: null, gateway: null, dns: null }; }
    c.s.mode = 'dhcp-config'; c.s.dhcpPoolKey = key; c.mut = true; return [];
  }, RT_ALL);
  add('network <a> <b>', ['dhcp-config'], (c, a) => {
    if (!U.isValidIp(a[0]) || !U.isValidMask(a[1])) return [err('% Invalid input detected at \'^\' marker.')];
    const p = c.dev.dhcpPools[c.s.dhcpPoolKey];
    const net = U.getNetworkAddress(a[0], a[1]);
    p.network = net; p.mask = a[1];
    p.offer = U.intToIp((U.ipToInt(net) + (U.maskToCidr(a[1]) <= 24 ? 50 : 10)) >>> 0);
    c.mut = true; return [];
  }, RT_ALL);
  add('default-router <a>', ['dhcp-config'], (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Invalid input detected at \'^\' marker.')];
    c.dev.dhcpPools[c.s.dhcpPoolKey].gateway = a[0]; c.mut = true; return [];
  }, RT_ALL);
  add('dns-server <a>', ['dhcp-config'], (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Invalid input detected at \'^\' marker.')];
    c.dev.dhcpPools[c.s.dhcpPoolKey].dns = a[0]; c.mut = true; return [];
  }, RT_ALL);
  add('ip route <a> <b> <c>', ['config'], (c, a) => {
    if (!U.isValidIp(a[0]) || !U.isValidMask(a[1]) || !U.isValidIp(a[2])) return [err('% Invalid input detected at \'^\' marker.')];
    if (!c.dev.staticRoutes) c.dev.staticRoutes = [];
    const net = U.getNetworkAddress(a[0], a[1]);
    if (!c.dev.staticRoutes.some((r) => r.network === net && r.mask === a[1] && r.nextHop === a[2])) c.dev.staticRoutes.push({ network: net, mask: a[1], nextHop: a[2] });
    c.mut = true; return [];
  }, RT_ALL);
  add('no ip route <a> <b> <c>', ['config'], (c, a) => {
    if (!c.dev.staticRoutes) return [];
    const net = U.isValidIp(a[0]) && U.isValidMask(a[1]) ? U.getNetworkAddress(a[0], a[1]) : a[0];
    c.dev.staticRoutes = c.dev.staticRoutes.filter((r) => !(r.network === net && r.mask === a[1] && r.nextHop === a[2]));
    c.mut = true; return [];
  }, RT_ALL);
  add('encapsulation dot1Q <a>', IF_MODES, (c, a) => { c.targets.forEach((f) => { f.vlan = +a[0]; }); c.mut = true; return []; }, [RT]);
  add('router ospf <a>', ['config'], (c, a) => {
    const pid = +a[0]; if (!(pid >= 1 && pid <= 65535)) return [err('% Invalid process ID.')];
    if (!c.dev.ospf) c.dev.ospf = { processId: pid, routerId: null, networks: [], passiveInterfaces: [] };
    else c.dev.ospf.processId = pid;
    c.s.mode = 'config-router'; c.s.ospfPid = pid; c.mut = true; return [];
  }, RT_ALL);
  add('router-id <a>', ['config-router'], (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Invalid router-id.')];
    c.dev.ospf.routerId = a[0]; c.mut = true; return [];
  }, RT_ALL);
  add('network <a> <b> area <c>', ['config-router'], (c, a) => {
    if (!U.isValidIp(a[0]) || !U.isValidIp(a[1])) return [err('% Invalid input detected at \'^\' marker.')];
    const ex = c.dev.ospf.networks.some((n) => n.network === a[0] && n.wildcard === a[1] && n.area === a[2]);
    if (!ex) c.dev.ospf.networks.push({ network: a[0], wildcard: a[1], area: a[2] });
    c.mut = true; return [];
  }, RT_ALL);
  add('passive-interface <rest>', ['config-router'], (c, a) => {
    const raw = a.join(' ');
    const ci = raw.toLowerCase() === 'default' ? { name: 'default' } : canonIf(raw);
    if (!ci) return [err('% Invalid interface.')];
    if (!c.dev.ospf.passiveInterfaces.includes(ci.name)) c.dev.ospf.passiveInterfaces.push(ci.name);
    c.mut = true; return [];
  }, RT_ALL);
  add('ip access-list extended <a>', ['config'], (c, a) => {
    c.dev.acls = c.dev.acls || {};
    if (!c.dev.acls[a[0]]) c.dev.acls[a[0]] = [];
    c.s.mode = 'config-ext-nacl'; c.s.aclName = a[0]; c.mut = true; return [];
  }, RT_ALL);
  add('permit <rest>', ['config-ext-nacl'], (c, a) => {
    const r = parseAclRule('permit', a);
    if (!r) return [err('% Invalid ACL rule syntax.')];
    c.dev.acls[c.s.aclName].push(r); c.mut = true; return [];
  }, RT_ALL);
  add('deny <rest>', ['config-ext-nacl'], (c, a) => {
    const r = parseAclRule('deny', a);
    if (!r) return [err('% Invalid ACL rule syntax.')];
    c.dev.acls[c.s.aclName].push(r); c.mut = true; return [];
  }, RT_ALL);
  add('access-list <a> <rest>', ['config'], (c, a) => {
    const num = a[0], act = (a[1] || '').toLowerCase();
    if (!['permit', 'deny'].includes(act)) return [err('% Invalid ACL action.')];
    const r = parseAclRule(act, a.slice(2));
    if (!r) return [err('% Invalid ACL rule syntax.')];
    c.dev.acls = c.dev.acls || {};
    if (!c.dev.acls[num]) c.dev.acls[num] = [];
    c.dev.acls[num].push(r); c.mut = true; return [];
  }, RT_ALL);
  add('ip access-group <a> <b>', IF_MODES, (c, a) => {
    const dir = a[1].toLowerCase();
    if (!['in', 'out'].includes(dir)) return [err('% Direction must be in or out.')];
    c.targets.forEach((f) => { if (dir === 'in') f.aclIn = a[0]; else f.aclOut = a[0]; });
    c.mut = true; return [];
  }, RT_ALL);
  add('ip domain-name <a>', ['config'], (c, a) => {
    c.dev.ssh = c.dev.ssh || {}; c.dev.ssh.domainName = a[0]; c.mut = true; return [];
  }, ALL_IOS);
  add('username <rest>', ['config'], (c, a) => {
    if (a.length < 3) return [err('% Incomplete command.')];
    c.dev.ssh = c.dev.ssh || {}; c.dev.ssh.users = c.dev.ssh.users || [];
    let priv = 1, secret = '';
    if ((a[1] || '').toLowerCase() === 'privilege' && a[2] && (a[3] || '').toLowerCase() === 'secret' && a[4]) {
      priv = +a[2]; secret = a.slice(4).join(' ');
    } else if ((a[1] || '').toLowerCase() === 'secret' && a[2]) {
      secret = a.slice(2).join(' ');
    } else return [err('% Invalid username syntax. Use: username <name> [privilege 15] secret <pass>')];
    c.dev.ssh.users = c.dev.ssh.users.filter((u) => u.user !== a[0]);
    c.dev.ssh.users.push({ user: a[0], priv, secret });
    c.mut = true; return [];
  }, ALL_IOS);
  add('crypto key generate rsa', ['config'], (c) => {
    c.dev.ssh = c.dev.ssh || {};
    if (!c.dev.ssh.domainName) return [err('% Please define a domain-name first.')];
    c.dev.ssh.rsaBits = 1024; c.mut = true;
    return [L('The name for the keys will be: ' + c.dev.hostname + '.' + c.dev.ssh.domainName), L('% Generating 1024 bit RSA keys, keys will be non-exportable...[OK]', 'ok')];
  }, ALL_IOS);
  add('crypto key generate rsa modulus <a>', ['config'], (c, a) => {
    const bits = +a[0]; if (!(bits >= 512 && bits <= 4096)) return [err('% Invalid modulus size.')];
    c.dev.ssh = c.dev.ssh || {};
    if (!c.dev.ssh.domainName) return [err('% Please define a domain-name first.')];
    c.dev.ssh.rsaBits = bits; c.mut = true;
    return [L('The name for the keys will be: ' + c.dev.hostname + '.' + c.dev.ssh.domainName), L('% Generating ' + bits + ' bit RSA keys, keys will be non-exportable...[OK]', 'ok')];
  }, ALL_IOS);
  add('ip ssh version <a>', ['config'], (c, a) => {
    const v = +a[0]; if (v !== 1 && v !== 2) return [err('% Invalid SSH version.')];
    c.dev.ssh = c.dev.ssh || {}; c.dev.ssh.version = v; c.mut = true; return [];
  }, ALL_IOS);
  add('vlan <a>', ['config', 'config-vlan'], (c, a) => {
    if (c.dev.vtp && c.dev.vtp.mode === 'client') return [err('VTP VLAN configuration not allowed when device is in CLIENT mode.')];
    const v = +a[0]; if (!(v >= 1 && v <= 4094)) return [err('% Invalid input detected at \'^\' marker.')];
    if (!c.dev.vlans[v]) { c.dev.vlans[v] = 'VLAN' + String(v).padStart(4, '0'); if (c.dev.vtp) c.dev.vtp.revision++; }
    c.s.mode = 'config-vlan'; c.s.vlanId = v; c.mut = true; M.syncVtp(c.state, c.dev.id); return [];
  }, SW_ALL);
  add('name <rest>', ['config-vlan'], (c, a) => {
    if (c.s.vlanId && c.dev.vlans) {
      c.dev.vlans[c.s.vlanId] = a.join(' ');
      if (c.dev.vtp) c.dev.vtp.revision++;
      c.mut = true; M.syncVtp(c.state, c.dev.id);
    }
    return [];
  }, SW_ALL);
  add('logging <a>', ['config'], (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Invalid syslog server IP.')];
    c.dev.syslogServer = a[0]; c.mut = true; return [];
  });
  add('logging host <a>', ['config'], (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Invalid syslog server IP.')];
    c.dev.syslogServer = a[0]; c.mut = true; return [];
  });
  add('no logging host', ['config'], (c) => { c.dev.syslogServer = null; c.mut = true; return []; });
  add('no logging <a>', ['config'], (c) => { c.dev.syslogServer = null; c.mut = true; return []; });
  add('copy running-config <rest>', ['priv'], (c, a) => {
    const argStr = a.join(' ').trim();
    if (/^startup-config$/i.test(argStr)) {
      c.dev.startupSaved = true; c.mut = true;
      return [L('Destination filename [startup-config]?'), L('Building configuration...'), L('[OK]', 'ok')];
    }
    let srvIp = null, fileName = null;
    const urlM = argStr.match(/^tftp:\/\/([^\s/]+)(?:\/(\S+))?$/i);
    const spM = argStr.match(/^tftp(?:\s+(\S+)(?:\s+(\S+))?)?$/i);
    if (urlM) { srvIp = urlM[1]; fileName = urlM[2] || (c.dev.hostname + '-confg'); }
    else if (spM && spM[1]) { srvIp = spM[1]; fileName = spM[2] || (c.dev.hostname + '-confg'); }
    else return [err('% Usage: copy running-config startup-config | copy running-config tftp://<ip>/<filename>')];
    if (!U.isValidIp(srvIp)) return [err('% Invalid TFTP server IP: ' + srvIp)];
    const r = NS.packetEngine.simulateTraffic(c.state, { srcId: c.dev.id, protocol: 'TFTP', dstIp: srvIp, dstPort: 69 });
    c.trigger = { result: r };
    if (!r.success) return [err('%Error opening tftp://' + srvIp + '/' + fileName + ' (' + r.dropReason + ')')];
    const owner = M.findDeviceByIp(c.state, srvIp);
    if (!owner || owner.device.type !== 'pt-server') return [err('%Error opening tftp://' + srvIp + '/' + fileName + ' (Destination is not a TFTP server)')];
    const ps = M.ensurePtServices ? M.ensurePtServices(owner.device) : owner.device.ptServices;
    const cfg = runningConfig(c.state, c.dev).join('\n');
    ps.tftp.files[fileName] = cfg;
    c.mut = true;
    return [
      L('Address or name of remote host [' + srvIp + ']?'),
      L('Destination filename [' + fileName + ']?'),
      L('Writing ' + fileName + ' ....!'),
      L('[OK - ' + cfg.length + ' bytes copied]', 'ok')
    ];
  });
  add('write memory', ['priv'], (c) => { c.dev.startupSaved = true; c.mut = true; return [L('Building configuration...'), L('[OK]', 'ok')]; });
  add('erase startup-config', ['priv'], (c) => { c.dev.startupSaved = false; c.mut = true; return [L('Erasing the nvram filesystem will remove all configuration files!'), L('[OK]', 'ok')]; });
  add('reload', ['priv'], (c) => {
    c.s.mode = 'user'; c.s.ifName = null; c.s.ifRange = null; c.s.vlanId = null; c.s.dhcpPoolKey = null;
    return [L('System reloaded cleanly.', 'info')];
  });
  add('show running-config', ALLP, (c) => runningConfig(c.state, c.dev).map((t) => L(t)));
  add('show ip interface brief', ALLP, (c) => ipBrief(c.state, c.dev).map((t) => L(t)));
  add('show vlan brief', ALLP, (c) => vlanBrief(c.dev).map((t) => L(t)), SW_ALL);
  add('show vtp status', ALLP, (c) => vtpStatus(c.dev).map((t) => L(t)), SW_ALL);
  add('show port-security', ALLP, (c) => portSecurityShow(c.dev).map((t) => L(t)), SW_ALL);
  const trunkFn = (c) => { const r = trunkInfo(c.state, c.dev); return r.length ? r.map((t) => L(t)) : []; };
  add('show interface trunk', ALLP, trunkFn, SW_ALL);
  add('show interfaces trunk', ALLP, trunkFn, SW_ALL);
  add('show ip route', ALLP, (c) => ipRoute(c.state, c.dev).map((t) => L(t)), RT_ALL);
  add('show ip protocols', ALLP, (c) => {
    if (!c.dev.ospf) return [L('No active dynamic routing protocols configured.')];
    const o = [L('Routing Protocol is "ospf ' + c.dev.ospf.processId + '"'), L('  Router ID ' + (c.dev.ospf.routerId || '0.0.0.0')), L('  Routing for Networks:')];
    (c.dev.ospf.networks || []).forEach((n) => o.push(L('    ' + n.network + ' ' + n.wildcard + ' area ' + n.area)));
    if (c.dev.ospf.passiveInterfaces && c.dev.ospf.passiveInterfaces.length) o.push(L('  Passive Interface(s): ' + c.dev.ospf.passiveInterfaces.join(', ')));
    return o;
  }, RT_ALL);
  add('show ip ospf neighbor', ALLP, (c) => {
    if (!c.dev.ospf) return [L('% OSPF process not configured.')];
    return [L(pad('Neighbor ID', 16) + pad('Pri', 5) + pad('State', 14) + pad('Dead Time', 11) + 'Interface'), L('(OSPF enabled for PID ' + c.dev.ospf.processId + ')')];
  }, RT_ALL);
  add('show access-lists', ALLP, (c) => {
    const acls = c.dev.acls || {}, names = Object.keys(acls);
    if (!names.length) return [L('No access lists configured.')];
    const o = [];
    names.forEach((n) => {
      o.push(L('Extended IP access list ' + n));
      acls[n].forEach((r, idx) => o.push(L('    ' + ((idx + 1) * 10) + ' ' + r.raw)));
    });
    return o;
  }, RT_ALL);
  add('show ip ssh', ALLP, (c) => {
    const s = c.dev.ssh || {};
    if (!s.rsaBits) return [L('SSH Disabled - version ' + (s.version || '1.99')), L('%Please create RSA keys to enable SSH.')];
    return [L('SSH Enabled - version ' + (s.version || 2).toFixed(1), 'ok'), L('Authentication timeout: 120 secs; Authentication retries: 3'), L('RSA Key Size: ' + s.rsaBits + ' bits')];
  }, ALL_IOS);
  add('show mac address-table', ALLP, (c) => macTable(c.state, c.dev).map((t) => L(t)), SW_ALL);
  add('show arp', ALLP, (c) => {
    const o = [L(pad('Protocol', 10) + pad('Address', 16) + pad('Age', 6) + pad('Hardware Addr', 16) + 'Type  Interface')];
    Object.values(c.state.devices).forEach((d) => Object.values(d.interfaces).forEach((f) => {
      if (!f.ip || d.id === c.dev.id) return;
      const eg = Object.values(c.dev.interfaces).find((x) => x.ip && U.sameSubnet(x.ip, x.mask, f.ip));
      if (eg) o.push(L(pad('Internet', 10) + pad(f.ip, 16) + pad('0', 6) + pad(U.macCisco(f.mac), 16) + 'ARPA  ' + eg.name));
    }));
    return o;
  }, RT_ALL);
  add('show ip dhcp binding', ALLP, (c) => {
    const o = [L('Bindings from all pools not associated with VRF:'), L(pad('IP address', 16) + 'Client-ID/Hardware address')];
    Object.values(c.state.devices).forEach((d) => { if (d.type !== 'windows') return; const f = M.primaryIface(d); if (f.dhcp && /^192\.168\.(10|20)\./.test(f.ip || '')) o.push(L(pad(f.ip, 16) + U.macCisco(f.mac))); });
    return o;
  }, RT_ALL);
  add('ping <a>', ALLP, (c, a) => {
    if (!U.isValidIp(a[0])) return [err('% Unrecognized host or address, or protocol not running.')];
    const r = NS.packetEngine.simulateTraffic(c.state, { srcId: c.dev.id, protocol: 'ICMP', dstIp: a[0] });
    c.trigger = { srcId: c.dev.id, protocol: 'ICMP', dstIp: a[0] };
    return pingOut(r, a[0]);
  });

  /* ---------- matching ---------- */
  function matchSpec(spec, toks) {
    const r = { abbrev: false, args: [], complete: true, spec };
    const w = spec.w;
    for (let i = 0; i < w.length; i++) {
      const k = w[i];
      if (k === '<rest>') { r.args.push(...toks.slice(i)); if (toks.length <= i) r.complete = false; return r; }
      if (i >= toks.length) { r.complete = false; return r; }
      if (k[0] === '<') { r.args.push(toks[i]); continue; }
      const t = toks[i].toLowerCase(), kl = k.toLowerCase();
      if (t === kl) continue;
      if (kl.startsWith(t)) { r.abbrev = true; continue; }
      return null;
    }
    if (toks.length > w.length) return null;
    return r;
  }
  function fullText(m, toks, dev) {
    const parts = [];
    m.spec.w.forEach((k, i) => {
      if (k === '<rest>') { parts.push(...toks.slice(i)); return; }
      if (k[0] === '<') {
        let v = toks[i];
        if (m.spec.w[0] === 'interface') { const ci = canonIf(toks.slice(i).join('')); if (ci) v = ci.name; }
        parts.push(v); return;
      }
      parts.push(k);
    });
    if (m.spec.w[0] === 'interface' && m.spec.w[1] === 'range') {
      const ri = dev ? parseIfRange(dev, toks.slice(2).join(' ')) : null;
      return ri ? 'interface range ' + ri.names.join(', ') : parts.join(' ');
    }
    if (m.spec.w[0] === 'interface') { const ci = canonIf(toks.slice(1).join('')); return ci ? 'interface ' + ci.name : parts.join(' '); }
    return parts.join(' ');
  }

  function execute(state, s, rawLine, opts) {
    const strict = !opts || opts.strict !== false;
    const dev = state.devices[s.deviceId];
    const line = rawLine.trim();
    const out = { lines: [], mutated: false, trigger: null };
    if (!line) return out;
    if (line === '?' || line.toLowerCase() === 'help') {
      const seen = new Set();
      C.filter((c) => c.m.includes(s.mode) && (!c.t || c.t.includes(dev.type))).forEach((c) => { const t = c.w.join(' '); if (!seen.has(t)) { seen.add(t); out.lines.push(L('  ' + t)); } });
      out.lines.unshift(L('Commands available in this mode (full syntax):', 'info'));
      return out;
    }
    let toks = line.split(/\s+/);
    let mode = s.mode;
    if (toks[0].toLowerCase() === 'do' && CFG.includes(s.mode)) { toks = toks.slice(1); mode = 'priv'; if (!toks.length) return out; }
    // `no` + keyword
    let cands = [];
    C.forEach((c) => {
      if (!c.m.includes(mode) || (c.t && !c.t.includes(dev.type))) return;
      const m = matchSpec(c, toks); if (m) cands.push(m);
    });
    const exact = cands.filter((m) => !m.abbrev && m.complete);
    let pick = null;
    if (exact.length) pick = exact[0];
    else {
      const comp = cands.filter((m) => m.complete);
      if (comp.length) {
        const fns = new Set(comp.map((m) => m.spec.fn));
        if (fns.size > 1) { out.lines.push(err('% Ambiguous command:  "' + line + '"')); return out; }
        pick = comp[0];
      } else if (cands.length) { out.lines.push(err('% Incomplete command.')); return out; }
    }
    if (!pick) { out.lines.push(err("% Invalid input detected at '^' marker.")); return out; }

    // interface-name abbreviation counts as abbreviation too
    let abbr = pick.abbrev;
    if (pick.spec.w[0] === 'interface') {
      if (pick.spec.w[1] === 'range') {
        const ri = parseIfRange(dev, toks.slice(2).join(' '));
        if (ri && ri.abbreviated) abbr = true;
      } else {
        const ci = canonIf(toks.slice(1).join(''));
        if (ci && ci.abbreviated) abbr = true;
      }
    }
    if (abbr && strict) {
      out.lines.push(L('[EXAM STRICT SYNTAX] Abbreviated command rejected: "' + line + '"', 'warn'));
      out.lines.push(L('  Exam answers require the full command → ' + fullText(pick, toks, dev), 'warn'));
      out.lines.push(L('  (Turn off "Strict Syntax" in the terminal toolbar to allow IOS abbreviations.)', 'dim'));
      return out;
    }
    const targets = (s.mode === 'config-if-range' && s.ifRange && s.ifRange.length)
      ? s.ifRange.map((n) => dev.interfaces[n]).filter(Boolean)
      : (s.ifName && dev.interfaces[s.ifName] ? [dev.interfaces[s.ifName]] : []);
    const ctx = { state, dev, s, cur: s.ifName ? dev.interfaces[s.ifName] : null, targets, mut: false, trigger: null };
    out.lines = pick.spec.fn(ctx, pick.args) || [];
    out.mutated = ctx.mut;
    out.trigger = ctx.trigger;
    return out;
  }

  NS.ciscoCli = { create, prompt, execute, canonIf };
})(window.NetSim);
