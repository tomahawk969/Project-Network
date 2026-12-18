/* Deterministic packet evaluation engine — window.NetSim.packetEngine
 * Evaluates the *actual configuration state* hop by hop and reports the exact
 * device + OSI layer at which a packet is dropped. */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel;
  const BCAST = 'FF:FF:FF:FF:FF:FF';
  const D = (k, v) => (NS.i18n ? NS.i18n.t(k, v) : k);

  /* ---------- hop construction ---------- */
  function pushHop(hops, o) {
    const fl = o.status === 'drop' ? o.layer : null;
    const osi = {};
    for (let n = 1; n <= 4; n++) {
      const txt = o['l' + n];
      let st;
      if (fl) st = n < fl ? (txt ? 'ok' : 'idle') : n === fl ? 'fail' : 'idle';
      else st = txt ? 'ok' : 'idle';
      osi['l' + n] = { state: st, text: txt || (fl && n > fl ? 'Not reached — packet dropped at Layer ' + fl : '— not processed by this device') };
    }
    const hop = {
      stepIndex: hops.length, deviceId: o.dev, fromDeviceId: o.from || null, linkId: o.link || null,
      dir: o.dir || 'fwd', status: o.status || 'ok', failedLayer: fl, summary: o.summary || '', osi, ip: o.ip || null,
      storyKey: o.storyKey || null, storyVars: o.storyVars || null, dropKey: o.dropKey || null, dropVars: o.dropVars || null
    };
    hops.push(hop);
    return hop;
  }
  function drop(hops, pk, dev, layer, key, vars, o) {
    const reason = D(key, vars);
    pushHop(hops, Object.assign({ dev, status: 'drop', layer, summary: 'DROP (L' + layer + '): ' + reason, dir: pk.dir, dropKey: key, dropVars: vars || {} }, o || {}, { ['l' + layer]: reason }));
    return { fail: { dev, layer, reason, reasonKey: key, reasonVars: vars || {} } };
  }

  const l2t = (f) => f.srcMac + ' → ' + f.dstMac + ' · ' + (f.tagged ? '802.1Q tag: VLAN ' + f.vlan : f.vlan ? 'untagged (access VLAN ' + f.vlan + ')' : 'untagged');
  const l3t = (pk, dst) => (pk.srcIp || '0.0.0.0') + ' → ' + dst + ' · TTL ' + pk.ttl;
  function l4t(pk) {
    if (pk.proto === 'ICMP') return 'ICMP ' + pk.kind + (pk.reply ? ' (type 0)' : ' (type 8)');
    return pk.proto + ' ' + pk.sport + ' → ' + pk.dport + ' [' + pk.kind + ']';
  }

  /* ---------- physical path ---------- */
  function isTransit(d) { return d.type === 'cisco-switch' || d.type === 'cisco-l3switch' || d.type === 'wireless-router'; }
  function physPath(state, fromId, toId) {
    const q = [[fromId]], seen = new Set([fromId]);
    while (q.length) {
      const p = q.shift(), cur = p[p.length - 1];
      if (cur === toId) return p;
      if (cur !== fromId && !isTransit(state.devices[cur])) continue;
      for (const l of state.links) {
        let n = null;
        if (l.a.dev === cur) n = l.b.dev; else if (l.b.dev === cur) n = l.a.dev;
        if (n && !seen.has(n)) { seen.add(n); q.push(p.concat(n)); }
      }
    }
    return null;
  }

  /* ---------- L2 walk ---------- */
  function walk(state, hops, path, frame, pk, o) {
    o = o || {};
    for (let i = 1; i < path.length; i++) {
      const A = path[i - 1], B = path[i], isLast = i === path.length - 1;
      const dev = state.devices[B];
      const lb = M.linkBetween(state, A, B);
      const inIf = dev.interfaces[lb.bIface];
      const base = { dev: B, from: A, link: lb.link.id, dir: pk.dir, pk };
      if (dev.poweredOn === false) {
        return drop(hops, pk, B, 1, 'dropPoweredOff', { dev: dev.name }, base);
      }
      const inName = lb.bIface;
      let outName = null, outIf = null;
      if (!isLast) { const lb2 = M.linkBetween(state, B, path[i + 1]); outName = lb2.aIface; outIf = dev.interfaces[outName]; }

      // Layer 1: cable mismatch & ingress
      const lst = M.evaluateLinkStatus(state, lb.link);
      if (lst.cableMismatch) {
        return drop(hops, pk, B, 1, 'dropCableMismatch', { a: state.devices[A].name, b: dev.name, actual: lst.actualCable, expected: lst.expectedCable }, base);
      }
      if (inIf.portSecurity && inIf.portSecurity.errDisabled) {
        return drop(hops, pk, B, 1, 'dropErrDisabled', { dev: dev.name, iface: inName }, base);
      }
      if (inIf.adminUp === false) {
        return drop(hops, pk, B, 1, 'dropAdminDown', { dev: dev.name, iface: inName }, base);
      }
      // wireless association / MAC filter
      if (lb.link.wireless) {
        const wr = dev.type === 'wireless-router' ? dev : state.devices[A];
        const clientId = dev.type === 'wireless-router' ? A : B;
        const cmac = M.primaryIface(state.devices[clientId]).mac;
        if (M.macFilterBlocks(wr, cmac)) {
          return drop(hops, pk, wr.id, 2, 'dropMacFilter', { mode: wr.macFilterMode === 'permit' ? 'Permit/Allow' : 'Prevent/Deny', mac: cmac }, Object.assign({}, base, { dev: wr.id, l1: 'Radio link: 802.11 signal present' }));
        }
      }
      const l1ok = 'Link ' + inName + ' up/up';

      if (dev.type === 'cisco-switch' || dev.type === 'cisco-l3switch') {
        const swInfo = {};
        if (inIf.portSecurity && inIf.portSecurity.enabled && inIf.vlanMode === 'access' && pk.dir === 'fwd') {
          const ps = inIf.portSecurity;
          if (!ps.macs.includes(frame.srcMac)) {
            if (ps.sticky && ps.macs.length < ps.maxMacs) {
              ps.macs.push(frame.srcMac);
            } else {
              ps.violations = (ps.violations || 0) + 1;
              if (pk.dport !== 514) emitSyslog(state, dev, '%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation on ' + inName + ' from MAC ' + frame.srcMac);
              if (ps.violation === 'shutdown') {
                ps.errDisabled = true;
                inIf.adminUp = false;
                return drop(hops, pk, B, 2, 'dropPortSecShut', { iface: inName, mac: frame.srcMac }, Object.assign({}, base, { l1: l1ok }));
              }
              return drop(hops, pk, B, 2, 'dropPortSecProt', { iface: inName, mac: frame.srcMac }, Object.assign({}, base, { l1: l1ok }));
            }
          }
        }
        if (inIf.vlanMode === 'access') {
          if (frame.tagged) return drop(hops, pk, B, 2, 'dropAccessTagged', { iface: inName, vlan: inIf.accessVlan, fvlan: frame.vlan }, Object.assign({}, base, { l1: l1ok }));
          frame.vlan = inIf.accessVlan;
          swInfo.in = 'access VLAN ' + frame.vlan;
        } else {
          if (frame.tagged) {
            if (!inIf.trunkAllowed.includes(frame.vlan)) return drop(hops, pk, B, 2, 'dropTrunkInNotAllowed', { vlan: frame.vlan, iface: inName }, Object.assign({}, base, { l1: l1ok }));
          } else if (frame.vlan == null) frame.vlan = inIf.nativeVlan;
          swInfo.in = 'trunk (tag VLAN ' + frame.vlan + ')';
        }
        if (!dev.vlans[frame.vlan]) return drop(hops, pk, B, 2, 'dropVlanMissing', { vlan: frame.vlan, dev: dev.name }, Object.assign({}, base, { l1: l1ok }));
        if (isLast) { return { ok: true, last: { from: A, linkId: lb.link.id, ingress: inName } }; }
        // egress
        if (outIf.adminUp === false) return drop(hops, pk, B, 1, 'dropEgressAdminDown', { dev: dev.name, iface: outName }, Object.assign({}, base, { l1: l1ok }));
        if (outIf.vlanMode === 'access') {
          if (outIf.accessVlan !== frame.vlan) return drop(hops, pk, B, 2, 'dropEgressAccessMismatch', { iface: outName, avlan: outIf.accessVlan, fvlan: frame.vlan }, Object.assign({}, base, { l1: l1ok }));
          frame.tagged = false;
        } else {
          if (!outIf.trunkAllowed.includes(frame.vlan)) return drop(hops, pk, B, 2, 'dropTrunkOutNotAllowed', { vlan: frame.vlan, iface: outName }, Object.assign({}, base, { l1: l1ok }));
          frame.tagged = frame.vlan !== outIf.nativeVlan;
        }
        pushHop(hops, Object.assign({}, base, {
          summary: dev.name + ' switches frame ' + inName + ' → ' + outName + ' (VLAN ' + frame.vlan + ')',
          storyKey: 'storySwitchFwd', storyVars: { dev: dev.name, inPort: inName, outPort: outName, vlan: frame.vlan },
          l1: l1ok + ' · egress ' + outName + ' up/up',
          l2: l2t(frame) + ' · in: ' + swInfo.in + ' → out: ' + (outIf.vlanMode === 'trunk' ? 'trunk' : 'access VLAN ' + outIf.accessVlan)
        }));
        continue;
      }

      if (dev.type === 'wireless-router') {
        if (dev.portMode !== 'LAN') {
          return drop(hops, pk, B, 2, 'dropWrWanMode', { dev: dev.name }, Object.assign({}, base, { l1: l1ok }));
        }
        if (isLast) return { ok: true, last: { from: A, linkId: lb.link.id, ingress: inName } };
        if (outIf.adminUp === false) return drop(hops, pk, B, 1, 'dropEgressAdminDown', { dev: dev.name, iface: outName }, Object.assign({}, base, { l1: l1ok }));
        const rogue = o.dhcpIntercept && dev.dhcpEnabled;
        const h = {
          summary: rogue ? 'ROGUE DHCP: ' + dev.name + ' (LAN mode) answers the DHCPDISCOVER locally' : dev.name + ' bridges ' + inName + ' ↔ ' + outName,
          storyKey: rogue ? 'storyRogueDhcp' : 'storyBridge',
          storyVars: rogue ? { dev: dev.name, ip: dev.dhcpPoolStart, gw: dev.lanIp } : { dev: dev.name, inPort: inName, outPort: outName },
          l1: l1ok + ' · ' + outName + ' up/up',
          l2: l2t(frame) + ' · bridge ' + inName + ' → ' + outName + (lb.link.wireless || M.linkBetween(state, B, path[i + 1]).link.wireless ? ' · MAC filter: ' + (dev.macFilterEnabled ? 'client permitted' : 'disabled') : '')
        };
        if (rogue) {
          const hop = pushHop(hops, Object.assign({}, base, h, { status: 'drop', layer: 3, dropKey: 'dropRogueDhcp', dropVars: { dev: dev.name, ip: dev.dhcpPoolStart, gw: dev.lanIp }, l3: 'Rogue DHCP server ' + dev.lanIp + ' offers ' + dev.dhcpPoolStart + '/' + U.maskToCidr(dev.lanMask) + ', gateway ' + dev.lanIp + ' (conflicts with Core-Router DHCP)', l4: l4t(pk) }));
          return { intercept: B, hop };
        }
        pushHop(hops, Object.assign({}, base, h));
        continue;
      }

      // end device / router (last node)
      return { ok: true, last: { from: A, linkId: lb.link.id, ingress: inName } };
    }
    return { ok: true, last: null };
  }

  /* ---------- final-host processing ---------- */
  function checkHostFirewall(dev, dir, pk, remoteIp) {
    if (!dev || !dev.firewall || !dev.firewall.enabled || pk.reply) return { ok: true };
    const pktProto = (pk.proto || 'IP').toUpperCase();
    for (const r of (dev.firewall.rules || [])) {
      if ((r.dir || 'in') !== dir) continue;
      const rp = (r.proto || 'IP').toUpperCase();
      if (rp !== 'IP' && rp !== pktProto) continue;
      const rip = (r.remoteIp || '').trim();
      if (rip && rip.toLowerCase() !== 'any' && rip !== remoteIp) continue;
      if (r.port !== '' && r.port != null && Number(r.port) !== pk.dport) continue;
      if (r.action === 'allow') return { ok: true };
      const vars = { dev: dev.name, dir, proto: pktProto, port: pk.dport ? ':' + pk.dport : '' };
      return { ok: false, key: 'dropHostFw', vars, text: D('dropHostFw', vars) };
    }
    return { ok: true };
  }

  function l4Check(dev, pk) {
    if (pk.reply) return { ok: true, text: l4t(pk) + ' — established/related, accepted' };
    const fwIn = checkHostFirewall(dev, 'in', pk, pk.srcIp);
    if (!fwIn.ok) return fwIn;
    if (pk.proto === 'ICMP') {
      if (dev.type === 'linux-server' && dev.ufw.enabled && !dev.ufw.allowIcmp) {
        const key = 'dropUfwIcmp', vars = { dev: dev.name };
        return { ok: false, key, vars, text: D(key, vars) };
      }
      return { ok: true, text: l4t(pk) + ' — accepted' };
    }
    if (pk.proto === 'TCP') {
      if (dev.type === 'pt-server') {
        const ps = M.ensurePtServices ? M.ensurePtServices(dev) : (dev.ptServices || {});
        const tcpMap = {
          80: ps.http && ps.http.enabled,
          443: ps.http && ps.http.httpsEnabled,
          21: ps.ftp && ps.ftp.enabled,
          25: ps.email && ps.email.smtpEnabled,
          110: ps.email && ps.email.pop3Enabled
        };
        if (tcpMap[pk.dport]) return { ok: true, text: l4t(pk) + ' — PT Server listening on ' + pk.dport + '/tcp' };
        const key = 'dropPtPortClosed', vars = { port: pk.dport };
        return { ok: false, key, vars, text: D(key, vars) };
      }
      if (dev.type === 'cisco-router' || dev.type === 'cisco-switch' || dev.type === 'cisco-l3switch') {
        if (pk.dport === 22) {
          const tr = ((dev.security && dev.security.vtyTransport) || 'all').toLowerCase();
          const sshOk = !!(dev.ssh && dev.ssh.rsaBits > 0 && tr !== 'none' && (tr.includes('ssh') || tr === 'all'));
          if (sshOk) return { ok: true, text: l4t(pk) + ' — Cisco SSH v' + (dev.ssh.version || 2) + ' listening on 22/tcp' };
          const key = 'dropSshDisabled', vars = { dev: dev.name };
          return { ok: false, key, vars, text: D(key, vars) };
        }
      }
      if (dev.type === 'linux-server') {
        if (dev.ufw.enabled) {
          const rule = dev.ufw.rules.find((r) => r.port === pk.dport && r.proto === 'tcp');
          if (!rule || rule.action !== 'ALLOW') {
            const key = 'dropUfwPort', vars = { port: pk.dport, state: rule ? rule.action : 'default deny' };
            return { ok: false, key, vars, text: D(key, vars) };
          }
        }
        const svc = Object.values(dev.services).find((s) => s.port === pk.dport && s.proto === 'tcp');
        if (!svc || !svc.running) {
          const key = 'dropNoListener', vars = { port: pk.dport };
          return { ok: false, key, vars, text: D(key, vars) };
        }
        return { ok: true, text: l4t(pk) + ' — firewall allows ' + pk.dport + '/tcp, ' + svc.proc + ' is listening' };
      }
      const key = 'dropNoListener', vars = { port: pk.dport };
      return { ok: false, key, vars, text: D(key, vars) };
    }
    if (pk.proto === 'UDP') {
      if (dev.type === 'pt-server') {
        const ps = M.ensurePtServices ? M.ensurePtServices(dev) : (dev.ptServices || {});
        if (pk.dport === 53) {
          if (ps.dns && ps.dns.enabled) return { ok: true, text: l4t(pk) + ' — PT DNS server listening on 53/udp' };
          return { ok: false, key: 'dropPtDnsOff', vars: {}, text: D('dropPtDnsOff') };
        }
        const udpMap = {
          69: ps.tftp && ps.tftp.enabled,
          514: ps.syslog && ps.syslog.enabled,
          123: ps.ntp && ps.ntp.enabled
        };
        if (pk.dport in udpMap) {
          if (udpMap[pk.dport]) return { ok: true, text: l4t(pk) + ' — PT Server listening on ' + pk.dport + '/udp' };
          const key = 'dropPtUdpClosed', vars = { port: pk.dport };
          return { ok: false, key, vars, text: D(key, vars) };
        }
      }
      return { ok: true, text: l4t(pk) };
    }
    return { ok: true, text: l4t(pk) };
  }

  function deliverHost(state, hops, owner, last, frame, pk, dstIp) {
    const dev = owner.device;
    const base = { dev: dev.id, from: last ? last.from : null, link: last ? last.linkId : null, dir: pk.dir, pk };
    if (dev.poweredOn === false) {
      return drop(hops, pk, dev.id, 1, 'dropPoweredOff', { dev: dev.name }, base);
    }
    const l1 = 'Link ' + owner.ifaceName + ' up/up';
    const l2 = l2t(frame) + ' · destination MAC matches ' + owner.iface.mac;
    const l3 = l3t(pk, dstIp) + ' · destination IP matches ' + owner.ifaceName;
    const c = l4Check(dev, pk);
    if (!c.ok) {
      pushHop(hops, Object.assign({}, base, { status: 'drop', layer: 4, summary: 'DROP (L4): ' + c.text, dropKey: c.key, dropVars: c.vars || {}, l1, l2, l3, l4: c.text, ip: dstIp }));
      return { fail: { dev: dev.id, layer: 4, reason: c.text, reasonKey: c.key, reasonVars: c.vars || {} } };
    }
    pushHop(hops, Object.assign({}, base, {
      summary: dev.name + ' accepts ' + pk.kind,
      storyKey: pk.reply ? 'storyDeliverRet' : 'storyDeliverFwd',
      storyVars: { dev: dev.name, proto: pk.kind },
      l1, l2, l3, l4: c.text, ip: dstIp
    }));
    return { fail: null, destId: dev.id };
  }

  /* ---------- router (core) ---------- */
  function connectedIface(dev, ip) {
    for (const n of Object.keys(dev.interfaces)) {
      const f = dev.interfaces[n];
      if (f.ip && f.mask && U.sameSubnet(f.ip, f.mask, ip)) return f;
    }
    return null;
  }
  function ifaceLineUp(dev, f) {
    if (!f.adminUp) return false;
    if (f.parent && !dev.interfaces[f.parent].adminUp) return false;
    return true;
  }

  function ipMatchesAcl(ip, net, wild) {
    if (!net || net === 'any') return true;
    if (!U.isValidIp(ip) || !U.isValidIp(net)) return false;
    if (!wild || wild === '0.0.0.0') return ip === net;
    const mask = (~U.ipToInt(wild)) >>> 0;
    return ((U.ipToInt(ip) & mask) >>> 0) === ((U.ipToInt(net) & mask) >>> 0);
  }
  function checkAcl(router, aclName, pk, dstIp) {
    if (!aclName || pk.reply || !router.acls || !router.acls[aclName]) return { allow: true };
    const rules = router.acls[aclName];
    if (!rules.length) return { allow: true };
    const pktProto = (pk.proto || 'ip').toLowerCase();
    for (const r of rules) {
      if (r.proto !== 'ip' && r.proto !== pktProto) continue;
      if (!ipMatchesAcl(pk.srcIp, r.srcNet, r.srcWild)) continue;
      if (!ipMatchesAcl(dstIp, r.dstNet, r.dstWild)) continue;
      if (r.eqPort != null && pk.dport !== r.eqPort) continue;
      if (r.action === 'permit') return { allow: true, matched: r };
      const vars = { acl: aclName, proto: pk.proto, port: pk.dport ? ' port ' + pk.dport : '', src: pk.srcIp || '0.0.0.0', dst: dstIp };
      return { allow: false, key: 'dropAclDenied', vars, reason: D('dropAclDenied', vars) };
    }
    const vars = { acl: aclName, proto: pk.proto, src: pk.srcIp || '0.0.0.0', dst: dstIp };
    return { allow: false, key: 'dropAclImplicit', vars, reason: D('dropAclImplicit', vars) };
  }

  function routeAtRouter(state, hops, router, last, frame, pk, dstIp) {
    const base = { dev: router.id, from: last ? last.from : null, link: last ? last.linkId : null, dir: pk.dir, pk, ip: null };
    let inIf = null, l1 = '', l2 = '';
    if (last) {
      const phys = router.interfaces[last.ingress];
      if (!phys.adminUp) return drop(hops, pk, router.id, 1, 'dropAdminDown', { dev: router.name, iface: last.ingress }, base);
      inIf = phys;
      if (router.type === 'cisco-l3switch') {
        const svi = Object.values(router.interfaces).find((f) => f.kind === 'svi' && f.vlan === frame.vlan);
        if (!svi) return drop(hops, pk, router.id, 3, 'dropNoSvi', { vlan: frame.vlan, dev: router.name }, Object.assign({}, base, { l1: 'Link ' + last.ingress + ' up/up' }));
        if (!ifaceLineUp(router, svi)) return drop(hops, pk, router.id, 1, 'dropAdminDown', { dev: router.name, iface: svi.name }, base);
        inIf = svi;
      } else if (frame.tagged) {
        inIf = Object.values(router.interfaces).find((f) => f.parent === last.ingress && f.vlan === frame.vlan);
        if (!inIf) return drop(hops, pk, router.id, 2, 'dropNoSubIf', { iface: last.ingress, vlan: frame.vlan }, Object.assign({}, base, { l1: 'Link ' + last.ingress + ' up/up' }));
        if (!ifaceLineUp(router, inIf)) return drop(hops, pk, router.id, 1, 'dropAdminDown', { dev: router.name, iface: inIf.name }, base);
      }
      l1 = 'Link ' + last.ingress + ' up/up';
      l2 = l2t(frame) + ' · decapsulated on ' + inIf.name;
      if (!inIf.ip) return drop(hops, pk, router.id, 3, 'dropNoIfIp', { iface: inIf.name }, Object.assign({}, base, { l1, l2 }));
      base.ip = inIf.ip;
      const aclInChk = checkAcl(router, inIf.aclIn, pk, dstIp);
      if (!aclInChk.allow) {
        if (pk.dport !== 514) emitSyslog(state, router, '%SEC-6-IPACCESSLOGP: list ' + (aclInChk.vars.acl || inIf.aclIn) + ' denied ' + pk.proto + ' ' + (pk.srcIp || '0.0.0.0') + ' -> ' + dstIp);
        return drop(hops, pk, router.id, 4, aclInChk.key, aclInChk.vars, Object.assign({}, base, { l1, l2, l3: l3t(pk, dstIp) }));
      }
    }
    if (router.type === 'cisco-l3switch' && !router.ipRouting) {
      return drop(hops, pk, router.id, 3, 'dropL3NoRouting', { dev: router.name }, Object.assign({}, base, { l1, l2 }));
    }
    // own address?
    const ownIf = Object.values(router.interfaces).find((f) => f.ip === dstIp);
    if (ownIf) {
      if (!ifaceLineUp(router, ownIf)) return drop(hops, pk, router.id, 1, 'dropAdminDown', { dev: router.name, iface: ownIf.name }, base);
      return { arrived: true, owner: { device: router, iface: ownIf, ifaceName: ownIf.name }, last, frame };
    }
    let egress = connectedIface(router, dstIp), viaNextHop = null;
    if (!egress && router.staticRoutes && router.staticRoutes.length) {
      let best = null;
      router.staticRoutes.forEach((sr) => {
        if (U.sameSubnet(sr.network, sr.mask, dstIp) && (!best || U.maskToCidr(sr.mask) >= U.maskToCidr(best.mask))) best = sr;
      });
      if (best) { egress = connectedIface(router, best.nextHop); viaNextHop = best; }
    }
    if (!egress) return drop(hops, pk, router.id, 3, 'dropNoRoute', { dst: dstIp }, Object.assign({}, base, { l1, l2, l3: 'show ip route → no match for ' + dstIp }));
    if (!ifaceLineUp(router, egress)) return drop(hops, pk, router.id, 1, 'dropEgressDownWithdrawn', { iface: egress.name, net: egress.ip.replace(/\d+$/, '0') + '/' + U.maskToCidr(egress.mask) }, Object.assign({}, base, { l1: 'Egress ' + egress.name + ' administratively down', l2, l3: 'Route lookup matched ' + egress.name }));
    const aclOutChk = checkAcl(router, egress.aclOut, pk, dstIp);
    if (!aclOutChk.allow) {
      if (pk.dport !== 514) emitSyslog(state, router, '%SEC-6-IPACCESSLOGP: list ' + (aclOutChk.vars.acl || egress.aclOut) + ' denied ' + pk.proto + ' ' + (pk.srcIp || '0.0.0.0') + ' -> ' + dstIp);
      return drop(hops, pk, router.id, 4, aclOutChk.key, aclOutChk.vars, Object.assign({}, base, { l1, l2, l3: l3t(pk, dstIp) }));
    }
    const targetHopIp = viaNextHop ? viaNextHop.nextHop : dstIp;
    const domMatches = M.findIpMatchesInDomain ? M.findIpMatchesInDomain(state, router.id, egress.name, targetHopIp) : [];
    if (domMatches.length > 1) {
      return drop(hops, pk, router.id, 3, 'dropDupIp', { ip: targetHopIp, devs: domMatches.map((m) => m.device.name).join(', ') }, Object.assign({}, base, { l1, l2 }));
    }
    const owner2 = domMatches.length === 1 ? domMatches[0] : M.findDeviceByIp(state, targetHopIp);
    if (!owner2) return drop(hops, pk, router.id, 3, 'dropRouterArpFail', { ip: targetHopIp, iface: egress.name }, Object.assign({}, base, { l1, l2, l3: 'Route lookup matched ' + egress.name + ', ARP failed' }));
    const path = physPath(state, router.id, owner2.device.id);
    if (!path) return drop(hops, pk, router.id, 1, 'dropNoPhysPath', { dev: owner2.device.name }, Object.assign({}, base, { l1, l2 }));
    pk.ttl -= 1;
    if (pk.ttl <= 0) return drop(hops, pk, router.id, 3, 'dropTtlExpired', {}, Object.assign({}, base, { l1, l2, l3: 'TTL = 0' }));
    let taggedOut = !!egress.vlan;
    if (router.type === 'cisco-l3switch' && path.length >= 2) {
      const lbOut = M.linkBetween(state, router.id, path[1]);
      const swOut = lbOut && router.interfaces[lbOut.aIface];
      if (swOut) {
        if (!swOut.adminUp) return drop(hops, pk, router.id, 1, 'dropEgressAdminDown', { dev: router.name, iface: swOut.name }, Object.assign({}, base, { l1, l2 }));
        if (swOut.vlanMode === 'trunk') {
          if (egress.vlan && !swOut.trunkAllowed.includes(egress.vlan)) return drop(hops, pk, router.id, 2, 'dropL3TrunkNotAllowed', { vlan: egress.vlan, iface: swOut.name }, Object.assign({}, base, { l1, l2 }));
          taggedOut = !!egress.vlan && egress.vlan !== swOut.nativeVlan;
        } else {
          if (egress.vlan && swOut.accessVlan !== egress.vlan) return drop(hops, pk, router.id, 2, 'dropL3AccessMismatch', { iface: swOut.name, avlan: swOut.accessVlan, vlan: egress.vlan }, Object.assign({}, base, { l1, l2 }));
          taggedOut = false;
        }
      }
    }
    const nf = { srcMac: egress.mac, dstMac: owner2.iface.mac, vlan: egress.vlan || null, tagged: taggedOut };
    pushHop(hops, Object.assign({}, base, {
      summary: router.name + ' routes ' + (last ? 'via ' + inIf.name + ' → ' : 'out ') + egress.name + (viaNextHop ? ' (next-hop ' + viaNextHop.nextHop + ')' : ''),
      storyKey: !last ? 'storyRouterSource' : (viaNextHop ? 'storyRouteStatic' : 'storyRoute'),
      storyVars: !last ? { dev: router.name, proto: pk.kind, dst: dstIp, outIf: egress.name } : (viaNextHop ? { dev: router.name, outIf: egress.name, nh: viaNextHop.nextHop, dst: dstIp } : { dev: router.name, outIf: egress.name, dst: dstIp }),
      l1: (l1 ? l1 + ' · ' : '') + 'egress ' + egress.name + ' up/up',
      l2: (l2 ? l2 + ' → re-encapsulated: ' : 'encapsulated: ') + l2t(nf),
      l3: 'Route lookup: ' + (viaNextHop ? 'static ' + viaNextHop.network + '/' + U.maskToCidr(viaNextHop.mask) + ' via ' + viaNextHop.nextHop : U.getNetworkAddress(egress.ip, egress.mask) + '/' + U.maskToCidr(egress.mask) + ' directly connected via ' + egress.name) + ' · TTL ' + (pk.ttl + 1) + ' → ' + pk.ttl
    }));
    const w = walk(state, hops, path, nf, pk);
    if (w.fail) return w;
    if (viaNextHop && (owner2.device.type === 'cisco-router' || (owner2.device.type === 'cisco-l3switch' && owner2.device.ipRouting))) {
      return routeAtRouter(state, hops, owner2.device, w.last, nf, pk, dstIp);
    }
    return { arrived: true, owner: owner2, last: w.last, frame: nf };
  }

  /* ---------- unicast delivery ---------- */
  function deliver(state, hops, srcId, dstIp, pk) {
    pk.dir = pk.dir || 'fwd';
    const src = state.devices[srcId];
    let frame, last, owner, w;
    if (src && src.poweredOn === false) {
      return drop(hops, pk, srcId, 1, 'dropPoweredOff', { dev: src.name }, { dev: srcId, dir: pk.dir, pk });
    }

    if (src.type === 'cisco-router' || (src.type === 'cisco-l3switch' && src.ipRouting)) {
      const eg = connectedIface(src, dstIp);
      pk.srcIp = pk.srcIp || (eg ? eg.ip : '0.0.0.0');
      pk.ttl = 255;
      const own = Object.values(src.interfaces).find((f) => f.ip === dstIp);
      if (own) { pushHop(hops, { dev: srcId, dir: pk.dir, summary: src.name + ' pings its own interface', l3: 'Local delivery', l4: l4t(pk) }); return { fail: null, destId: srcId }; }
      const r = routeAtRouter(state, hops, src, null, {}, pk, dstIp);
      if (r.fail) return r;
      return deliverHost(state, hops, r.owner, r.last, r.frame, pk, dstIp);
    }
    if (src.type === 'cisco-switch' || src.type === 'cisco-l3switch' || src.type === 'wireless-router') {
      return drop(hops, pk, srcId, 3, 'dropNoRoutedSrc', { dev: src.name }, { dev: srcId });
    }
    const ifc = M.primaryIface(src);
    pk.ttl = (src.type === 'linux-server' || src.type === 'pt-server') ? 64 : 128;
    pk.srcIp = ifc.ip || '0.0.0.0';
    const org = { dev: srcId, dir: pk.dir, pk };
    if (!ifc.adminUp) return drop(hops, pk, srcId, 1, 'dropNicDisabled', { iface: ifc.name }, org);
    if (!U.isValidIp(ifc.ip) || ifc.ip === '0.0.0.0') return drop(hops, pk, srcId, 3, 'dropNoValidIp', { iface: ifc.name }, Object.assign({}, org, { l1: 'Link up' }));
    const fwOut = checkHostFirewall(src, 'out', pk, dstIp);
    if (!fwOut.ok) return drop(hops, pk, srcId, 4, fwOut.key, fwOut.vars, Object.assign({}, org, { l1: 'Link up', l2: 'Host egress filter', l3: l3t(pk, dstIp) }));
    if (ifc.ip === dstIp) {
      const selfDups = M.findDuplicateIps ? M.findDuplicateIps(state, srcId, ifc.name, ifc.ip) : [];
      if (selfDups.length) return drop(hops, pk, srcId, 3, 'dropDupIp', { ip: dstIp, devs: [src.name].concat(selfDups.map((d) => d.device.name)).join(', ') }, Object.assign({}, org, { l1: 'Link up' }));
      pushHop(hops, Object.assign({}, org, { summary: src.name + ' → loopback to own address', storyKey: 'storyHostLoopback', storyVars: { dev: src.name, proto: pk.kind }, l3: 'Local delivery', l4: l4t(pk), l1: 'Link up' })); return { fail: null, destId: srcId };
    }
    let nextHop, l3msg, onLink = false;
    if (U.sameSubnet(ifc.ip, ifc.mask, dstIp)) { onLink = true; nextHop = dstIp; l3msg = dstIp + ' is on-link (' + U.getNetworkAddress(ifc.ip, ifc.mask) + '/' + U.maskToCidr(ifc.mask) + ') → ARP for destination'; }
    else {
      if (!U.isValidIp(ifc.gateway)) return drop(hops, pk, srcId, 3, 'dropNoGateway', { dst: dstIp }, Object.assign({}, org, { l1: 'Link up' }));
      if (!U.sameSubnet(ifc.ip, ifc.mask, ifc.gateway)) return drop(hops, pk, srcId, 3, 'dropGwOutOfSubnet', { gw: ifc.gateway, net: U.getNetworkAddress(ifc.ip, ifc.mask) + '/' + U.maskToCidr(ifc.mask) }, Object.assign({}, org, { l1: 'Link up' }));
      nextHop = ifc.gateway; l3msg = dstIp + ' is OFF-subnet → send to default gateway ' + ifc.gateway + ' (ARP for gateway)';
    }
    const domMatches = M.findIpMatchesInDomain ? M.findIpMatchesInDomain(state, srcId, ifc.name, nextHop) : [];
    if (domMatches.length > 1) {
      return drop(hops, pk, srcId, 3, 'dropDupIp', { ip: nextHop, devs: domMatches.map((m) => m.device.name).join(', ') }, Object.assign({}, org, { l1: 'Link up' }));
    }
    owner = domMatches.length === 1 ? domMatches[0] : M.findDeviceByIp(state, nextHop);
    if (!owner || owner.device.id === srcId) {
      return drop(hops, pk, srcId, 3, 'dropArpTimeout', { kind: D(nextHop === dstIp ? 'arpKindHost' : 'arpKindGw'), ip: nextHop }, Object.assign({}, org, { l1: 'Link up', l2: 'ARP broadcast ' + ifc.mac + ' → ' + BCAST + ' (who-has ' + nextHop + ') — no reply', l3: l3msg }));
    }
    const path = physPath(state, srcId, owner.device.id);
    if (!path) return drop(hops, pk, srcId, 1, 'dropNoPhysPath', { dev: owner.device.name }, org);
    frame = { srcMac: ifc.mac, dstMac: owner.iface.mac, vlan: null, tagged: false };
    pushHop(hops, Object.assign({}, org, {
      summary: src.name + ' builds ' + pk.kind + ' for ' + dstIp, ip: ifc.ip,
      storyKey: onLink ? 'storyHostLocal' : 'storyHostGateway',
      storyVars: onLink ? { dev: src.name, dst: dstIp, proto: pk.kind } : { dev: src.name, dst: dstIp, gw: nextHop, proto: pk.kind },
      l1: 'Link ' + ifc.name + ' up/up', l2: l2t(frame), l3: l3t(pk, dstIp) + ' · ' + l3msg, l4: l4t(pk)
    }));
    w = walk(state, hops, path, frame, pk);
    if (w.fail) return w;
    last = w.last;

    const dstOwner = M.findDeviceByIp(state, dstIp);
    const ownsDst = dstOwner && dstOwner.device.id === owner.device.id;
    const od = owner.device;
    if (ownsDst) return deliverHost(state, hops, owner, last, frame, pk, dstIp);
    if (od.type === 'cisco-router' || od.type === 'cisco-l3switch') {
      const r = routeAtRouter(state, hops, od, last, frame, pk, dstIp);
      if (r.fail) return r;
      return deliverHost(state, hops, r.owner, r.last, r.frame, pk, dstIp);
    }
    return drop(hops, pk, od.id, 3, 'dropNotRouterGw', { dev: od.name, dst: dstIp }, { dev: od.id, from: last.from, link: last.linkId, dir: pk.dir, l1: 'Link up', l2: l2t(frame), l3: 'Routing table lookup: no route to ' + dstIp });
  }

  /* ---------- DHCP ---------- */
  function simulateDhcp(state, o) {
    const hops = [];
    const src = state.devices[o.srcId];
    const pk = { proto: 'UDP', kind: 'DHCPDISCOVER', sport: 68, dport: 67, srcIp: '0.0.0.0', ttl: 64, dir: 'fwd' };
    const ifc = M.primaryIface(src);
    const res = { protocol: 'DHCP', srcId: o.srcId, dstIp: '255.255.255.255', dstPort: 67, hops, success: false, dhcpOffer: null };
    function finish(fail, extra) {
      res.success = !fail;
      if (fail) { res.failedDeviceId = fail.dev; res.failedLayer = fail.layer; res.dropReason = fail.reason; res.dropKey = fail.reasonKey || null; res.dropVars = fail.reasonVars || null; }
      else { res.failedDeviceId = null; res.failedLayer = null; res.dropReason = null; res.dropKey = null; res.dropVars = null; }
      res.dropHopIndex = hops.findIndex((h) => h.status === 'drop');
      res.rttMs = hops.length * 2;
      Object.assign(res, extra || {});
      return res;
    }
    if (!src.interfaces || !ifc || src.type !== 'windows') return finish(drop(hops, pk, o.srcId, 3, 'dropNotDhcpClient', { dev: src.name }, { dev: o.srcId }).fail);
    const org = { dev: o.srcId, dir: 'fwd', pk };
    if (src.poweredOn === false) return finish(drop(hops, pk, o.srcId, 1, 'dropPoweredOff', { dev: src.name }, org).fail);
    if (!ifc.adminUp) return finish(drop(hops, pk, o.srcId, 1, 'dropNicDisabled', { iface: ifc.name }, org).fail);
    const frame = { srcMac: ifc.mac, dstMac: BCAST, vlan: null, tagged: false };
    let dhcpSrvId = 'core-router', path = state.devices['core-router'] ? physPath(state, o.srcId, 'core-router') : null;
    if (!path) {
      const alt = Object.values(state.devices).find((d) => d.type === 'cisco-router' && d.dhcpPools && Object.keys(d.dhcpPools).length && physPath(state, o.srcId, d.id));
      if (alt) { dhcpSrvId = alt.id; path = physPath(state, o.srcId, alt.id); }
    }
    if (!path) {
      const ptAlt = Object.values(state.devices).find((d) => d.type === 'pt-server' && d.ptServices && d.ptServices.dhcp && d.ptServices.dhcp.enabled && physPath(state, o.srcId, d.id));
      if (ptAlt) { dhcpSrvId = ptAlt.id; path = physPath(state, o.srcId, ptAlt.id); }
    }
    if (!path) return finish(drop(hops, pk, o.srcId, 1, 'dropNoDhcpPath', {}, org).fail);
    pushHop(hops, Object.assign({}, org, { summary: src.name + ' broadcasts DHCPDISCOVER', storyKey: 'storyDhcpDiscover', storyVars: { dev: src.name }, l1: 'Link ' + ifc.name + ' up/up', l2: l2t(frame), l3: '0.0.0.0 → 255.255.255.255 · limited broadcast', l4: 'UDP 68 → 67 [DHCPDISCOVER]' }));
    const w = walk(state, hops, path, frame, pk, { dhcpIntercept: true });
    if (w.fail) return finish(w.fail);
    if (w.intercept) {
      const wr = state.devices[w.intercept];
      const offer = { ip: wr.dhcpPoolStart, mask: wr.lanMask, gateway: wr.lanIp, dns: wr.lanIp, server: wr.lanIp, rogue: true };
      const rp = { proto: 'UDP', kind: 'DHCPOFFER', sport: 67, dport: 68, srcIp: wr.lanIp, ttl: 64, dir: 'ret', reply: true };
      const back = path.slice(0, path.indexOf(wr.id) + 1).reverse();
      const rf = { srcMac: wr.interfaces.LAN1.mac, dstMac: ifc.mac, vlan: null, tagged: false };
      walk(state, hops, back, rf, rp);
      const lastBack = M.linkBetween(state, back[back.length - 2], o.srcId);
      pushHop(hops, { dev: o.srcId, from: back[back.length - 2], link: lastBack ? lastBack.link.id : null, dir: 'ret', summary: src.name + ' accepts the first DHCPOFFER (from rogue ' + wr.name + ')', storyKey: 'storyDhcpAccept', storyVars: { dev: src.name, ip: offer.ip }, l1: 'Link up', l2: l2t(rf), l3: wr.lanIp + ' → ' + offer.ip + ' · lease ' + offer.ip + ' gw ' + offer.gateway, l4: 'UDP 67 → 68 [DHCPOFFER]' });
      if (o.mutateDhcp && ifc.dhcp) applyLease(ifc, offer);
      const rVars = { dev: wr.name, ip: offer.ip, gw: offer.gateway };
      return finish({ dev: wr.id, layer: 3, reason: D('dropRogueDhcp', rVars), reasonKey: 'dropRogueDhcp', reasonVars: rVars }, { dhcpOffer: offer });
    }
    const core = state.devices[dhcpSrvId];
    const base = { dev: dhcpSrvId, from: w.last.from, link: w.last.linkId, dir: 'fwd', pk };
    const phys = core.interfaces[w.last.ingress];
    if (!phys.adminUp) return finish(drop(hops, pk, dhcpSrvId, 1, 'dropAdminDown', { dev: core.name, iface: w.last.ingress }, base).fail);
    function matchPtPool(srv, refIp) {
      const ps = M.ensurePtServices ? M.ensurePtServices(srv) : srv.ptServices;
      if (!ps || !ps.dhcp || !ps.dhcp.enabled) return null;
      const plist = ps.dhcp.pools || [];
      return plist.find((p) => p.startIp && p.mask && refIp && (U.sameSubnet(p.startIp, p.mask, refIp) || (p.gateway && U.sameSubnet(p.gateway, p.mask, refIp)))) || null;
    }
    if (core.type === 'pt-server') {
      const mp = matchPtPool(core, phys.ip);
      if (!mp) return finish(drop(hops, pk, dhcpSrvId, 3, 'dropDhcpNoPool', { iface: phys.name }, Object.assign({}, base, { l1: 'Link up' })).fail);
      const offer = { ip: mp.startIp, mask: mp.mask, gateway: mp.gateway || phys.ip, dns: mp.dns || phys.ip, server: phys.ip };
      const lbl = 'pool ' + mp.name + ' (' + mp.startIp + '/' + U.maskToCidr(mp.mask) + ')';
      pushHop(hops, Object.assign({}, base, { ip: phys.ip, summary: core.name + ' DHCP ' + lbl + ' offers ' + offer.ip, storyKey: 'storyDhcpOffer', storyVars: { dev: core.name, ip: offer.ip, gw: offer.gateway }, l1: 'Link ' + w.last.ingress + ' up/up', l2: l2t(frame), l3: lbl, l4: 'UDP 68 → 67 [DHCPDISCOVER]' }));
      const rp = { proto: 'UDP', kind: 'DHCPOFFER', sport: 67, dport: 68, srcIp: phys.ip, ttl: 64, dir: 'ret', reply: true };
      const rf = { srcMac: phys.mac, dstMac: ifc.mac, vlan: frame.vlan || null, tagged: false };
      const w2 = walk(state, hops, path.slice().reverse(), rf, rp);
      if (w2.fail) return finish(w2.fail);
      pushHop(hops, { dev: o.srcId, from: w2.last.from, link: w2.last.linkId, dir: 'ret', summary: src.name + ' receives DHCPOFFER ' + offer.ip, storyKey: 'storyDhcpAccept', storyVars: { dev: src.name, ip: offer.ip }, ip: offer.ip, l1: 'Link up', l2: l2t(rf), l3: phys.ip + ' → ' + offer.ip + ' · gw ' + offer.gateway, l4: 'UDP 67 → 68 [DHCPOFFER]' });
      if (o.mutateDhcp && ifc.dhcp) applyLease(ifc, offer);
      return finish(null, { dhcpOffer: offer });
    }
    const sub = frame.tagged ? Object.values(core.interfaces).find((f) => f.parent === w.last.ingress && f.vlan === frame.vlan) : phys;
    if (!sub) return finish(drop(hops, pk, dhcpSrvId, 2, 'dropDhcpNoSubIf', { vlan: frame.vlan }, base).fail);
    const pools = core.dhcpPools ? Object.values(core.dhcpPools) : [];
    const pool = pools.find((p) => sub.ip && p.network && p.mask && U.sameSubnet(p.network, p.mask, sub.ip)) || (frame.vlan && core.dhcpPools ? core.dhcpPools[frame.vlan] : null);
    let offer = null, offerLabel = '';
    if (pool && pool.network && pool.mask) {
      let candInt = U.ipToInt(pool.offer || U.intToIp((U.ipToInt(pool.network) + 50) >>> 0));
      const excl = core.dhcpExcluded || [];
      for (let guard = 0; guard < 100; guard++) {
        const hit = excl.some((ex) => {
          const a = U.ipToInt(ex.start) >>> 0, b = U.ipToInt(ex.end || ex.start) >>> 0;
          return (candInt >>> 0) >= Math.min(a, b) && (candInt >>> 0) <= Math.max(a, b);
        });
        if (!hit) break;
        candInt = (candInt + 1) >>> 0;
      }
      offer = { ip: U.intToIp(candInt >>> 0), mask: pool.mask, gateway: pool.gateway || sub.ip, dns: pool.dns || '', server: sub.ip };
      offerLabel = 'pool ' + pool.name + ' (' + pool.network + '/' + U.maskToCidr(pool.mask) + ')';
    } else if (sub.helperAddress) {
      const hOwner = M.findDeviceByIp(state, sub.helperAddress);
      if (hOwner && hOwner.device.type === 'pt-server') {
        const dcfg = matchPtPool(hOwner.device, sub.ip);
        if (dcfg) {
          offer = { ip: dcfg.startIp, mask: dcfg.mask, gateway: dcfg.gateway || sub.ip, dns: dcfg.dns || sub.helperAddress, server: sub.helperAddress };
          offerLabel = 'relayed via ip helper-address ' + sub.helperAddress + ' (' + hOwner.device.name + ' / ' + dcfg.name + ')';
        }
      }
    }
    if (!offer) return finish(drop(hops, pk, dhcpSrvId, 3, 'dropDhcpNoPool', { iface: sub.name }, Object.assign({}, base, { l1: 'Link up' })).fail);
    pushHop(hops, Object.assign({}, base, { ip: sub.ip, summary: core.name + ' DHCP ' + offerLabel + ' offers ' + offer.ip, storyKey: 'storyDhcpOffer', storyVars: { dev: core.name, ip: offer.ip, gw: offer.gateway }, l1: 'Link ' + w.last.ingress + ' up/up', l2: l2t(frame) + ' · ' + sub.name, l3: 'giaddr ' + sub.ip + ' → ' + offerLabel, l4: 'UDP 68 → 67 [DHCPDISCOVER]' }));
    const rp = { proto: 'UDP', kind: 'DHCPOFFER', sport: 67, dport: 68, srcIp: sub.ip, ttl: 255, dir: 'ret', reply: true };
    const rf = { srcMac: sub.mac, dstMac: ifc.mac, vlan: sub.vlan || frame.vlan || null, tagged: !!sub.vlan };
    const rpath = path.slice().reverse();
    const w2 = walk(state, hops, rpath, rf, rp);
    if (w2.fail) return finish(w2.fail);
    pushHop(hops, { dev: o.srcId, from: w2.last.from, link: w2.last.linkId, dir: 'ret', summary: src.name + ' receives DHCPOFFER ' + offer.ip, storyKey: 'storyDhcpAccept', storyVars: { dev: src.name, ip: offer.ip }, ip: offer.ip, l1: 'Link up', l2: l2t(rf), l3: sub.ip + ' → ' + offer.ip + ' · gw ' + offer.gateway, l4: 'UDP 67 → 68 [DHCPOFFER]' });
    if (o.mutateDhcp && ifc.dhcp) applyLease(ifc, offer);
    return finish(null, { dhcpOffer: offer });
  }
  function applyLease(ifc, offer) {
    ifc.ip = offer.ip; ifc.mask = offer.mask; ifc.gateway = offer.gateway; ifc.dns = offer.dns; ifc.dhcpServer = offer.server;
  }

  /* ---------- public API ---------- */
  const PORT_MAP = { HTTP: 80, HTTPS: 443, SQL: 1521, DNS: 53, SSH: 22, FTP: 21, SMTP: 25, POP3: 110, TFTP: 69, SYSLOG: 514, NTP: 123 };
  const UDP_PROTOS = new Set(['DNS', 'TFTP', 'SYSLOG', 'NTP']);

  function simulateTraffic(state, o) {
    const proto = o.protocol;
    if (proto === 'DHCP') return simulateDhcp(state, o);
    const hops = [];
    const dstPort = PORT_MAP[proto] || o.dstPort || null;
    const isUdp = UDP_PROTOS.has(proto);
    const pk = proto === 'ICMP'
      ? { proto: 'ICMP', kind: 'Echo Request' }
      : isUdp
        ? { proto: 'UDP', kind: proto + ' Query', sport: 53000, dport: dstPort }
        : { proto: 'TCP', kind: (proto === 'HTTP' || proto === 'HTTPS') ? 'SYN' : proto + ' SYN', sport: 49152, dport: dstPort };
    const res = { protocol: proto, srcId: o.srcId, dstIp: o.dstIp, dstPort, hops };
    let f = deliver(state, hops, o.srcId, o.dstIp, pk);
    let fail = f.fail;
    if (!fail && !o.oneWay && proto !== 'SYSLOG') {
      const rp = proto === 'ICMP'
        ? { proto: 'ICMP', kind: 'Echo Reply', reply: true, dir: 'ret' }
        : isUdp
          ? { proto: 'UDP', kind: proto + ' Response', sport: dstPort, dport: 53000, reply: true, dir: 'ret' }
          : { proto: 'TCP', kind: 'SYN-ACK', sport: dstPort, dport: 49152, reply: true, dir: 'ret' };
      const r = deliver(state, hops, f.destId, pk.srcIp, rp);
      if (r.fail) { fail = Object.assign({}, r.fail, { reason: D('dropReturnPrefix') + r.fail.reason, returnPath: true }); }
    }
    res.success = !fail;
    res.failedDeviceId = fail ? fail.dev : null;
    res.failedLayer = fail ? fail.layer : null;
    res.dropReason = fail ? fail.reason : null;
    res.dropKey = fail ? fail.reasonKey : null;
    res.dropVars = fail ? fail.reasonVars : null;
    res.returnPath = !!(fail && fail.returnPath);
    res.dropHopIndex = hops.findIndex((h) => h.status === 'drop');
    res.rttMs = res.success ? Math.max(1, hops.length) : null;
    res.srcIp = pk.srcIp;
    return res;
  }

  function simulateTracert(state, srcId, dstIp) {
    const r = simulateTraffic(state, { srcId, protocol: 'ICMP', dstIp });
    const rows = [];
    r.hops.forEach((h) => {
      if (h.dir !== 'fwd' || !h.ip) return;
      const d = state.devices[h.deviceId];
      if (d.id === srcId) return;
      if (d.type === 'cisco-router' || d.type === 'wireless-router' || h.ip === dstIp) rows.push({ ip: h.ip, name: d.name, ok: h.status !== 'drop' || h.failedLayer === 4 });
    });
    return { rows, result: r };
  }

  function resolveDns(state, srcId, domain, serverIpOpt) {
    const src = state.devices[srcId];
    const ifc = src && M.primaryIface(src);
    const dnsIp = (serverIpOpt || (ifc && ifc.dns) || '').trim();
    const dom = (domain || '').trim();
    if (!dom) return { ok: false, serverIp: dnsIp, domain: dom, error: 'Missing domain name.' };
    if (!U.isValidIp(dnsIp)) return { ok: false, serverIp: dnsIp, domain: dom, error: 'No valid DNS server configured on interface.' };
    const res = simulateTraffic(state, { srcId, protocol: 'DNS', dstIp: dnsIp, dstPort: 53 });
    const owner = M.findDeviceByIp(state, dnsIp);
    const srvName = owner ? owner.device.name : 'UnKnown';
    if (!res.success) return { ok: false, serverName: srvName, serverIp: dnsIp, domain: dom, result: res, error: 'DNS request timed out: ' + res.dropReason };
    if (!owner || owner.device.type !== 'pt-server' || !owner.device.ptServices || !owner.device.ptServices.dns || !owner.device.ptServices.dns.enabled) {
      return { ok: false, serverName: srvName, serverIp: dnsIp, domain: dom, result: res, error: '*** ' + srvName + ' does not run Packet Tracer DNS service.' };
    }
    const recs = owner.device.ptServices.dns.records || [];
    let curDom = dom, finalIp = null;
    for (let hop = 0; hop < 5; hop++) {
      const rec = recs.find((r) => (r.name || '').toLowerCase() === curDom.toLowerCase());
      if (!rec) break;
      if ((rec.type || 'A').toUpperCase() === 'CNAME') { curDom = rec.target || rec.ip; continue; }
      finalIp = rec.ip; break;
    }
    if (!finalIp) return { ok: false, serverName: srvName, serverIp: dnsIp, domain: dom, result: res, error: '*** ' + srvName + " can't find " + dom + ': Non-existent domain' };
    return { ok: true, serverName: srvName, serverIp: dnsIp, domain: dom, address: finalIp, result: res };
  }

  function emitSyslog(state, srcDev, message) {
    if (!state || !srcDev || !srcDev.syslogServer || !U.isValidIp(srcDev.syslogServer)) return false;
    const owner = M.findDeviceByIp(state, srcDev.syslogServer);
    if (!owner || owner.device.type !== 'pt-server') return false;
    const ps = M.ensurePtServices ? M.ensurePtServices(owner.device) : owner.device.ptServices;
    if (!ps || !ps.syslog || !ps.syslog.enabled) return false;
    if (srcDev.type === 'cisco-router' || (srcDev.type === 'cisco-l3switch' && srcDev.ipRouting)) {
      const tr = simulateTraffic(state, { srcId: srcDev.id, protocol: 'SYSLOG', dstIp: srcDev.syslogServer, dstPort: 514, oneWay: true });
      if (!tr.success) return false;
    } else if (!physPath(state, srcDev.id, owner.device.id)) {
      // Switch without direct L2 path checks via any connected gateway router
      const viaRt = state.links.some((l) => {
        const nid = l.a.dev === srcDev.id ? l.b.dev : l.b.dev === srcDev.id ? l.a.dev : null;
        return nid && state.devices[nid] && (state.devices[nid].type === 'cisco-router' || state.devices[nid].type === 'cisco-l3switch') && physPath(state, nid, owner.device.id);
      });
      if (!viaRt) return false;
    }
    const tm = new Date().toTimeString().slice(0, 8);
    ps.syslog.logs.push({ time: tm, host: srcDev.hostname || srcDev.name, msg: String(message || '') });
    if (ps.syslog.logs.length > 100) ps.syslog.logs.shift();
    return true;
  }

  NS.packetEngine = { simulateTraffic, simulateTracert, physPath, deliver, resolveDns, emitSyslog };
})(window.NetSim);
