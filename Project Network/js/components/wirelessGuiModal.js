/* Wireless Router / AP tabbed Web Admin GUI + Config + Status view — window.NetSim.wirelessGui */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);
  const drafts = {};
  const tabOfDev = {};
  let msg = null;

  const FIELDS = ['portMode', 'dhcpEnabled', 'dhcpPoolStart', 'ssid', 'ssidBroadcast', 'security', 'passphrase', 'macFilterEnabled', 'macFilterMode', 'macFilterList'];
  function loadDraft(id, wr) {
    const d = {};
    FIELDS.forEach((k) => { d[k] = JSON.parse(JSON.stringify(wr[k])); });
    drafts[id] = d;
    msg = null;
    return d;
  }

  function wirelessClientsFor(state, wrId) {
    return state.links
      .filter((l) => l.wireless && (l.a.dev === wrId || l.b.dev === wrId))
      .map((l) => state.devices[l.a.dev === wrId ? l.b.dev : l.a.dev])
      .filter(Boolean);
  }

  function statusLines(wr, clients) {
    const lines = [];
    lines.push('[SYS] ' + wr.name + ' up · mode: ' + (wr.portMode === 'LAN' ? 'cascaded AP (uplink on LAN port)' : 'router (uplink on WAN port)'));
    lines.push('[WLAN] SSID "' + wr.ssid + '" ' + (wr.ssidBroadcast ? 'broadcasting' : 'hidden') + ' · security ' + wr.security);
    if (wr.macFilterEnabled) lines.push('[WLAN] MAC filter ENABLED (' + wr.macFilterMode + ') · ' + wr.macFilterList.length + ' entries');
    clients.forEach((cl) => {
      const lm = M.primaryIface(cl).mac;
      const blocked = M.macFilterBlocks(wr, lm);
      lines.push(blocked ? '[WLAN] ' + cl.name + ' (' + lm + ') REJECTED by MAC filter' : '[WLAN] ' + cl.name + ' (' + lm + ') associated');
    });
    if (wr.dhcpEnabled) lines.push('[DHCP] server enabled — answering DHCPDISCOVER with ' + wr.dhcpPoolStart + ' / gw ' + wr.lanIp + (wr.portMode === 'LAN' ? '  [!] conflicts with Core-Router DHCP' : ''));
    else lines.push('[DHCP] server disabled — DHCP requests bridged to wired LAN');
    return lines;
  }

  function renderGui(root, state, devId, api) {
    if (typeof devId === 'object' && !api) { api = devId; devId = 'wireless-router-2'; }
    const wr = state.devices[devId];
    if (!wr) { root.innerHTML = ''; return; }
    const d = drafts[devId] || loadDraft(devId, wr);
    const curTab = tabOfDev[devId] || 'setup';
    const clients = wirelessClientsFor(state, devId);
    const primaryClient = clients[0] || state.devices['laptop-wifi'];
    const lm = primaryClient ? M.primaryIface(primaryClient).mac : '00:1A:2B:30:00:99';
    const blocked = M.macFilterBlocks(Object.assign({}, wr, { macFilterEnabled: d.macFilterEnabled, macFilterMode: d.macFilterMode, macFilterList: d.macFilterList }), lm);

    const subTabs = [
      ['setup', T('wrTabSetup')],
      ['wireless', T('wrTabWireless')],
      ['security', T('wrTabSecurity')],
      ['mac', T('wrTabMac')],
      ['status', T('wrTabStatus')]
    ];

    let tabBody = '';
    if (curTab === 'setup') {
      tabBody = '<div class="sec"><h4>' + esc(T('wrSec1')) + '</h4>' +
        '<div class="row"><label>' + esc(T('wrCableIn')) + '</label><div class="v"><select data-f="portMode"><option value="LAN"' + (d.portMode === 'LAN' ? ' selected' : '') + '>' + esc(T('wrOptLan')) + '</option><option value="WAN"' + (d.portMode === 'WAN' ? ' selected' : '') + '>' + esc(T('wrOptWan')) + '</option></select></div></div>' +
        '<div class="row"><label>' + esc(T('wrLanIp')) + '</label><div class="v kv"><span>' + esc(wr.lanIp) + ' / ' + esc(wr.lanMask) + '</span></div></div></div>' +
        '<div class="sec"><h4>' + esc(T('wrSec2')) + '</h4>' +
        '<div class="row"><label>' + esc(T('wrDhcpSrv')) + '</label><div class="v"><label><input type="radio" name="dh" data-f="dhcpEnabled" value="1"' + (d.dhcpEnabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label><label><input type="radio" name="dh" data-f="dhcpEnabled" value="0"' + (!d.dhcpEnabled ? ' checked' : '') + '> ' + esc(T('wrDisabled')) + '</label></div></div>' +
        '<div class="row"><label>' + esc(T('wrPoolStart')) + '</label><div class="v"><input type="text" data-f="dhcpPoolStart" value="' + esc(d.dhcpPoolStart) + '" size="14"> <span class="kv">gw ' + esc(wr.lanIp) + '</span></div></div></div>';
    } else if (curTab === 'wireless') {
      tabBody = '<div class="sec"><h4>' + esc(T('wrSec3')) + '</h4>' +
        '<div class="row"><label>' + esc(T('wrSsid')) + '</label><div class="v"><input type="text" data-f="ssid" value="' + esc(d.ssid) + '"></div></div>' +
        '<div class="row"><label>' + esc(T('wrBroadcast')) + '</label><div class="v"><label><input type="checkbox" data-f="ssidBroadcast"' + (d.ssidBroadcast ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div></div>';
    } else if (curTab === 'security') {
      tabBody = '<div class="sec"><h4>' + esc(T('wrSecurity')) + '</h4>' +
        '<div class="row"><label>' + esc(T('wrSecurity')) + '</label><div class="v"><select data-f="security">' + ['Open', 'WPA2-PSK', 'WPA3'].map((s) => '<option' + (d.security === s ? ' selected' : '') + '>' + s + '</option>').join('') + '</select></div></div>' +
        '<div class="row"><label>' + esc(T('wrPassphrase')) + '</label><div class="v"><input type="text" data-f="passphrase" value="' + esc(d.passphrase) + '" size="18"></div></div></div>';
    } else if (curTab === 'mac') {
      tabBody = '<div class="sec"><h4>' + esc(T('wrSec4')) + '</h4>' +
        '<div class="row"><label>' + esc(T('wrMacFilter')) + '</label><div class="v"><label><input type="checkbox" data-f="macFilterEnabled"' + (d.macFilterEnabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>' + esc(T('wrFilterRule')) + '</label><div class="v"><select data-f="macFilterMode"><option value="permit"' + (d.macFilterMode === 'permit' ? ' selected' : '') + '>' + esc(T('wrPermit')) + '</option><option value="prevent"' + (d.macFilterMode === 'prevent' ? ' selected' : '') + '>' + esc(T('wrPrevent')) + '</option></select></div></div>' +
        '<div class="macs">' + (d.macFilterList.length ? d.macFilterList.map((m, i) => '<span class="mac">' + esc(m) + '<button data-rm="' + i + '" title="remove">' + NS.icons.svg('clear', 11) + '</button></span>').join('') : '<span class="kv" style="color:var(--mut)">(empty)</span>') + '</div>' +
        '<div class="row"><label>' + esc(T('wrAddMac')) + '</label><div class="v"><input type="text" id="wg-mac" placeholder="00:1A:2B:30:00:99" size="18"><button class="btn sm" id="wg-addmac">' + esc(T('wrAddBtn')) + '</button><button class="btn sm" id="wg-addlaptop">' + esc(T('wrUseLaptop')) + '</button></div></div>' +
        '<div class="kv" style="margin-top:4px"><div><span>' + esc(primaryClient ? primaryClient.name : 'Client') + ' (' + esc(lm) + ')</span><b style="color:' + (d.macFilterEnabled && blocked ? 'var(--bad)' : 'var(--ok)') + '">' + (d.macFilterEnabled && blocked ? 'BLOCKED' : 'ALLOWED') + '</b></div></div></div>';
    } else {
      const lines = statusLines(wr, clients);
      tabBody = '<div class="sec"><h4>' + esc(T('wrStatusTitle')) + '</h4><div class="kv">' + lines.map((l) => '<div style="display:block;color:' + (/REJECTED|conflicts/.test(l) ? 'var(--warn)' : 'var(--txt)') + '">' + esc(l) + '</div>').join('') + '</div></div>' +
        '<div class="sec"><h4>' + esc(T('wrIfacesTitle')) + '</h4><div class="kv">' + Object.keys(wr.interfaces).map((n) => '<div><span>' + n + '</span><span style="color:var(--txt)">' + wr.interfaces[n].mac + ' · ' + (wr.interfaces[n].adminUp ? 'up' : 'down') + '</span></div>').join('') + '</div></div>';
    }

    root.innerHTML = '<div class="gui" id="wgui">' +
      '<div class="bar"><span class="pill">' + NS.icons.svg('lock', 12) + '</span><div class="url">http://' + esc(wr.lanIp) + '/admin</div><span class="pill ' + (d.dhcpEnabled && d.portMode === 'LAN' ? 'warn' : 'ok') + '">' + (d.dhcpEnabled && d.portMode === 'LAN' ? 'DHCP on LAN!' : 'OK') + '</span></div>' +
      '<div class="wgui-tabs">' + subTabs.map((t) => '<button class="' + (t[0] === curTab ? 'on' : '') + '" data-wgt="' + t[0] + '">' + esc(t[1]) + '</button>').join('') + '</div>' +
      tabBody +
      (msg ? '<div class="formmsg ' + msg.cls + '">' + esc(msg.text) + '</div>' : '') +
      '<div class="sticky-save"><button class="btn primary" id="wg-save">' + esc(T('wrSave')) + '</button><button class="btn" id="wg-revert">' + esc(T('wrRevert')) + '</button><span class="kv" style="color:var(--mut)">' + esc(T('wrSaveNote')) + '</span></div></div>';

    root.querySelectorAll('[data-wgt]').forEach((b) => b.addEventListener('click', () => {
      tabOfDev[devId] = b.dataset.wgt; renderGui(root, state, devId, api);
    }));
    root.querySelectorAll('[data-f]').forEach((n) => {
      n.addEventListener('change', () => {
        const f = n.dataset.f;
        if (n.type === 'checkbox') d[f] = n.checked;
        else if (n.type === 'radio') d[f] = n.value === '1';
        else d[f] = n.value;
        msg = null; renderGui(root, state, devId, api);
      });
    });
    root.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { d.macFilterList.splice(+b.dataset.rm, 1); renderGui(root, state, devId, api); }));
    const addMac = (val) => {
      const m = U.normalizeMac(val);
      if (!m) msg = { cls: 'err', text: 'Invalid MAC address format (00:1A:2B:30:00:99).' };
      else if (d.macFilterList.map(U.normalizeMac).includes(m)) msg = { cls: 'err', text: m + ' is already in the list.' };
      else { d.macFilterList.push(m); msg = null; }
      renderGui(root, state, devId, api);
    };
    const am = root.querySelector('#wg-addmac');
    if (am) am.addEventListener('click', () => addMac(root.querySelector('#wg-mac').value));
    const gm = root.querySelector('#wg-mac');
    if (gm) gm.addEventListener('keydown', (e) => { if (e.key === 'Enter') addMac(e.target.value); });
    const al = root.querySelector('#wg-addlaptop');
    if (al) al.addEventListener('click', () => addMac(lm));
    root.querySelector('#wg-revert').addEventListener('click', () => { loadDraft(devId, wr); renderGui(root, state, devId, api); });
    root.querySelector('#wg-save').addEventListener('click', () => {
      if (!U.isValidIp(d.dhcpPoolStart)) { msg = { cls: 'err', text: 'DHCP pool start is not a valid IP address.' }; renderGui(root, state, devId, api); return; }
      FIELDS.forEach((k) => { wr[k] = JSON.parse(JSON.stringify(d[k])); });
      msg = { cls: 'ok', text: 'Settings saved and applied.' };
      api.onMutate();
      renderGui(root, state, devId, api);
    });
  }

  function renderConfig(root, state, devId, api) {
    const wr = state.devices[devId];
    if (!wr) { root.innerHTML = ''; return; }
    root.innerHTML = '<div class="gui" id="wrcfg">' +
      '<div class="sec"><h4>' + esc(T('cfgSettings')) + '</h4>' +
      '<div class="row"><label>' + esc(T('cfgDisplayName')) + '</label><div class="v"><input type="text" id="wrc-name" value="' + esc(wr.name) + '" size="16"><button class="btn sm primary" id="wrc-save">' + esc(T('cfgApply')) + '</button></div></div>' +
      '<div class="row"><label>' + esc(T('wrLanIp')) + '</label><div class="v"><input type="text" id="wrc-ip" value="' + esc(wr.lanIp) + '" size="14"><input type="text" id="wrc-mask" value="' + esc(wr.lanMask) + '" size="14"></div></div>' +
      '</div><div class="sec"><h4>' + esc(T('wrIfacesTitle')) + '</h4>' +
      Object.keys(wr.interfaces).map((n) => {
        const f = wr.interfaces[n];
        return '<div class="row"><label>' + esc(n) + '</label><div class="v"><label><input type="checkbox" data-wrif="' + esc(n) + '"' + (f.adminUp !== false ? ' checked' : '') + '> On</label> <span class="pill">' + esc(f.mac) + '</span></div></div>';
      }).join('') +
      '</div>' + (msg ? '<div class="formmsg ' + msg.cls + '">' + esc(msg.text) + '</div>' : '') + '</div>';

    root.querySelector('#wrc-save').addEventListener('click', () => {
      const nm = root.querySelector('#wrc-name').value.trim();
      const ip = root.querySelector('#wrc-ip').value.trim(), mk = root.querySelector('#wrc-mask').value.trim();
      if (!nm || !U.isValidIp(ip) || !U.isValidMask(mk)) { msg = { cls: 'err', text: 'Invalid Name / IP / Mask.' }; renderConfig(root, state, devId, api); return; }
      wr.name = nm; wr.lanIp = ip; wr.lanMask = mk;
      msg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderConfig(root, state, devId, api);
    });
    root.querySelectorAll('[data-wrif]').forEach((cb) => cb.addEventListener('change', () => {
      wr.interfaces[cb.dataset.wrif].adminUp = cb.checked;
      msg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderConfig(root, state, devId, api);
    }));
  }

  function renderStatus(root, state, devId) {
    devId = devId || 'wireless-router-2';
    const wr = state.devices[devId];
    if (!wr) { root.innerHTML = ''; return; }
    const clients = wirelessClientsFor(state, devId);
    const lines = statusLines(wr, clients);
    root.innerHTML = '<div class="gui"><div class="sec"><h4>' + esc(T('wrStatusTitle')) + '</h4><div class="kv">' + lines.map((l) => '<div style="display:block;color:' + (/REJECTED|conflicts/.test(l) ? 'var(--warn)' : 'var(--txt)') + '">' + esc(l) + '</div>').join('') + '</div></div>' +
      '<div class="sec"><h4>' + esc(T('wrIfacesTitle')) + '</h4><div class="kv">' + Object.keys(wr.interfaces).map((n) => '<div><span>' + n + '</span><span style="color:var(--txt)">' + wr.interfaces[n].mac + ' · ' + (wr.interfaces[n].adminUp ? 'up' : 'down') + '</span></div>').join('') + '</div></div></div>';
  }

  NS.wirelessGui = {
    renderGui,
    renderConfig,
    renderStatus,
    resetDraft() { Object.keys(drafts).forEach((k) => delete drafts[k]); Object.keys(tabOfDev).forEach((k) => delete tabOfDev[k]); msg = null; }
  };
})(window.NetSim);
