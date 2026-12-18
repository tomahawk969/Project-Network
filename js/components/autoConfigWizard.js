/* Interactive Auto-Config & Learn Study Wizard — window.NetSim.autoConfigWizard */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  /* ---------- line-by-line explanation engine ---------- */
  function explainStep(step) {
    return T(step.explainKey, step.explainVars || {});
  }

  function stepObj(dev, cmd, explainKey, explainVars) {
    return { deviceId: dev.id, deviceName: dev.name, os: dev.os, cmd, explainKey, explainVars: explainVars || {} };
  }

  /* ---------- topology discovery helpers ---------- */
  function findConnectedSwitchPort(state, hostId) {
    for (const l of state.links) {
      const a = state.devices[l.a.dev], b = state.devices[l.b.dev];
      if (!a || !b) continue;
      if (l.a.dev === hostId && b.type === 'cisco-switch') return { sw: b, port: l.b.iface };
      if (l.b.dev === hostId && a.type === 'cisco-switch') return { sw: a, port: l.a.iface };
    }
    return null;
  }
  function findSwitchChain(state, startSwId) {
    const sws = [], routers = [], seen = new Set([startSwId]), q = [startSwId];
    while (q.length) {
      const curId = q.shift(), cur = state.devices[curId];
      if (!cur) continue;
      sws.push(cur);
      state.links.forEach((l) => {
        const peerId = l.a.dev === curId ? l.b.dev : l.b.dev === curId ? l.a.dev : null;
        const myIf = l.a.dev === curId ? l.a.iface : l.b.iface;
        const peerIf = l.a.dev === curId ? l.b.iface : l.a.iface;
        if (!peerId) return;
        const peer = state.devices[peerId];
        if (!peer) return;
        if (peer.type === 'cisco-switch' && !seen.has(peerId)) {
          seen.add(peerId);
          q.push(peerId);
        } else if (peer.type === 'cisco-router') {
          routers.push({ router: peer, routerIf: peerIf, sw: cur, swIf: myIf });
        }
      });
    }
    return { sws, routers };
  }

  /* ---------- 6 Recipe Builders ---------- */
  function buildRecipe(state, recipeId, p) {
    const steps = [];
    if (recipeId === 'vlan-host') {
      const host = state.devices[p.hostId];
      const vlanId = +p.vlanId;
      const vlanName = (p.vlanName || ('VLAN' + vlanId)).trim().replace(/\s+/g, '_');
      if (!host) return { ok: false, error: 'Select a host device.', steps };
      if (!(vlanId >= 1 && vlanId <= 4094)) return { ok: false, error: 'Invalid VLAN ID (1–4094).', steps };
      const conn = findConnectedSwitchPort(state, host.id);
      if (!conn) return { ok: false, error: host.name + ' is not directly connected to a Cisco switch.', steps };

      const chain = findSwitchChain(state, conn.sw.id);
      // Configure access switch + any switches in trunk chain
      chain.sws.forEach((sw, idx) => {
        steps.push(stepObj(sw, 'enable', 'expEnable'));
        steps.push(stepObj(sw, 'configure terminal', 'expConfT'));
        steps.push(stepObj(sw, 'vlan ' + vlanId, 'expVlan', { v: vlanId }));
        steps.push(stepObj(sw, 'name ' + vlanName, 'expVlanName', { name: vlanName }));
        steps.push(stepObj(sw, 'exit', 'expExit'));
        if (idx === 0) {
          steps.push(stepObj(sw, 'interface ' + conn.port, 'expIface', { iface: conn.port }));
          steps.push(stepObj(sw, 'switchport mode access', 'expModeAccess'));
          steps.push(stepObj(sw, 'switchport access vlan ' + vlanId, 'expAccessVlan', { v: vlanId }));
          steps.push(stepObj(sw, 'no shutdown', 'expNoShut'));
          steps.push(stepObj(sw, 'exit', 'expExit'));
        }
        // ensure trunk ports allow the new VLAN
        Object.values(sw.interfaces).filter((f) => f.vlanMode === 'trunk').forEach((tf) => {
          if (!tf.trunkAllowed.includes(vlanId)) {
            steps.push(stepObj(sw, 'interface ' + tf.name, 'expIface', { iface: tf.name }));
            steps.push(stepObj(sw, 'switchport trunk allowed vlan add ' + vlanId, 'expTrunkAdd', { v: vlanId }));
            steps.push(stepObj(sw, 'exit', 'expExit'));
          }
        });
        steps.push(stepObj(sw, 'end', 'expEnd'));
      });

      if (p.autoRouterAndHost) {
        const rInfo = chain.routers[0];
        const gwIp = '192.168.' + vlanId + '.1', mask = '255.255.255.0', hostIp = '192.168.' + vlanId + '.10';
        if (rInfo) {
          const rt = rInfo.router, subIf = rInfo.routerIf + '.' + vlanId;
          steps.push(stepObj(rt, 'enable', 'expEnable'));
          steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
          steps.push(stepObj(rt, 'interface ' + rInfo.routerIf, 'expIface', { iface: rInfo.routerIf }));
          steps.push(stepObj(rt, 'no shutdown', 'expNoShut'));
          steps.push(stepObj(rt, 'interface ' + subIf, 'expSubIface', { iface: subIf, v: vlanId }));
          steps.push(stepObj(rt, 'encapsulation dot1Q ' + vlanId, 'expDot1q', { v: vlanId }));
          steps.push(stepObj(rt, 'ip address ' + gwIp + ' ' + mask, 'expIpAddr', { ip: gwIp, mask }));
          steps.push(stepObj(rt, 'end', 'expEnd'));
        }
        if (host.type === 'windows') {
          const f = M.primaryIface(host);
          steps.push(stepObj(host, 'netsh interface ip set address ' + f.name + ' static ' + hostIp + ' ' + mask + ' ' + gwIp, 'expWinNetsh', { ip: hostIp, mask, gw: gwIp }));
        }
      }
      return { ok: true, steps };
    }

    if (recipeId === 'trunk-link') {
      const link = state.links.find((l) => l.id === p.linkId);
      const allowed = (p.allowedVlans || '10,20').trim();
      if (!link) return { ok: false, error: 'Select a switch link.', steps };
      [link.a, link.b].forEach((end) => {
        const d = state.devices[end.dev];
        if (!d || d.type !== 'cisco-switch') return;
        steps.push(stepObj(d, 'enable', 'expEnable'));
        steps.push(stepObj(d, 'configure terminal', 'expConfT'));
        steps.push(stepObj(d, 'interface ' + end.iface, 'expIface', { iface: end.iface }));
        steps.push(stepObj(d, 'switchport mode trunk', 'expModeTrunk'));
        steps.push(stepObj(d, 'switchport trunk allowed vlan ' + allowed, 'expTrunkAllow', { vlans: allowed }));
        steps.push(stepObj(d, 'no shutdown', 'expNoShut'));
        steps.push(stepObj(d, 'end', 'expEnd'));
      });
      return { ok: steps.length > 0, error: steps.length ? null : 'Neither endpoint is a Cisco switch.', steps };
    }

    if (recipeId === 'router-stick') {
      const rt = state.devices[p.routerId], parent = p.parentIf || 'FastEthernet0/0', vlanId = +p.vlanId;
      const ip = (p.ip || '').trim(), mask = (p.mask || '255.255.255.0').trim();
      if (!rt || rt.type !== 'cisco-router') return { ok: false, error: 'Select a Cisco router.', steps };
      if (!(vlanId >= 1 && vlanId <= 4094) || !U.isValidIp(ip) || !U.isValidMask(mask)) return { ok: false, error: 'Enter a valid VLAN ID, IPv4 address, and subnet mask.', steps };
      const subIf = parent + '.' + vlanId;
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'interface ' + parent, 'expIface', { iface: parent }));
      steps.push(stepObj(rt, 'no shutdown', 'expNoShut'));
      steps.push(stepObj(rt, 'interface ' + subIf, 'expSubIface', { iface: subIf, v: vlanId }));
      steps.push(stepObj(rt, 'encapsulation dot1Q ' + vlanId, 'expDot1q', { v: vlanId }));
      steps.push(stepObj(rt, 'ip address ' + ip + ' ' + mask, 'expIpAddr', { ip, mask }));
      steps.push(stepObj(rt, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'router-dhcp') {
      const rt = state.devices[p.routerId];
      const pool = (p.poolName || 'VLAN30').trim().replace(/\s+/g, '_');
      const net = (p.network || '').trim(), mask = (p.mask || '255.255.255.0').trim();
      const gw = (p.gateway || '').trim(), dns = (p.dns || '192.168.50.10').trim();
      if (!rt || rt.type !== 'cisco-router') return { ok: false, error: 'Select a Cisco router.', steps };
      if (!pool || !U.isValidIp(net) || !U.isValidMask(mask) || !U.isValidIp(gw) || !U.isValidIp(dns)) return { ok: false, error: 'Enter valid pool name, network, mask, gateway, and DNS.', steps };
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'ip dhcp pool ' + pool, 'expDhcpPool', { pool }));
      steps.push(stepObj(rt, 'network ' + net + ' ' + mask, 'expDhcpNet', { net, mask }));
      steps.push(stepObj(rt, 'default-router ' + gw, 'expDhcpGw', { gw }));
      steps.push(stepObj(rt, 'dns-server ' + dns, 'expDhcpDns', { dns }));
      steps.push(stepObj(rt, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'static-route') {
      const rt = state.devices[p.routerId];
      const net = (p.network || '').trim(), mask = (p.mask || '255.255.255.0').trim(), nh = (p.nextHop || '').trim();
      if (!rt || rt.type !== 'cisco-router') return { ok: false, error: 'Select a Cisco router.', steps };
      if (!U.isValidIp(net) || !U.isValidMask(mask) || !U.isValidIp(nh)) return { ok: false, error: 'Enter valid destination network, mask, and next-hop IP.', steps };
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'ip route ' + net + ' ' + mask + ' ' + nh, 'expIpRoute', { net, mask, nh }));
      steps.push(stepObj(rt, 'end', 'expEnd'));
      if (p.bidirectional) {
        const peer = M.findDeviceByIp(state, nh);
        if (peer && peer.device.type === 'cisco-router' && peer.device.id !== rt.id) {
          const backLink = Object.values(rt.interfaces).find((f) => f.ip && f.mask && U.sameSubnet(f.ip, f.mask, nh));
          const srcNet = Object.values(rt.interfaces).find((f) => f.ip && f.mask && (!backLink || f.name !== backLink.name));
          if (backLink && srcNet) {
            const retNet = U.getNetworkAddress(srcNet.ip, srcNet.mask);
            steps.push(stepObj(peer.device, 'enable', 'expEnable'));
            steps.push(stepObj(peer.device, 'configure terminal', 'expConfT'));
            steps.push(stepObj(peer.device, 'ip route ' + retNet + ' ' + srcNet.mask + ' ' + backLink.ip, 'expIpRoute', { net: retNet, mask: srcNet.mask, nh: backLink.ip }));
            steps.push(stepObj(peer.device, 'end', 'expEnd'));
          }
        }
      }
      return { ok: true, steps };
    }

    if (recipeId === 'linux-ufw') {
      const srv = state.devices[p.serverId], port = +p.port;
      if (!srv || srv.type !== 'linux-server') return { ok: false, error: 'Select a Linux server.', steps };
      if (!(port >= 1 && port <= 65535)) return { ok: false, error: 'Enter a valid TCP port (1–65535).', steps };
      steps.push(stepObj(srv, 'sudo ufw allow ' + port + '/tcp', 'expUfwAllow', { port }));
      steps.push(stepObj(srv, 'sudo ufw status', 'expUfwStatus'));
      return { ok: true, steps };
    }

    if (recipeId === 'vtp-sync') {
      const srvSw = state.devices[p.serverSwId], cliSw = state.devices[p.clientSwId];
      const domain = (p.domain || 'VTPSIT').trim().replace(/\s+/g, '');
      const pass = (p.password || 'ciscovtp').trim();
      const vlanId = +(p.vlanId || 0);
      const vlanName = (p.vlanName || 'IT').trim().replace(/\s+/g, '_');
      if (!srvSw || !M.isSwitchType(srvSw.type) || !cliSw || !M.isSwitchType(cliSw.type) || srvSw.id === cliSw.id) {
        return { ok: false, error: 'Select two distinct switches (VTP Server & VTP Client).', steps };
      }
      if (!domain) return { ok: false, error: 'Enter a VTP domain name.', steps };
      steps.push(stepObj(srvSw, 'enable', 'expEnable'));
      steps.push(stepObj(srvSw, 'configure terminal', 'expConfT'));
      steps.push(stepObj(srvSw, 'vtp mode server', 'expVtpMode', { mode: 'server' }));
      steps.push(stepObj(srvSw, 'vtp domain ' + domain, 'expVtpDomain', { domain }));
      if (pass) steps.push(stepObj(srvSw, 'vtp password ' + pass, 'expVtpPass', { pass }));
      steps.push(stepObj(srvSw, 'end', 'expEnd'));

      steps.push(stepObj(cliSw, 'enable', 'expEnable'));
      steps.push(stepObj(cliSw, 'configure terminal', 'expConfT'));
      steps.push(stepObj(cliSw, 'vtp mode client', 'expVtpMode', { mode: 'client' }));
      steps.push(stepObj(cliSw, 'vtp domain ' + domain, 'expVtpDomain', { domain }));
      if (pass) steps.push(stepObj(cliSw, 'vtp password ' + pass, 'expVtpPass', { pass }));
      steps.push(stepObj(cliSw, 'end', 'expEnd'));

      if (vlanId >= 2 && vlanId <= 4094) {
        steps.push(stepObj(srvSw, 'configure terminal', 'expConfT'));
        steps.push(stepObj(srvSw, 'vlan ' + vlanId, 'expVlan', { v: vlanId }));
        steps.push(stepObj(srvSw, 'name ' + vlanName, 'expVlanName', { name: vlanName }));
        steps.push(stepObj(srvSw, 'end', 'expEnd'));
      }
      steps.push(stepObj(cliSw, 'show vtp status', 'expShowVtp'));
      return { ok: true, steps };
    }

    if (recipeId === 'port-security') {
      const sw = state.devices[p.switchId], port = p.port;
      const maxMac = Math.max(1, +(p.maxMac || 1));
      const viol = p.violation === 'protect' ? 'protect' : 'shutdown';
      if (!sw || !M.isSwitchType(sw.type) || !sw.interfaces[port]) return { ok: false, error: 'Select a valid switch and access port.', steps };
      steps.push(stepObj(sw, 'enable', 'expEnable'));
      steps.push(stepObj(sw, 'configure terminal', 'expConfT'));
      steps.push(stepObj(sw, 'interface ' + port, 'expIface', { iface: port }));
      steps.push(stepObj(sw, 'switchport mode access', 'expModeAccess'));
      steps.push(stepObj(sw, 'switchport port-security', 'expPortSec'));
      steps.push(stepObj(sw, 'switchport port-security mac-address sticky', 'expPortSecSticky'));
      steps.push(stepObj(sw, 'switchport port-security maximum ' + maxMac, 'expPortSecMax', { max: maxMac }));
      steps.push(stepObj(sw, 'switchport port-security violation ' + viol, 'expPortSecViol', { viol }));
      steps.push(stepObj(sw, 'no shutdown', 'expNoShut'));
      steps.push(stepObj(sw, 'end', 'expEnd'));
      steps.push(stepObj(sw, 'show port-security', 'expShowPortSec'));
      return { ok: true, steps };
    }

    if (recipeId === 'router-gateway') {
      const rt = state.devices[p.routerId];
      const ifA = p.ifA || 'FastEthernet0/0', ipA = (p.ipA || '').trim(), maskA = (p.maskA || '255.255.255.0').trim();
      const ifB = p.ifB || 'FastEthernet0/1', ipB = (p.ipB || '').trim(), maskB = (p.maskB || '255.255.255.0').trim();
      if (!rt || rt.type !== 'cisco-router') return { ok: false, error: 'Select a Cisco router.', steps };
      if (!U.isValidIp(ipA) || !U.isValidMask(maskA) || !U.isValidIp(ipB) || !U.isValidMask(maskB)) return { ok: false, error: 'Enter valid gateway IPs and masks.', steps };
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'interface ' + ifA, 'expIface', { iface: ifA }));
      steps.push(stepObj(rt, 'ip address ' + ipA + ' ' + maskA, 'expIpAddr', { ip: ipA, mask: maskA }));
      steps.push(stepObj(rt, 'no shutdown', 'expNoShut'));
      steps.push(stepObj(rt, 'exit', 'expExit'));
      steps.push(stepObj(rt, 'interface ' + ifB, 'expIface', { iface: ifB }));
      steps.push(stepObj(rt, 'ip address ' + ipB + ' ' + maskB, 'expIpAddr', { ip: ipB, mask: maskB }));
      steps.push(stepObj(rt, 'no shutdown', 'expNoShut'));
      steps.push(stepObj(rt, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'l3switch-intervlan') {
      const l3 = state.devices[p.l3Id] || { id: '__sample_l3__', name: 'L3-Switch-1 (Preview)', os: 'ios', type: 'cisco-l3switch', interfaces: { 'FastEthernet0/3': {} } };
      const sampleOnly = !state.devices[p.l3Id];
      const v1 = +(p.vlanA || 10), ip1 = (p.ipA || '192.168.10.1').trim();
      const v2 = +(p.vlanB || 20), ip2 = (p.ipB || '192.168.20.1').trim();
      const mask = (p.mask || '255.255.255.0').trim();
      const trunkIf = p.trunkIf || 'FastEthernet0/3';
      if (!(v1 >= 1 && v1 <= 4094) || !(v2 >= 1 && v2 <= 4094) || !U.isValidIp(ip1) || !U.isValidIp(ip2) || !U.isValidMask(mask)) return { ok: false, error: 'Enter valid VLAN IDs and SVI IPs.', steps };
      steps.push(stepObj(l3, 'enable', 'expEnable'));
      steps.push(stepObj(l3, 'configure terminal', 'expConfT'));
      steps.push(stepObj(l3, 'ip routing', 'expIpRouting'));
      steps.push(stepObj(l3, 'vlan ' + v1, 'expVlan', { v: v1 }));
      steps.push(stepObj(l3, 'exit', 'expExit'));
      steps.push(stepObj(l3, 'vlan ' + v2, 'expVlan', { v: v2 }));
      steps.push(stepObj(l3, 'exit', 'expExit'));
      steps.push(stepObj(l3, 'interface vlan ' + v1, 'expIfaceVlan', { v: v1 }));
      steps.push(stepObj(l3, 'ip address ' + ip1 + ' ' + mask, 'expIpAddr', { ip: ip1, mask }));
      steps.push(stepObj(l3, 'exit', 'expExit'));
      steps.push(stepObj(l3, 'interface vlan ' + v2, 'expIfaceVlan', { v: v2 }));
      steps.push(stepObj(l3, 'ip address ' + ip2 + ' ' + mask, 'expIpAddr', { ip: ip2, mask }));
      steps.push(stepObj(l3, 'exit', 'expExit'));
      if (l3.interfaces[trunkIf]) {
        steps.push(stepObj(l3, 'interface ' + trunkIf, 'expIface', { iface: trunkIf }));
        steps.push(stepObj(l3, 'switchport trunk encapsulation dot1q', 'expTrunkEncap'));
        steps.push(stepObj(l3, 'switchport mode trunk', 'expModeTrunk'));
        steps.push(stepObj(l3, 'switchport trunk allowed vlan ' + v1 + ',' + v2, 'expTrunkAllow', { vlans: v1 + ',' + v2 }));
        steps.push(stepObj(l3, 'exit', 'expExit'));
      }
      steps.push(stepObj(l3, 'end', 'expEnd'));
      return { ok: true, sampleOnly, steps };
    }

    if (recipeId === 'port-range') {
      const sw = state.devices[p.switchId];
      const rangeStr = (p.rangeStr || 'FastEthernet0/1 - 4').trim();
      const vlanId = +(p.vlanId || 20);
      const desc = (p.desc || 'Access-Ports').trim();
      if (!sw || !M.isSwitchType(sw.type)) return { ok: false, error: 'Select a Cisco switch.', steps };
      if (!(vlanId >= 1 && vlanId <= 4094)) return { ok: false, error: 'Invalid VLAN ID.', steps };
      steps.push(stepObj(sw, 'enable', 'expEnable'));
      steps.push(stepObj(sw, 'configure terminal', 'expConfT'));
      steps.push(stepObj(sw, 'interface range ' + rangeStr, 'expIfaceRange', { range: rangeStr }));
      if (desc) steps.push(stepObj(sw, 'description ' + desc, 'expDesc', { desc }));
      steps.push(stepObj(sw, 'switchport mode access', 'expModeAccess'));
      steps.push(stepObj(sw, 'switchport access vlan ' + vlanId, 'expAccessVlan', { v: vlanId }));
      steps.push(stepObj(sw, 'no shutdown', 'expNoShut'));
      steps.push(stepObj(sw, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'device-hardening') {
      const dev = state.devices[p.deviceId];
      const enSec = (p.enableSecret || 'CiscoEn2026!').trim();
      const conPw = (p.conPass || 'CiscoCon2026!').trim();
      const vtyPw = (p.vtyPass || 'CiscoVty2026!').trim();
      const motd = (p.motd || '# Authorized Access Only #').trim();
      if (!dev || dev.os !== 'ios') return { ok: false, error: 'Select a Cisco IOS device.', steps };
      steps.push(stepObj(dev, 'enable', 'expEnable'));
      steps.push(stepObj(dev, 'configure terminal', 'expConfT'));
      steps.push(stepObj(dev, 'enable secret ' + enSec, 'expEnSecret'));
      steps.push(stepObj(dev, 'service password-encryption', 'expSvcPwdEnc'));
      steps.push(stepObj(dev, 'banner motd ' + motd, 'expBanner'));
      steps.push(stepObj(dev, 'line console 0', 'expLineCon'));
      steps.push(stepObj(dev, 'password ' + conPw, 'expLinePass'));
      steps.push(stepObj(dev, 'login', 'expLogin'));
      steps.push(stepObj(dev, 'exit', 'expExit'));
      steps.push(stepObj(dev, 'line vty 0 4', 'expLineVty'));
      steps.push(stepObj(dev, 'password ' + vtyPw, 'expLinePass'));
      steps.push(stepObj(dev, 'login', 'expLogin'));
      steps.push(stepObj(dev, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'dhcp-relay') {
      const rt = state.devices[p.routerId];
      const exS = (p.exclStart || '192.168.10.1').trim(), exE = (p.exclEnd || '192.168.10.10').trim();
      const hIf = (p.helperIf || '').trim(), hIp = (p.helperIp || '').trim();
      if (!rt || rt.type !== 'cisco-router') return { ok: false, error: 'Select a Cisco router.', steps };
      if (!U.isValidIp(exS) || (exE && !U.isValidIp(exE))) return { ok: false, error: 'Invalid excluded IP address.', steps };
      if (hIp && !U.isValidIp(hIp)) return { ok: false, error: 'Invalid helper IP address.', steps };
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'ip dhcp excluded-address ' + exS + (exE ? ' ' + exE : ''), 'expDhcpExcl', { start: exS, end: exE || exS }));
      if (hIf && rt.interfaces[hIf] && hIp) {
        steps.push(stepObj(rt, 'interface ' + hIf, 'expIface', { iface: hIf }));
        steps.push(stepObj(rt, 'ip helper-address ' + hIp, 'expHelperAddr', { ip: hIp }));
        steps.push(stepObj(rt, 'exit', 'expExit'));
      }
      steps.push(stepObj(rt, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'ospf-routing') {
      const rt = state.devices[p.routerId];
      const pid = +(p.pid || 1), rid = (p.rid || '1.1.1.1').trim();
      const net = (p.net || '192.168.10.0').trim(), wild = (p.wild || '0.0.0.255').trim(), area = (p.area || '0').trim();
      const passive = (p.passiveIf || '').trim();
      if (!rt || (rt.type !== 'cisco-router' && rt.type !== 'cisco-l3switch')) return { ok: false, error: 'Select a Router or L3 Switch.', steps };
      if (!(pid >= 1 && pid <= 65535) || !U.isValidIp(rid) || !U.isValidIp(net) || !U.isValidIp(wild)) return { ok: false, error: 'Enter valid OSPF parameters.', steps };
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'router ospf ' + pid, 'expOspfPid', { pid }));
      steps.push(stepObj(rt, 'router-id ' + rid, 'expOspfRid', { rid }));
      steps.push(stepObj(rt, 'network ' + net + ' ' + wild + ' area ' + area, 'expOspfNet', { net, wild, area }));
      if (passive) steps.push(stepObj(rt, 'passive-interface ' + passive, 'expOspfPassive', { iface: passive }));
      steps.push(stepObj(rt, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'extended-acl') {
      const rt = state.devices[p.routerId];
      const aclName = (p.aclName || 'BLOCK_SQL').trim().replace(/\s+/g, '_');
      const action = p.action === 'permit' ? 'permit' : 'deny';
      const proto = ['ip', 'tcp', 'udp', 'icmp'].includes(p.proto) ? p.proto : 'tcp';
      const srcNet = (p.srcNet || 'any').trim(), dstNet = (p.dstNet || 'host 192.168.50.10').trim();
      const eqPort = (p.eqPort || '').trim();
      const ifName = (p.ifName || 'FastEthernet0/1').trim(), dir = p.dir === 'in' ? 'in' : 'out';
      if (!rt || rt.type !== 'cisco-router' || !rt.interfaces[ifName]) return { ok: false, error: 'Select a Cisco router and interface.', steps };
      const ruleCmd = action + ' ' + proto + ' ' + srcNet + ' ' + dstNet + (eqPort && (proto === 'tcp' || proto === 'udp') ? ' eq ' + eqPort : '');
      steps.push(stepObj(rt, 'enable', 'expEnable'));
      steps.push(stepObj(rt, 'configure terminal', 'expConfT'));
      steps.push(stepObj(rt, 'ip access-list extended ' + aclName, 'expAclExt', { name: aclName }));
      steps.push(stepObj(rt, ruleCmd, 'expAclRule', { rule: ruleCmd }));
      if (action === 'deny') steps.push(stepObj(rt, 'permit ip any any', 'expAclPermitAny'));
      steps.push(stepObj(rt, 'exit', 'expExit'));
      steps.push(stepObj(rt, 'interface ' + ifName, 'expIface', { iface: ifName }));
      steps.push(stepObj(rt, 'ip access-group ' + aclName + ' ' + dir, 'expAclGroup', { name: aclName, iface: ifName, dir }));
      steps.push(stepObj(rt, 'end', 'expEnd'));
      return { ok: true, steps };
    }

    if (recipeId === 'ssh-setup') {
      const dev = state.devices[p.deviceId];
      const domain = (p.domain || 'corp.local').trim().replace(/\s+/g, '');
      const user = (p.user || 'netadmin').trim().replace(/\s+/g, '');
      const secret = (p.secret || 'SshPass2026!').trim();
      const modulus = +(p.modulus || 2048);
      if (!dev || dev.os !== 'ios' || !domain || !user || !secret) return { ok: false, error: 'Select a Cisco IOS device and enter SSH settings.', steps };
      steps.push(stepObj(dev, 'enable', 'expEnable'));
      steps.push(stepObj(dev, 'configure terminal', 'expConfT'));
      steps.push(stepObj(dev, 'ip domain-name ' + domain, 'expDomainName', { domain }));
      steps.push(stepObj(dev, 'username ' + user + ' privilege 15 secret ' + secret, 'expUsername', { user }));
      steps.push(stepObj(dev, 'crypto key generate rsa modulus ' + modulus, 'expCryptoRsa', { bits: modulus }));
      steps.push(stepObj(dev, 'ip ssh version 2', 'expSshVer'));
      steps.push(stepObj(dev, 'line vty 0 4', 'expLineVty'));
      steps.push(stepObj(dev, 'transport input ssh', 'expTransportSsh'));
      steps.push(stepObj(dev, 'login local', 'expLoginLocal'));
      steps.push(stepObj(dev, 'end', 'expEnd'));
      return { ok: true, steps };
    }
    return { ok: false, error: 'Unknown recipe.', steps };
  }

  /* ---------- synchronous execution helper for tests ---------- */
  function executeStepsSync(state, steps) {
    const sessions = {};
    steps.forEach((st) => {
      const d = state.devices[st.deviceId];
      if (!d) return;
      const cli = d.os === 'ios' ? NS.ciscoCli : d.os === 'windows' ? NS.windowsCli : NS.linuxCli;
      if (!sessions[d.id]) sessions[d.id] = cli.create(d.id);
      cli.execute(state, sessions[d.id], st.cmd, { strict: false });
    });
  }

  /* ---------- Interactive Modal UI ---------- */
  function create(root, api) {
    let open = false, recipeId = 'vlan-host', params = {};

    function initDefaults(st) {
      const hosts = Object.values(st.devices).filter((d) => d.type === 'windows' && findConnectedSwitchPort(st, d.id));
      const swLinks = st.links.filter((l) => {
        const a = st.devices[l.a.dev], b = st.devices[l.b.dev];
        return a && b && ((a.type === 'cisco-switch' && b.type === 'cisco-switch') || (a.type === 'cisco-switch' && b.type === 'cisco-router') || (b.type === 'cisco-switch' && a.type === 'cisco-router'));
      });
      const routers = Object.values(st.devices).filter((d) => d.type === 'cisco-router');
      const servers = Object.values(st.devices).filter((d) => d.type === 'linux-server');
      const switches = Object.values(st.devices).filter((d) => M.isSwitchType(d.type));
      const l3sws = Object.values(st.devices).filter((d) => d.type === 'cisco-l3switch');
      if (recipeId === 'vlan-host') {
        if (!params.hostId || !st.devices[params.hostId]) params.hostId = hosts[0] ? hosts[0].id : '';
        if (params.vlanId == null) params.vlanId = '30';
        if (params.vlanName == null) params.vlanName = 'Sales';
        if (params.autoRouterAndHost == null) params.autoRouterAndHost = true;
      } else if (recipeId === 'trunk-link') {
        if (!params.linkId || !swLinks.some((l) => l.id === params.linkId)) params.linkId = swLinks[0] ? swLinks[0].id : '';
        if (params.allowedVlans == null) params.allowedVlans = '10,20,30';
      } else if (recipeId === 'router-stick') {
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = routers[0] ? routers[0].id : '';
        if (!params.parentIf) params.parentIf = 'FastEthernet0/0';
        if (params.vlanId == null) params.vlanId = '30';
        if (params.ip == null) params.ip = '192.168.30.1';
        if (params.mask == null) params.mask = '255.255.255.0';
      } else if (recipeId === 'router-dhcp') {
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = routers[0] ? routers[0].id : '';
        if (params.poolName == null) params.poolName = 'VLAN30';
        if (params.network == null) params.network = '192.168.30.0';
        if (params.mask == null) params.mask = '255.255.255.0';
        if (params.gateway == null) params.gateway = '192.168.30.1';
        if (params.dns == null) params.dns = '192.168.50.10';
      } else if (recipeId === 'static-route') {
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = routers[0] ? routers[0].id : '';
        if (params.network == null) params.network = '10.0.3.0';
        if (params.mask == null) params.mask = '255.255.255.0';
        if (params.nextHop == null) params.nextHop = '10.0.2.2';
        if (params.bidirectional == null) params.bidirectional = true;
      } else if (recipeId === 'linux-ufw') {
        if (!params.serverId || !st.devices[params.serverId]) params.serverId = servers[0] ? servers[0].id : '';
        if (params.port == null) params.port = '8080';
      } else if (recipeId === 'vtp-sync') {
        if (!params.serverSwId || !st.devices[params.serverSwId]) params.serverSwId = switches[0] ? switches[0].id : '';
        if (!params.clientSwId || !st.devices[params.clientSwId]) params.clientSwId = switches[1] ? switches[1].id : '';
        if (params.domain == null) params.domain = 'VTPSIT';
        if (params.password == null) params.password = 'ciscovtp';
        if (params.vlanId == null) params.vlanId = '30';
        if (params.vlanName == null) params.vlanName = 'IT';
      } else if (recipeId === 'port-security') {
        if (!params.switchId || !st.devices[params.switchId]) params.switchId = switches[0] ? switches[0].id : '';
        const sw = st.devices[params.switchId];
        if (sw && (!params.port || !sw.interfaces[params.port])) {
          const acc = Object.keys(sw.interfaces).find((n) => sw.interfaces[n].kind === 'switchport' && sw.interfaces[n].vlanMode === 'access');
          params.port = acc || Object.keys(sw.interfaces)[0] || '';
        }
        if (params.maxMac == null) params.maxMac = '1';
        if (!params.violation) params.violation = 'shutdown';
      } else if (recipeId === 'router-gateway') {
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = routers[0] ? routers[0].id : '';
        if (!params.ifA) params.ifA = 'FastEthernet0/0';
        if (params.ipA == null) params.ipA = '192.168.10.1';
        if (params.maskA == null) params.maskA = '255.255.255.0';
        if (!params.ifB) params.ifB = 'FastEthernet0/1';
        if (params.ipB == null) params.ipB = '192.168.20.1';
        if (params.maskB == null) params.maskB = '255.255.255.0';
      } else if (recipeId === 'l3switch-intervlan') {
        if (!params.l3Id || !st.devices[params.l3Id]) params.l3Id = l3sws[0] ? l3sws[0].id : '';
        if (params.vlanA == null) params.vlanA = '10';
        if (params.ipA == null) params.ipA = '192.168.10.1';
        if (params.vlanB == null) params.vlanB = '20';
        if (params.ipB == null) params.ipB = '192.168.20.1';
        if (params.mask == null) params.mask = '255.255.255.0';
        if (!params.trunkIf) params.trunkIf = 'FastEthernet0/3';
      } else if (recipeId === 'port-range') {
        if (!params.switchId || !st.devices[params.switchId]) params.switchId = switches[0] ? switches[0].id : '';
        if (params.rangeStr == null) params.rangeStr = 'FastEthernet0/1 - 4';
        if (params.vlanId == null) params.vlanId = '20';
        if (params.desc == null) params.desc = 'Staff-Workstations';
      } else if (recipeId === 'device-hardening') {
        const iosDevs = Object.values(st.devices).filter((d) => d.os === 'ios');
        if (!params.deviceId || !st.devices[params.deviceId]) params.deviceId = (routers[0] || iosDevs[0]) ? (routers[0] || iosDevs[0]).id : '';
        if (params.enableSecret == null) params.enableSecret = 'CiscoEn2026!';
        if (params.conPass == null) params.conPass = 'CiscoCon2026!';
        if (params.vtyPass == null) params.vtyPass = 'CiscoVty2026!';
        if (params.motd == null) params.motd = '# Authorized Access Only #';
      } else if (recipeId === 'dhcp-relay') {
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = routers[0] ? routers[0].id : '';
        const rt = st.devices[params.routerId];
        if (!params.helperIf) params.helperIf = rt ? (Object.keys(rt.interfaces).find((n) => n.includes('.')) || Object.keys(rt.interfaces)[0]) : 'FastEthernet0/0.10';
        if (params.exclStart == null) params.exclStart = '192.168.10.1';
        if (params.exclEnd == null) params.exclEnd = '192.168.10.10';
        if (params.helperIp == null) params.helperIp = '192.168.50.21';
      } else if (recipeId === 'ospf-routing') {
        const ospfDevs = Object.values(st.devices).filter((d) => d.type === 'cisco-router' || d.type === 'cisco-l3switch');
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = ospfDevs[0] ? ospfDevs[0].id : '';
        if (params.pid == null) params.pid = '1';
        if (params.rid == null) params.rid = '1.1.1.1';
        if (params.net == null) params.net = '192.168.10.0';
        if (params.wild == null) params.wild = '0.0.0.255';
        if (params.area == null) params.area = '0';
        if (params.passiveIf == null) params.passiveIf = 'FastEthernet0/1';
      } else if (recipeId === 'extended-acl') {
        if (!params.routerId || !st.devices[params.routerId]) params.routerId = routers[0] ? routers[0].id : '';
        const rt = st.devices[params.routerId];
        if (!params.ifName || !(rt && rt.interfaces[params.ifName])) params.ifName = rt ? (rt.interfaces['FastEthernet0/1'] ? 'FastEthernet0/1' : Object.keys(rt.interfaces)[0]) : 'FastEthernet0/1';
        if (params.aclName == null) params.aclName = 'BLOCK_ORACLE';
        if (!params.action) params.action = 'deny';
        if (!params.proto) params.proto = 'tcp';
        if (params.srcNet == null) params.srcNet = 'any';
        if (params.dstNet == null) params.dstNet = 'host 192.168.50.10';
        if (params.eqPort == null) params.eqPort = '1521';
        if (!params.dir) params.dir = 'out';
      } else if (recipeId === 'ssh-setup') {
        const iosDevs = Object.values(st.devices).filter((d) => d.os === 'ios');
        if (!params.deviceId || !st.devices[params.deviceId]) params.deviceId = (routers[0] || iosDevs[0]) ? (routers[0] || iosDevs[0]).id : '';
        if (params.domain == null) params.domain = 'corp.local';
        if (params.user == null) params.user = 'netadmin';
        if (params.secret == null) params.secret = 'SshPass2026!';
        if (params.modulus == null) params.modulus = '2048';
      }
    }

    function show(rec) { if (rec) { recipeId = rec; params = {}; } open = true; render(); }
    function hide() { open = false; root.innerHTML = ''; }

    function renderForm(st) {
      const hosts = Object.values(st.devices).filter((d) => d.type === 'windows' && findConnectedSwitchPort(st, d.id));
      const routers = Object.values(st.devices).filter((d) => d.type === 'cisco-router');
      const servers = Object.values(st.devices).filter((d) => d.type === 'linux-server');
      const swLinks = st.links.filter((l) => {
        const a = st.devices[l.a.dev], b = st.devices[l.b.dev];
        return a && b && ((a.type === 'cisco-switch' && b.type === 'cisco-switch') || (a.type === 'cisco-switch' && b.type === 'cisco-router') || (b.type === 'cisco-switch' && a.type === 'cisco-router'));
      });

      if (recipeId === 'vlan-host') {
        const conn = params.hostId ? findConnectedSwitchPort(st, params.hostId) : null;
        return '<div class="row"><label>Host</label><div class="v"><select data-wp="hostId">' +
          hosts.map((h) => '<option value="' + esc(h.id) + '"' + (h.id === params.hostId ? ' selected' : '') + '>' + esc(h.name) + '</option>').join('') +
          '</select>' + (conn ? '<span class="pill ok">' + esc(conn.sw.name + ' · ' + conn.port) + '</span>' : '') + '</div></div>' +
          '<div class="row"><label>VLAN ID / Name</label><div class="v"><input type="text" data-wp="vlanId" value="' + esc(params.vlanId) + '" size="6"><input type="text" data-wp="vlanName" value="' + esc(params.vlanName) + '" size="14"></div></div>' +
          '<div class="row"><label></label><div class="v"><label><input type="checkbox" data-wp="autoRouterAndHost"' + (params.autoRouterAndHost ? ' checked' : '') + '> ' + esc(T('wizOptRouterHost')) + '</label></div></div>';
      }
      if (recipeId === 'trunk-link') {
        return '<div class="row"><label>Link</label><div class="v"><select data-wp="linkId">' +
          swLinks.map((l) => '<option value="' + esc(l.id) + '"' + (l.id === params.linkId ? ' selected' : '') + '>' + esc(st.devices[l.a.dev].name + ' ' + l.a.iface + ' ↔ ' + st.devices[l.b.dev].name + ' ' + l.b.iface) + '</option>').join('') +
          '</select></div></div>' +
          '<div class="row"><label>Allowed VLANs</label><div class="v"><input type="text" data-wp="allowedVlans" value="' + esc(params.allowedVlans) + '" size="18"></div></div>';
      }
      if (recipeId === 'router-stick') {
        const rt = st.devices[params.routerId];
        const pIfs = rt ? Object.keys(rt.interfaces).filter((n) => !/\.\d+$/.test(n)) : ['FastEthernet0/0'];
        return '<div class="row"><label>Router / Parent</label><div class="v"><select data-wp="routerId">' +
          routers.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select><select data-wp="parentIf">' + pIfs.map((n) => '<option value="' + esc(n) + '"' + (n === params.parentIf ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></div></div>' +
          '<div class="row"><label>VLAN / Gateway / Mask</label><div class="v"><input type="text" data-wp="vlanId" value="' + esc(params.vlanId) + '" size="5"><input type="text" data-wp="ip" value="' + esc(params.ip) + '" size="14"><input type="text" data-wp="mask" value="' + esc(params.mask) + '" size="14"></div></div>';
      }
      if (recipeId === 'router-dhcp') {
        return '<div class="row"><label>Router / Pool</label><div class="v"><select data-wp="routerId">' +
          routers.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select><input type="text" data-wp="poolName" value="' + esc(params.poolName) + '" size="12"></div></div>' +
          '<div class="row"><label>Network / Mask</label><div class="v"><input type="text" data-wp="network" value="' + esc(params.network) + '" size="14"><input type="text" data-wp="mask" value="' + esc(params.mask) + '" size="14"></div></div>' +
          '<div class="row"><label>Gateway / DNS</label><div class="v"><input type="text" data-wp="gateway" value="' + esc(params.gateway) + '" size="14"><input type="text" data-wp="dns" value="' + esc(params.dns) + '" size="14"></div></div>';
      }
      if (recipeId === 'static-route') {
        return '<div class="row"><label>Router</label><div class="v"><select data-wp="routerId">' +
          routers.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select></div></div>' +
          '<div class="row"><label>Dest Net / Mask / Next-Hop</label><div class="v"><input type="text" data-wp="network" value="' + esc(params.network) + '" size="12"><input type="text" data-wp="mask" value="' + esc(params.mask) + '" size="14"><input type="text" data-wp="nextHop" value="' + esc(params.nextHop) + '" size="12"></div></div>' +
          '<div class="row"><label></label><div class="v"><label><input type="checkbox" data-wp="bidirectional"' + (params.bidirectional ? ' checked' : '') + '> ' + esc(T('wizOptBidir')) + '</label></div></div>';
      }
      if (recipeId === 'vtp-sync') {
        const switches = Object.values(st.devices).filter((d) => M.isSwitchType(d.type));
        return '<div class="row"><label>VTP Server / Client</label><div class="v"><select data-wp="serverSwId">' +
          switches.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === params.serverSwId ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
          '</select><select data-wp="clientSwId">' +
          switches.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === params.clientSwId ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
          '</select></div></div>' +
          '<div class="row"><label>Domain / Password</label><div class="v"><input type="text" data-wp="domain" value="' + esc(params.domain) + '" size="12"><input type="text" data-wp="password" value="' + esc(params.password) + '" size="12"></div></div>' +
          '<div class="row"><label>Test VLAN ID / Name</label><div class="v"><input type="text" data-wp="vlanId" value="' + esc(params.vlanId) + '" size="5"><input type="text" data-wp="vlanName" value="' + esc(params.vlanName) + '" size="12"></div></div>';
      }
      if (recipeId === 'port-security') {
        const switches = Object.values(st.devices).filter((d) => M.isSwitchType(d.type));
        const sw = st.devices[params.switchId];
        const ports = sw ? Object.keys(sw.interfaces).filter((n) => sw.interfaces[n].kind === 'switchport') : [];
        return '<div class="row"><label>Switch / Port</label><div class="v"><select data-wp="switchId">' +
          switches.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === params.switchId ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
          '</select><select data-wp="port">' +
          ports.map((n) => '<option value="' + esc(n) + '"' + (n === params.port ? ' selected' : '') + '>' + esc(n) + '</option>').join('') +
          '</select></div></div>' +
          '<div class="row"><label>Max MAC / Violation</label><div class="v"><input type="text" data-wp="maxMac" value="' + esc(params.maxMac) + '" size="4"><select data-wp="violation">' +
          '<option value="shutdown"' + (params.violation === 'shutdown' ? ' selected' : '') + '>shutdown</option>' +
          '<option value="protect"' + (params.violation === 'protect' ? ' selected' : '') + '>protect</option>' +
          '</select></div></div>';
      }
      if (recipeId === 'router-gateway') {
        const rt = st.devices[params.routerId];
        const ifs = rt ? Object.keys(rt.interfaces).filter((n) => !/\.\d+$/.test(n)) : ['FastEthernet0/0', 'FastEthernet0/1'];
        return '<div class="row"><label>Router</label><div class="v"><select data-wp="routerId">' +
          routers.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select></div></div>' +
          '<div class="row"><label>LAN A (Port / IP / Mask)</label><div class="v"><select data-wp="ifA">' + ifs.map((n) => '<option value="' + esc(n) + '"' + (n === params.ifA ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><input type="text" data-wp="ipA" value="' + esc(params.ipA) + '" size="13"><input type="text" data-wp="maskA" value="' + esc(params.maskA) + '" size="13"></div></div>' +
          '<div class="row"><label>LAN B (Port / IP / Mask)</label><div class="v"><select data-wp="ifB">' + ifs.map((n) => '<option value="' + esc(n) + '"' + (n === params.ifB ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select><input type="text" data-wp="ipB" value="' + esc(params.ipB) + '" size="13"><input type="text" data-wp="maskB" value="' + esc(params.maskB) + '" size="13"></div></div>';
      }
      if (recipeId === 'l3switch-intervlan') {
        const l3sws = Object.values(st.devices).filter((d) => d.type === 'cisco-l3switch');
        const l3 = st.devices[params.l3Id];
        const ifs = l3 ? Object.keys(l3.interfaces).filter((n) => l3.interfaces[n].kind === 'switchport') : ['FastEthernet0/3'];
        return '<div class="row"><label>L3 Switch / Trunk Port</label><div class="v"><select data-wp="l3Id">' +
          (l3sws.length ? l3sws.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === params.l3Id ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') : '<option value="">L3-Switch-1 (Preview only)</option>') +
          '</select><select data-wp="trunkIf">' + ifs.map((n) => '<option value="' + esc(n) + '"' + (n === params.trunkIf ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></div></div>' +
          '<div class="row"><label>SVI A (VLAN / IP)</label><div class="v"><input type="text" data-wp="vlanA" value="' + esc(params.vlanA) + '" size="5"><input type="text" data-wp="ipA" value="' + esc(params.ipA) + '" size="14"></div></div>' +
          '<div class="row"><label>SVI B (VLAN / IP / Mask)</label><div class="v"><input type="text" data-wp="vlanB" value="' + esc(params.vlanB) + '" size="5"><input type="text" data-wp="ipB" value="' + esc(params.ipB) + '" size="14"><input type="text" data-wp="mask" value="' + esc(params.mask) + '" size="13"></div></div>';
      }
      if (recipeId === 'port-range') {
        const switches = Object.values(st.devices).filter((d) => M.isSwitchType(d.type));
        return '<div class="row"><label>Switch / Range</label><div class="v"><select data-wp="switchId">' +
          switches.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === params.switchId ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
          '</select><input type="text" data-wp="rangeStr" value="' + esc(params.rangeStr) + '" size="18"></div></div>' +
          '<div class="row"><label>VLAN ID / Desc</label><div class="v"><input type="text" data-wp="vlanId" value="' + esc(params.vlanId) + '" size="5"><input type="text" data-wp="desc" value="' + esc(params.desc) + '" size="18"></div></div>';
      }
      if (recipeId === 'device-hardening') {
        const iosDevs = Object.values(st.devices).filter((d) => d.os === 'ios');
        return '<div class="row"><label>IOS Device</label><div class="v"><select data-wp="deviceId">' +
          iosDevs.map((d) => '<option value="' + esc(d.id) + '"' + (d.id === params.deviceId ? ' selected' : '') + '>' + esc(d.name) + '</option>').join('') +
          '</select></div></div>' +
          '<div class="row"><label>Enable / Console / VTY</label><div class="v"><input type="text" data-wp="enableSecret" value="' + esc(params.enableSecret) + '" size="11"><input type="text" data-wp="conPass" value="' + esc(params.conPass) + '" size="11"><input type="text" data-wp="vtyPass" value="' + esc(params.vtyPass) + '" size="11"></div></div>' +
          '<div class="row"><label>Banner MOTD</label><div class="v"><input type="text" data-wp="motd" value="' + esc(params.motd) + '" size="26"></div></div>';
      }
      if (recipeId === 'dhcp-relay') {
        const rt = st.devices[params.routerId];
        const ifs = rt ? Object.keys(rt.interfaces) : ['FastEthernet0/0.10'];
        return '<div class="row"><label>Router / Helper If</label><div class="v"><select data-wp="routerId">' +
          routers.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select><select data-wp="helperIf">' + ifs.map((n) => '<option value="' + esc(n) + '"' + (n === params.helperIf ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></div></div>' +
          '<div class="row"><label>Excluded Start / End</label><div class="v"><input type="text" data-wp="exclStart" value="' + esc(params.exclStart) + '" size="13"><input type="text" data-wp="exclEnd" value="' + esc(params.exclEnd) + '" size="13"></div></div>' +
          '<div class="row"><label>Helper Server IP</label><div class="v"><input type="text" data-wp="helperIp" value="' + esc(params.helperIp) + '" size="14"></div></div>';
      }
      if (recipeId === 'ospf-routing') {
        const ospfDevs = Object.values(st.devices).filter((d) => d.type === 'cisco-router' || d.type === 'cisco-l3switch');
        return '<div class="row"><label>Router / PID / RID</label><div class="v"><select data-wp="routerId">' +
          ospfDevs.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select><input type="text" data-wp="pid" value="' + esc(params.pid) + '" size="4"><input type="text" data-wp="rid" value="' + esc(params.rid) + '" size="12"></div></div>' +
          '<div class="row"><label>Network / Wildcard / Area</label><div class="v"><input type="text" data-wp="net" value="' + esc(params.net) + '" size="13"><input type="text" data-wp="wild" value="' + esc(params.wild) + '" size="13"><input type="text" data-wp="area" value="' + esc(params.area) + '" size="4"></div></div>' +
          '<div class="row"><label>Passive Interface</label><div class="v"><input type="text" data-wp="passiveIf" value="' + esc(params.passiveIf) + '" size="18"></div></div>';
      }
      if (recipeId === 'extended-acl') {
        const rt = st.devices[params.routerId];
        const ifs = rt ? Object.keys(rt.interfaces) : ['FastEthernet0/1'];
        return '<div class="row"><label>Router / ACL Name</label><div class="v"><select data-wp="routerId">' +
          routers.map((r) => '<option value="' + esc(r.id) + '"' + (r.id === params.routerId ? ' selected' : '') + '>' + esc(r.name) + '</option>').join('') +
          '</select><input type="text" data-wp="aclName" value="' + esc(params.aclName) + '" size="14"></div></div>' +
          '<div class="row"><label>Action / Proto / Port</label><div class="v"><select data-wp="action"><option value="deny"' + (params.action === 'deny' ? ' selected' : '') + '>deny</option><option value="permit"' + (params.action === 'permit' ? ' selected' : '') + '>permit</option></select>' +
          '<select data-wp="proto">' + ['tcp', 'udp', 'icmp', 'ip'].map((pr) => '<option value="' + pr + '"' + (params.proto === pr ? ' selected' : '') + '>' + pr + '</option>').join('') + '</select>' +
          '<input type="text" data-wp="eqPort" value="' + esc(params.eqPort) + '" size="6" placeholder="1521"></div></div>' +
          '<div class="row"><label>Src / Dst / Interface</label><div class="v"><input type="text" data-wp="srcNet" value="' + esc(params.srcNet) + '" size="10"><input type="text" data-wp="dstNet" value="' + esc(params.dstNet) + '" size="15">' +
          '<select data-wp="ifName">' + ifs.map((n) => '<option value="' + esc(n) + '"' + (n === params.ifName ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
          '<select data-wp="dir"><option value="out"' + (params.dir === 'out' ? ' selected' : '') + '>out</option><option value="in"' + (params.dir === 'in' ? ' selected' : '') + '>in</option></select></div></div>';
      }
      if (recipeId === 'ssh-setup') {
        const iosDevs = Object.values(st.devices).filter((d) => d.os === 'ios');
        return '<div class="row"><label>Device / Domain</label><div class="v"><select data-wp="deviceId">' +
          iosDevs.map((d) => '<option value="' + esc(d.id) + '"' + (d.id === params.deviceId ? ' selected' : '') + '>' + esc(d.name) + '</option>').join('') +
          '</select><input type="text" data-wp="domain" value="' + esc(params.domain) + '" size="14"></div></div>' +
          '<div class="row"><label>Username / Secret / RSA</label><div class="v"><input type="text" data-wp="user" value="' + esc(params.user) + '" size="11"><input type="text" data-wp="secret" value="' + esc(params.secret) + '" size="12"><input type="text" data-wp="modulus" value="' + esc(params.modulus) + '" size="6"></div></div>';
      }
      return '<div class="row"><label>Linux Server</label><div class="v"><select data-wp="serverId">' +
        servers.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === params.serverId ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') +
        '</select></div></div>' +
        '<div class="row"><label>TCP Port</label><div class="v"><input type="text" data-wp="port" value="' + esc(params.port) + '" size="8">' +
        ['80', '1521', '22', '8080'].map((p) => '<button type="button" class="btn sm" data-portpick="' + p + '">' + p + '</button>').join('') + '</div></div>';
    }

    function render() {
      if (!open) return;
      const st = api.getState();
      initDefaults(st);
      const recipes = [
        ['vlan-host', 'recVlanHost', 'recVlanHostDesc'],
        ['trunk-link', 'recTrunk', 'recTrunkDesc'],
        ['router-stick', 'recRouterStick', 'recRouterStickDesc'],
        ['router-dhcp', 'recDhcp', 'recDhcpDesc'],
        ['static-route', 'recStaticRoute', 'recStaticRouteDesc'],
        ['linux-ufw', 'recLinuxUfw', 'recLinuxUfwDesc'],
        ['vtp-sync', 'recVtpSync', 'recVtpSyncDesc'],
        ['port-security', 'recPortSec', 'recPortSecDesc'],
        ['router-gateway', 'recRouterGw', 'recRouterGwDesc'],
        ['l3switch-intervlan', 'recL3SwInterVlan', 'recL3SwInterVlanDesc'],
        ['port-range', 'recPortRange', 'recPortRangeDesc'],
        ['device-hardening', 'recHardening', 'recHardeningDesc'],
        ['dhcp-relay', 'recDhcpRelay', 'recDhcpRelayDesc'],
        ['ospf-routing', 'recOspf', 'recOspfDesc'],
        ['extended-acl', 'recExtAcl', 'recExtAclDesc'],
        ['ssh-setup', 'recSsh', 'recSshDesc']
      ];
      const built = buildRecipe(st, recipeId, params);

      root.innerHTML = '<div class="modal-backdrop" id="wz-bg"><div class="modal-card wiz-card" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><span>' + I.svg('zap', 16) + ' <b>' + esc(T('wizTitle')) + '</b></span><button class="btn sm" id="wz-close">' + I.svg('clear', 14) + '</button></div>' +
        '<div class="wiz-body">' +
        '<div class="wiz-side"><div class="wiz-side-lbl">' + esc(T('wizRecipeLabel')) + '</div>' +
        recipes.map((r) => '<button class="wiz-rec' + (recipeId === r[0] ? ' on' : '') + '" data-rec="' + r[0] + '"><b>' + esc(T(r[1])) + '</b><small>' + esc(T(r[2])) + '</small></button>').join('') +
        '</div>' +
        '<div class="wiz-main">' +
        '<p style="margin:0 0 8px;color:var(--dim)">' + esc(T('wizSubtitle')) + '</p>' +
        '<div class="wiz-form" id="wz-form">' + renderForm(st) + '</div>' +
        '<h4 style="margin:10px 0 6px;font-size:12px;color:var(--sky);text-transform:uppercase">' + esc(T('wizPreviewTitle')) + '</h4>' +
        '<div class="wiz-preview" id="wz-prev">' +
        (built.ok && built.steps.length
          ? '<table class="ntbl"><tbody>' + built.steps.map((s, idx) => {
            const prevDev = idx > 0 ? built.steps[idx - 1].deviceId : null;
            const headRow = prevDev !== s.deviceId ? '<tr class="wiz-devrow"><td colspan="2">▸ <b>' + esc(s.deviceName) + '</b> (' + esc(s.os.toUpperCase()) + ')</td></tr>' : '';
            return headRow + '<tr><td class="mono wiz-cmd">' + esc(s.cmd) + '</td><td class="wiz-explain">' + esc(explainStep(s)) + '</td></tr>';
          }).join('') + '</tbody></table>'
          : '<div class="empty">' + esc(built.error || T('wizNoSteps')) + '</div>') +
        '</div>' +
        '<div class="wiz-actions">' +
        '<button class="btn primary" id="wz-auto"' + (built.ok && built.steps.length && !built.sampleOnly ? '' : ' disabled') + '>' + I.svg('play', 14) + ' ' + esc(T('wizModeAuto')) + '</button>' +
        '<button class="btn" id="wz-prac"' + (built.ok && built.steps.length && !built.sampleOnly ? '' : ' disabled') + '>' + I.svg('terminal', 14) + ' ' + esc(T('wizModePractice')) + '</button>' +
        '<button class="btn" id="wz-copy"' + (built.ok && built.steps.length ? '' : ' disabled') + '>' + esc(T('wizCopyScript')) + '</button>' +
        '</div></div></div></div></div>';

      root.querySelector('#wz-bg').addEventListener('click', (e) => { if (e.target.id === 'wz-bg') hide(); });
      root.querySelector('#wz-close').addEventListener('click', hide);
      root.querySelectorAll('[data-rec]').forEach((b) => b.addEventListener('click', () => { recipeId = b.dataset.rec; params = {}; render(); }));
      root.querySelectorAll('[data-wp]').forEach((el) => {
        const ev = el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input';
        el.addEventListener(ev, () => {
          params[el.dataset.wp] = el.type === 'checkbox' ? el.checked : el.value;
          if (el.tagName === 'SELECT' && el.dataset.wp === 'routerId') params.parentIf = 'FastEthernet0/0';
          if (el.tagName === 'SELECT' || el.type === 'checkbox') render();
          else updatePreviewOnly();
        });
      });
      root.querySelectorAll('[data-portpick]').forEach((b) => b.addEventListener('click', () => { params.port = b.dataset.portpick; render(); }));

      const runBtn = root.querySelector('#wz-auto');
      if (runBtn) runBtn.addEventListener('click', () => { const b = buildRecipe(api.getState(), recipeId, params); if (b.ok) { hide(); api.onAutoApply(b.steps); } });
      const pracBtn = root.querySelector('#wz-prac');
      if (pracBtn) pracBtn.addEventListener('click', () => { const b = buildRecipe(api.getState(), recipeId, params); if (b.ok) { hide(); api.onPractice(b.steps); } });
      const copyBtn = root.querySelector('#wz-copy');
      if (copyBtn) copyBtn.addEventListener('click', () => {
        const b = buildRecipe(api.getState(), recipeId, params);
        const lines = [];
        b.steps.forEach((s, idx) => {
          if (idx === 0 || b.steps[idx - 1].deviceId !== s.deviceId) lines.push('! === ' + s.deviceName + ' ===');
          lines.push(s.cmd);
        });
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
        copyBtn.textContent = T('cfgCopied');
        setTimeout(() => { if (copyBtn) copyBtn.textContent = T('wizCopyScript'); }, 1200);
      });
    }

    function updatePreviewOnly() {
      const st = api.getState(), built = buildRecipe(st, recipeId, params), prev = root.querySelector('#wz-prev');
      if (!prev) return;
      prev.innerHTML = built.ok && built.steps.length
        ? '<table class="ntbl"><tbody>' + built.steps.map((s, idx) => {
          const prevDev = idx > 0 ? built.steps[idx - 1].deviceId : null;
          const headRow = prevDev !== s.deviceId ? '<tr class="wiz-devrow"><td colspan="2">▸ <b>' + esc(s.deviceName) + '</b> (' + esc(s.os.toUpperCase()) + ')</td></tr>' : '';
          return headRow + '<tr><td class="mono wiz-cmd">' + esc(s.cmd) + '</td><td class="wiz-explain">' + esc(explainStep(s)) + '</td></tr>';
        }).join('') + '</tbody></table>'
        : '<div class="empty">' + esc(built.error || T('wizNoSteps')) + '</div>';
      const disCopy = !(built.ok && built.steps.length);
      const disRun = disCopy || !!built.sampleOnly;
      ['#wz-auto', '#wz-prac'].forEach((s) => { const b = root.querySelector(s); if (b) b.disabled = disRun; });
      const cb = root.querySelector('#wz-copy'); if (cb) cb.disabled = disCopy;
    }

    return { show, hide, refresh: () => { if (open) render(); }, isOpen: () => open };
  }

  NS.autoConfigWizard = { create, buildRecipe, explainStep, executeStepsSync };
})(window.NetSim);
