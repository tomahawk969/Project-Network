/* Cisco Packet Tracer-style 2-Column Config (GUI) + Equivalent IOS Commands — window.NetSim.ciscoConfigGui */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  const secByDev = {};
  const equivLogsByDev = {};

  function getEquiv(devId) {
    if (!equivLogsByDev[devId]) equivLogsByDev[devId] = [];
    return equivLogsByDev[devId];
  }
  function fmtList(arr) {
    const a = (arr || []).slice().sort((x, y) => x - y), parts = [];
    for (let i = 0; i < a.length;) {
      let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++;
      parts.push(j > i ? a[i] + '-' + a[j] : '' + a[i]); i = j + 1;
    }
    return parts.join(',') || 'none';
  }
  function extractCleanCli(lines) {
    return lines
      .filter((l) => !/^%|^Enter configuration|^!|^Building|^\[OK\]|^\s*$/.test(l))
      .map((l) => l.replace(/^[^\s>#]+[>#]\s*/, '').trim())
      .filter(Boolean);
  }
  function selectInterface(devId, ifName) {
    if (devId && ifName) secByDev[devId] = 'iface:' + ifName;
  }

  function render(root, state, devId, api) {
    const dev = state.devices[devId];
    if (!dev || (dev.type !== 'cisco-switch' && dev.type !== 'cisco-l3switch' && dev.type !== 'cisco-router')) { root.innerHTML = ''; return; }
    const isSw = dev.type === 'cisco-switch' || dev.type === 'cisco-l3switch';
    const isL3 = dev.type === 'cisco-l3switch' || dev.type === 'cisco-router';
    const ifNames = Object.keys(dev.interfaces);
    if (!secByDev[devId]) secByDev[devId] = 'global';
    if (secByDev[devId].startsWith('iface:') && !dev.interfaces[secByDev[devId].slice(6)]) {
      secByDev[devId] = ifNames.length ? ('iface:' + ifNames[0]) : 'global';
    }
    const curSec = secByDev[devId];
    const equiv = getEquiv(devId);

    function execIos(cmds) {
      const res = api.runCliBatch(devId, cmds);
      const eq = getEquiv(devId);
      res.transcript.forEach((line) => eq.push(line));
      if (eq.length > 140) eq.splice(0, eq.length - 140);
      render(root, state, devId, api);
    }

    // Left 2-column category tree
    let nav = '<div class="cfg-grp">' + esc(T('cfgCatGlobal')) + '</div>' +
      '<button class="cfg-nav-btn' + (curSec === 'global' ? ' on' : '') + '" data-csec="global">' + esc(T('cfgSettings')) + '</button>';
    if (isSw) {
      nav += '<div class="cfg-grp">' + esc(T('cfgCatSwitching')) + '</div>' +
        '<button class="cfg-nav-btn' + (curSec === 'vlan' ? ' on' : '') + '" data-csec="vlan">' + esc(T('cfgVlanDb')) + '</button>' +
        '<button class="cfg-nav-btn' + (curSec === 'vtp' ? ' on' : '') + '" data-csec="vtp">VTP</button>';
    }
    if (isL3) {
      nav += '<div class="cfg-grp">' + esc(T('cfgCatRouting')) + '</div>' +
        '<button class="cfg-nav-btn' + (curSec === 'static' ? ' on' : '') + '" data-csec="static">Static</button>' +
        '<button class="cfg-nav-btn' + (curSec === 'ospf' ? ' on' : '') + '" data-csec="ospf">OSPF</button>' +
        '<div class="cfg-grp">' + esc(T('cfgCatSecurity')) + '</div>' +
        '<button class="cfg-nav-btn' + (curSec === 'acls' ? ' on' : '') + '" data-csec="acls">ACLs</button>';
    }
    nav += '<div class="cfg-grp">' + esc(T('cfgCatIface')) + '</div>' +
      ifNames.map((n) => {
        const key = 'iface:' + n;
        const up = dev.interfaces[n].adminUp !== false;
        const short = n.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi');
        return '<button class="cfg-nav-btn' + (curSec === key ? ' on' : '') + '" data-csec="' + esc(key) + '"><span class="cdot ' + (up ? 'up' : 'dn') + '"></span>' + esc(short) + '</button>';
      }).join('');

    // Right editor pane
    let main = '';
    if (curSec === 'global') {
      main = '<div class="sec"><h4>' + esc(T('cfgGlobal')) + '</h4>' +
        '<div class="row"><label>' + esc(T('cfgHostname')) + '</label><div class="v"><input type="text" id="cg-host" value="' + esc(dev.hostname) + '" size="14"><button class="btn sm primary" id="cg-host-btn">' + esc(T('cfgApply')) + '</button></div></div>' +
        (dev.type === 'cisco-l3switch' ? '<div class="row"><label>' + esc(T('cfgIpRouting')) + '</label><div class="v"><label><input type="checkbox" id="cg-iprouting"' + (dev.ipRouting ? ' checked' : '') + '> ip routing</label></div></div>' : '') +
        '</div><div class="sec"><h4>' + esc(T('cfgNvram')) + '</h4>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        '<button class="btn sm primary" id="cg-nv-save">' + esc(T('cfgSaveNvram')) + '</button>' +
        '<button class="btn sm" id="cg-nv-erase">' + esc(T('cfgEraseNvram')) + '</button>' +
        '<button class="btn sm" id="cg-nv-reload">' + esc(T('cfgReload')) + '</button>' +
        '<span class="pill">' + (dev.startupSaved ? 'Saved' : 'Unsaved') + '</span>' +
        '</div></div>';
      if (dev.type === 'cisco-router' || dev.type === 'cisco-l3switch') {
        main += '<div class="sec"><h4>' + esc(dev.type === 'cisco-router' ? T('cfgSubIf') : 'SVI VLAN') + '</h4><div class="row"><label>VLAN ID</label><div class="v">' +
          (dev.type === 'cisco-router'
            ? '<input type="text" id="cg-subvlan" placeholder="10" size="6"><button class="btn sm" id="cg-addsub">' + esc(T('cfgSubIf')) + '</button>'
            : '<input type="text" id="cg-svivlan" placeholder="10" size="6"><button class="btn sm" id="cg-addsvi">+ SVI</button>') +
          '</div></div></div>';
      }
    } else if (curSec === 'vlan' && isSw) {
      const vlanRows = Object.keys(dev.vlans || {}).sort((a, b) => a - b).map((vid) => '<span class="pill">' + vid + ': ' + esc(dev.vlans[vid]) + '</span>').join(' ');
      main = '<div class="sec"><h4>' + esc(T('cfgVlanDb')) + '</h4>' +
        '<div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">' + vlanRows + '</div>' +
        '<div class="row"><label>' + esc(T('cfgVlanId')) + '</label><div class="v"><input type="text" id="cg-vid" placeholder="30" size="6"></div></div>' +
        '<div class="row"><label>' + esc(T('cfgVlanName')) + '</label><div class="v"><input type="text" id="cg-vname" placeholder="Sales" size="13"><button class="btn sm primary" id="cg-addvlan">' + esc(T('cfgAddVlan')) + '</button></div></div>' +
        '</div>';
    } else if (curSec === 'vtp' && isSw) {
      const v = dev.vtp || { mode: 'server', domain: '', password: '' };
      main = '<div class="sec"><h4>' + esc(T('cfgVtpTitle')) + '</h4>' +
        '<div class="row"><label>Mode</label><div class="v"><select id="cg-vtpmode">' + ['server', 'client', 'transparent'].map((m) => '<option value="' + m + '"' + (v.mode === m ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></div></div>' +
        '<div class="row"><label>Domain</label><div class="v"><input type="text" id="cg-vtpdom" value="' + esc(v.domain || '') + '" placeholder="Domain" size="14"></div></div>' +
        '<div class="row"><label>Password</label><div class="v"><input type="text" id="cg-vtppw" value="' + esc(v.password || '') + '" placeholder="Password" size="14"></div></div>' +
        '<div class="row"><label></label><div class="v"><button class="btn sm primary" id="cg-vtpbtn">' + esc(T('cfgApply')) + '</button></div></div>' +
        '</div>';
    } else if (curSec === 'static' && isL3) {
      const routes = dev.staticRoutes || [];
      main = '<div class="sec"><h4>' + esc(T('cfgStaticRoutes')) + '</h4>' +
        (routes.length ? '<div style="display:flex;flex-direction:column;gap:4px;margin-bottom:6px">' + routes.map((r, i) =>
          '<div class="kv" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span>' + esc(r.network + ' / ' + r.mask + ' via ' + r.nextHop) + '</span><button class="btn sm" data-rmroute="' + i + '">' + esc(T('cfgRemove')) + '</button></div>'
        ).join('') + '</div>' : '') +
        '<div class="row"><label>' + esc(T('cfgNetwork')) + '</label><div class="v"><input type="text" id="cg-rnet" placeholder="10.0.3.0" size="13"></div></div>' +
        '<div class="row"><label>Mask</label><div class="v"><input type="text" id="cg-rmask" value="255.255.255.0" size="13"></div></div>' +
        '<div class="row"><label>' + esc(T('cfgNextHop')) + '</label><div class="v"><input type="text" id="cg-rnh" placeholder="10.0.2.2" size="13"><button class="btn sm primary" id="cg-addroute">' + esc(T('cfgAddRoute')) + '</button></div></div>' +
        '</div>';
    } else if (curSec === 'ospf' && isL3) {
      const o = dev.ospf || { processId: 1, routerId: '', networks: [] };
      const nwRows = (o.networks || []).map((n) => '<div class="kv">' + esc(n.network + ' ' + n.wildcard + ' area ' + n.area) + '</div>').join('');
      main = '<div class="sec"><h4>' + esc(T('cfgOspf')) + '</h4>' +
        '<div class="row"><label>Process / RID</label><div class="v"><input type="text" id="cg-opid" value="' + esc(o.processId || 1) + '" size="4"><input type="text" id="cg-orid" value="' + esc(o.routerId || '') + '" placeholder="1.1.1.1" size="11"></div></div>' +
        '<div class="row"><label>Network</label><div class="v"><input type="text" id="cg-onet" placeholder="192.168.10.0" size="12"></div></div>' +
        '<div class="row"><label>Wildcard / Area</label><div class="v"><input type="text" id="cg-owild" value="0.0.0.255" size="11"><input type="text" id="cg-oarea" value="0" size="4"><button class="btn sm primary" id="cg-oadd">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        (nwRows ? '<div style="margin-top:6px">' + nwRows + '</div>' : '') +
        '</div>';
    } else if (curSec === 'acls' && isL3) {
      const acls = dev.acls || {};
      const aclLines = Object.keys(acls).map((nm) =>
        '<div style="margin-bottom:4px"><b>' + esc(nm) + '</b>: ' + acls[nm].map((r) => '<div class="kv">' + esc(r.raw) + '</div>').join('') + '</div>'
      ).join('');
      main = '<div class="sec"><h4>' + esc(T('cfgAcls')) + '</h4>' +
        '<div class="row"><label>ACL Name</label><div class="v"><input type="text" id="cg-aclname" value="BLOCK_ORA" size="12"></div></div>' +
        '<div class="row"><label>Action / Proto</label><div class="v"><select id="cg-aclact"><option>deny</option><option>permit</option></select><select id="cg-aclpro"><option>tcp</option><option>udp</option><option>icmp</option><option>ip</option></select></div></div>' +
        '<div class="row"><label>Dst / Port</label><div class="v"><input type="text" id="cg-aclsrc" value="any" size="7"><input type="text" id="cg-acldst" value="host 192.168.50.10" size="13"><input type="text" id="cg-aclport" placeholder="1521" size="5"><button class="btn sm primary" id="cg-acladd">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<div class="row"><label>Apply to Port</label><div class="v"><select id="cg-aclif">' + ifNames.map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('') + '</select><select id="cg-acldir"><option>out</option><option>in</option></select><button class="btn sm" id="cg-aclbind">' + esc(T('cfgApply')) + '</button></div></div>' +
        (aclLines ? '<div style="margin-top:6px">' + aclLines + '</div>' : '') +
        '</div>';
    } else if (curSec.startsWith('iface:')) {
      const curIfName = curSec.slice(6);
      const curIf = dev.interfaces[curIfName];
      main = '<div class="sec"><h4>' + esc(curIfName) + '</h4>' +
        '<div class="row"><label>MAC</label><div class="v"><span class="pill">' + esc(curIf.mac || '—') + '</span></div></div>' +
        '<div class="row"><label>' + esc(T('cfgPortStatus')) + '</label><div class="v">' +
        '<label><input type="radio" name="cg-st" value="on"' + (curIf.adminUp ? ' checked' : '') + '> On</label>' +
        '<label><input type="radio" name="cg-st" value="off"' + (!curIf.adminUp ? ' checked' : '') + '> Off</label></div></div>';
      if (curIf.kind === 'switchport') {
        const vlanOpts = Object.keys(dev.vlans || {}).sort((a, b) => a - b).map((v) => '<option value="' + v + '"' + (+v === curIf.accessVlan ? ' selected' : '') + '>' + v + ' (' + esc(dev.vlans[v]) + ')</option>').join('');
        const ps = curIf.portSecurity || { enabled: false, maxMacs: 1, violation: 'shutdown' };
        main += '<div class="row"><label>' + esc(T('cfgSwMode')) + '</label><div class="v"><select id="cg-swmode">' +
          '<option value="access"' + (curIf.vlanMode === 'access' ? ' selected' : '') + '>Access</option>' +
          '<option value="trunk"' + (curIf.vlanMode === 'trunk' ? ' selected' : '') + '>Trunk</option></select></div></div>' +
          '<div class="row" id="cg-acc-row"' + (curIf.vlanMode === 'trunk' ? ' style="display:none"' : '') + '><label>' + esc(T('cfgAccessVlan')) + '</label><div class="v"><select id="cg-accvlan">' + vlanOpts + '</select></div></div>' +
          '<div class="row" id="cg-tr-row"' + (curIf.vlanMode === 'access' ? ' style="display:none"' : '') + '><label>' + esc(T('cfgAllowedVlans')) + '</label><div class="v"><input type="text" id="cg-allowed" value="' + esc(fmtList(curIf.trunkAllowed)) + '" size="14"></div></div>' +
          '<div class="row" id="cg-ps-row"' + (curIf.vlanMode === 'trunk' ? ' style="display:none"' : '') + '><label>' + esc(T('cfgPortSecTitle')) + '</label><div class="v">' +
          '<label><input type="checkbox" id="cg-ps-on"' + (ps.enabled ? ' checked' : '') + '> Sticky</label>' +
          '<input type="text" id="cg-ps-max" value="' + esc(ps.maxMacs) + '" size="3">' +
          '<select id="cg-ps-viol"><option value="shutdown"' + (ps.violation === 'shutdown' ? ' selected' : '') + '>shutdown</option><option value="protect"' + (ps.violation === 'protect' ? ' selected' : '') + '>protect</option></select>' +
          '</div></div>';
      } else {
        const isSub = /\.\d+$/.test(curIfName);
        main += (isSub ? '<div class="row"><label>' + esc(T('cfgDot1q')) + '</label><div class="v"><input type="text" id="cg-dot1q" value="' + esc(curIf.vlan || curIfName.split('.')[1]) + '" size="6"></div></div>' : '') +
          '<div class="row"><label>IPv4 Address</label><div class="v"><input type="text" id="cg-ip" value="' + esc(curIf.ip || '') + '" placeholder="192.168.10.1" size="14"></div></div>' +
          '<div class="row"><label>Subnet Mask</label><div class="v"><input type="text" id="cg-mask" value="' + esc(curIf.mask || '255.255.255.0') + '" size="14"> <button class="btn sm" id="cg-clearip">' + esc(T('cfgClearIp')) + '</button></div></div>';
      }
      main += '<div class="row"><label></label><div class="v"><button class="btn sm primary" id="cg-applyif">' + esc(T('cfgApply')) + '</button><span id="cg-if-err" style="color:var(--bad);font-size:11px"></span></div></div></div>';
    }

    const html = '<div class="cfg-wrap">' +
      '<div class="gui cfg-gui cfg-split">' +
      '<div class="cfg-nav">' + nav + '</div>' +
      '<div class="cfg-main">' + main + '</div>' +
      '</div>' +
      '<div class="equiv-cli">' +
      '<div class="eq-head"><span>' + I.svg('terminal', 12) + ' ' + esc(T('cfgEquivCli')) + '</span><div style="display:flex;gap:5px"><button class="btn sm" id="cg-copy">' + I.svg('copy', 12) + ' ' + esc(T('cfgCopyCli')) + '</button><button class="btn sm" id="cg-clear">' + esc(T('cfgClearCli')) + '</button></div></div>' +
      '<pre class="eq-body" id="cg-eqbody">' + (equiv.length ? equiv.map((l) => esc(l)).join('\n') : '<span style="color:var(--mut)">! ' + esc(T('cfgEquivCli')) + ' — change any GUI setting above to see & run real IOS commands...</span>') + '</pre>' +
      '</div></div>';

    root.innerHTML = html;
    const eqBody = root.querySelector('#cg-eqbody');
    if (eqBody) eqBody.scrollTop = eqBody.scrollHeight;

    root.querySelectorAll('[data-csec]').forEach((b) => b.addEventListener('click', () => {
      secByDev[devId] = b.dataset.csec; render(root, state, devId, api);
    }));

    if (curSec === 'global') {
      root.querySelector('#cg-host-btn').addEventListener('click', () => {
        const h = root.querySelector('#cg-host').value.trim().replace(/\s+/g, '-');
        if (h) execIos(['enable', 'configure terminal', 'hostname ' + h, 'end']);
      });
      if (dev.type === 'cisco-l3switch') {
        root.querySelector('#cg-iprouting').addEventListener('change', (e) => {
          execIos(['enable', 'configure terminal', e.target.checked ? 'ip routing' : 'no ip routing', 'end']);
        });
      }
      root.querySelector('#cg-nv-save').addEventListener('click', () => execIos(['enable', 'copy running-config startup-config']));
      root.querySelector('#cg-nv-erase').addEventListener('click', () => execIos(['enable', 'erase startup-config']));
      root.querySelector('#cg-nv-reload').addEventListener('click', () => execIos(['enable', 'reload']));
      const subBtn = root.querySelector('#cg-addsub');
      if (subBtn) subBtn.addEventListener('click', () => {
        const v = +root.querySelector('#cg-subvlan').value.trim(); if (!(v >= 1 && v <= 4094)) return;
        const p = ifNames.find((x) => !/\.\d+$/.test(x)) || 'FastEthernet0/0';
        const subName = p + '.' + v; secByDev[devId] = 'iface:' + subName;
        execIos(['enable', 'configure terminal', 'interface ' + subName, 'encapsulation dot1Q ' + v, 'end']);
      });
      const sviBtn = root.querySelector('#cg-addsvi');
      if (sviBtn) sviBtn.addEventListener('click', () => {
        const v = +root.querySelector('#cg-svivlan').value.trim(); if (!(v >= 1 && v <= 4094)) return;
        secByDev[devId] = 'iface:Vlan' + v;
        execIos(['enable', 'configure terminal', 'interface vlan ' + v, 'end']);
      });
    } else if (curSec === 'vlan') {
      root.querySelector('#cg-addvlan').addEventListener('click', () => {
        const vid = +root.querySelector('#cg-vid').value.trim();
        const vname = root.querySelector('#cg-vname').value.trim() || ('VLAN' + String(vid).padStart(4, '0'));
        if (vid >= 1 && vid <= 4094) execIos(['enable', 'configure terminal', 'vlan ' + vid, 'name ' + vname, 'end']);
      });
    } else if (curSec === 'vtp') {
      root.querySelector('#cg-vtpbtn').addEventListener('click', () => {
        const vm = root.querySelector('#cg-vtpmode').value, vd = root.querySelector('#cg-vtpdom').value.trim(), vp = root.querySelector('#cg-vtppw').value.trim();
        const cmds = ['enable', 'configure terminal', 'vtp mode ' + vm];
        if (vd) cmds.push('vtp domain ' + vd);
        if (vp) cmds.push('vtp password ' + vp);
        cmds.push('end');
        execIos(cmds);
      });
    } else if (curSec === 'static') {
      root.querySelectorAll('[data-rmroute]').forEach((b) => b.addEventListener('click', () => {
        const r = dev.staticRoutes[+b.dataset.rmroute];
        if (r) execIos(['enable', 'configure terminal', 'no ip route ' + r.network + ' ' + r.mask + ' ' + r.nextHop, 'end']);
      }));
      root.querySelector('#cg-addroute').addEventListener('click', () => {
        const net = root.querySelector('#cg-rnet').value.trim(), mask = root.querySelector('#cg-rmask').value.trim(), nh = root.querySelector('#cg-rnh').value.trim();
        if (U.isValidIp(net) && U.isValidMask(mask) && U.isValidIp(nh)) execIos(['enable', 'configure terminal', 'ip route ' + net + ' ' + mask + ' ' + nh, 'end']);
      });
    } else if (curSec === 'ospf') {
      root.querySelector('#cg-oadd').addEventListener('click', () => {
        const pid = Math.max(1, +root.querySelector('#cg-opid').value || 1);
        const rid = root.querySelector('#cg-orid').value.trim();
        const net = root.querySelector('#cg-onet').value.trim(), wild = root.querySelector('#cg-owild').value.trim() || '0.0.0.255', area = root.querySelector('#cg-oarea').value.trim() || '0';
        const cmds = ['enable', 'configure terminal', 'router ospf ' + pid];
        if (U.isValidIp(rid)) cmds.push('router-id ' + rid);
        if (U.isValidIp(net) && U.isValidIp(wild)) cmds.push('network ' + net + ' ' + wild + ' area ' + area);
        cmds.push('end');
        execIos(cmds);
      });
    } else if (curSec === 'acls') {
      root.querySelector('#cg-acladd').addEventListener('click', () => {
        const nm = root.querySelector('#cg-aclname').value.trim() || 'ACL1';
        const act = root.querySelector('#cg-aclact').value, pro = root.querySelector('#cg-aclpro').value;
        const src = root.querySelector('#cg-aclsrc').value.trim() || 'any', dst = root.querySelector('#cg-acldst').value.trim() || 'any';
        const pt = root.querySelector('#cg-aclport').value.trim();
        const rule = act + ' ' + pro + ' ' + src + ' ' + dst + (pt ? ' eq ' + pt : '');
        execIos(['enable', 'configure terminal', 'ip access-list extended ' + nm, rule, 'end']);
      });
      root.querySelector('#cg-aclbind').addEventListener('click', () => {
        const nm = root.querySelector('#cg-aclname').value.trim() || 'ACL1';
        const ifn = root.querySelector('#cg-aclif').value, dir = root.querySelector('#cg-acldir').value;
        execIos(['enable', 'configure terminal', 'interface ' + ifn, 'ip access-group ' + nm + ' ' + dir, 'end']);
      });
    } else if (curSec.startsWith('iface:')) {
      const curIfName = curSec.slice(6), curIf = dev.interfaces[curIfName];
      const swm = root.querySelector('#cg-swmode');
      if (swm) swm.addEventListener('change', (e) => {
        const tr = e.target.value === 'trunk';
        root.querySelector('#cg-acc-row').style.display = tr ? 'none' : '';
        root.querySelector('#cg-ps-row').style.display = tr ? 'none' : '';
        root.querySelector('#cg-tr-row').style.display = tr ? '' : 'none';
      });
      const cip = root.querySelector('#cg-clearip');
      if (cip) cip.addEventListener('click', () => execIos(['enable', 'configure terminal', 'interface ' + curIfName, 'no ip address', 'end']));
      root.querySelector('#cg-applyif').addEventListener('click', () => {
        const cmds = ['enable', 'configure terminal', 'interface ' + curIfName];
        const stVal = root.querySelector('input[name="cg-st"]:checked').value;
        cmds.push(stVal === 'on' ? 'no shutdown' : 'shutdown');
        if (curIf.kind === 'switchport') {
          const m = root.querySelector('#cg-swmode').value;
          if (m === 'trunk' && dev.type === 'cisco-l3switch') cmds.push('switchport trunk encapsulation dot1q');
          cmds.push('switchport mode ' + m);
          if (m === 'access') {
            cmds.push('switchport access vlan ' + root.querySelector('#cg-accvlan').value);
            if (root.querySelector('#cg-ps-on').checked) {
              const mx = Math.max(1, +root.querySelector('#cg-ps-max').value || 1);
              const vl = root.querySelector('#cg-ps-viol').value;
              cmds.push('switchport port-security', 'switchport port-security maximum ' + mx, 'switchport port-security violation ' + vl, 'switchport port-security mac-address sticky');
            }
          } else {
            const allow = root.querySelector('#cg-allowed').value.trim();
            if (allow) cmds.push('switchport trunk allowed vlan ' + allow);
          }
        } else {
          const dotEl = root.querySelector('#cg-dot1q');
          if (dotEl && +dotEl.value >= 1 && +dotEl.value <= 4094) cmds.push('encapsulation dot1Q ' + (+dotEl.value));
          const ip = root.querySelector('#cg-ip').value.trim(), mask = root.querySelector('#cg-mask').value.trim();
          if (ip) {
            if (!U.isValidIp(ip) || !U.isValidMask(mask)) { root.querySelector('#cg-if-err').textContent = 'Invalid IP / Mask'; return; }
            cmds.push('ip address ' + ip + ' ' + mask);
          }
        }
        cmds.push('end');
        execIos(cmds);
      });
    }

    root.querySelector('#cg-copy').addEventListener('click', () => {
      const txt = extractCleanCli(getEquiv(devId)).join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
      const b = root.querySelector('#cg-copy');
      b.textContent = T('cfgCopied');
      setTimeout(() => { if (b) b.innerHTML = I.svg('copy', 12) + ' ' + esc(T('cfgCopyCli')); }, 1200);
    });
    root.querySelector('#cg-clear').addEventListener('click', () => { equivLogsByDev[devId] = []; render(root, state, devId, api); });
  }

  NS.ciscoConfigGui = {
    render, selectInterface, extractCleanCli,
    reset() { Object.keys(equivLogsByDev).forEach((k) => delete equivLogsByDev[k]); Object.keys(secByDev).forEach((k) => delete secByDev[k]); }
  };
})(window.NetSim);
