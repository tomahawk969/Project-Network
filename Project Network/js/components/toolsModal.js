/* Extra Network Tools Modal — window.NetSim.toolsModal */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  function cidrToMask(c) {
    c = Math.max(0, Math.min(32, Number(c)));
    return U.intToIp(c === 0 ? 0 : (0xffffffff << (32 - c)) >>> 0);
  }
  function ipBin(ip) {
    return ip.split('.').map((o) => Number(o).toString(2).padStart(8, '0')).join('.');
  }
  function ipClass(ip) {
    const f = Number(ip.split('.')[0]);
    if (f < 128) return 'A';
    if (f < 192) return 'B';
    if (f < 224) return 'C';
    if (f < 240) return 'D (Multicast)';
    return 'E';
  }
  function calcSubnet(ip, cidr) {
    const mask = cidrToMask(cidr);
    const ipN = U.ipToInt(ip), maskN = U.ipToInt(mask);
    const netN = (ipN & maskN) >>> 0;
    const wildN = (~maskN) >>> 0;
    const bcastN = (netN | wildN) >>> 0;
    const total = Math.pow(2, 32 - cidr);
    const usable = cidr >= 31 ? (cidr === 32 ? 1 : 2) : Math.max(0, total - 2);
    const first = cidr >= 31 ? U.intToIp(netN) : U.intToIp((netN + 1) >>> 0);
    const last = cidr >= 31 ? U.intToIp(bcastN) : U.intToIp((bcastN - 1) >>> 0);
    return {
      net: U.intToIp(netN), bcast: U.intToIp(bcastN), first, last,
      usable: usable.toLocaleString(), mask, wildcard: U.intToIp(wildN),
      cls: ipClass(ip), binIp: ipBin(ip), binMask: ipBin(mask)
    };
  }

  function create(root, api) {
    let open = false, tab = 'calc', calcIp = '192.168.10.10', calcCidr = 24, slMsg = null;

    function show(initialTab) {
      if (initialTab) tab = initialTab;
      open = true; slMsg = null;
      render();
    }
    function hide() { open = false; root.innerHTML = ''; }

    function render() {
      if (!open) return;
      const tabs = [
        ['calc', 'calc', T('tabCalc')],
        ['table', 'table', T('tabTable')],
        ['capture', 'log', T('tabCapture')],
        ['saveload', 'download', T('tabSaveLoad')]
      ];
      root.innerHTML = '<div class="modal-backdrop" id="tm-bg">' +
        '<div class="modal-card" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><span>' + I.svg('wrench', 16) + ' <b>' + esc(T('toolsTitle')) + '</b></span><button class="btn sm" id="tm-close">' + I.svg('clear', 14) + '</button></div>' +
        '<div class="tabs">' + tabs.map((x) => '<div class="tab ' + (tab === x[0] ? 'on' : '') + '" data-t="' + x[0] + '">' + I.svg(x[1], 13) + ' ' + esc(x[2]) + '</div>').join('') + '</div>' +
        '<div class="modal-body" id="tm-body"></div>' +
        '</div></div>';
      root.querySelector('#tm-bg').addEventListener('click', (e) => { if (e.target.id === 'tm-bg') hide(); });
      root.querySelector('#tm-close').addEventListener('click', hide);
      root.querySelectorAll('.tab').forEach((el) => el.addEventListener('click', () => { tab = el.dataset.t; slMsg = null; render(); }));
      paintBody();
    }

    function paintBody() {
      const box = root.querySelector('#tm-body');
      if (!box) return;
      if (tab === 'calc') return paintCalc(box);
      if (tab === 'table') return paintTable(box);
      if (tab === 'capture') return paintCapture(box);
      paintSaveLoad(box);
    }

    function paintCalc(box) {
      const valid = U.isValidIp(calcIp);
      const r = valid ? calcSubnet(calcIp, calcCidr) : null;
      box.innerHTML = '<div class="calc-ctrl">' +
        '<label>' + esc(T('calcIp')) + '<input type="text" id="sc-ip" value="' + esc(calcIp) + '" size="16"></label>' +
        '<label>' + esc(T('calcMask')) + ' <span class="pill">/' + calcCidr + '</span><input type="range" id="sc-cidr" min="1" max="32" value="' + calcCidr + '"></label>' +
        '</div>' +
        (r ? '<div class="kv calc-res">' +
          '<div><span>' + esc(T('calcNet')) + '</span><b>' + r.net + '/' + calcCidr + '</b></div>' +
          '<div><span>' + esc(T('calcBcast')) + '</span><b>' + r.bcast + '</b></div>' +
          '<div><span>' + esc(T('calcFirst')) + '</span><b>' + r.first + '</b></div>' +
          '<div><span>' + esc(T('calcLast')) + '</span><b>' + r.last + '</b></div>' +
          '<div><span>' + esc(T('calcHosts')) + '</span><b style="color:var(--ok)">' + r.usable + '</b></div>' +
          '<div><span>' + esc(T('calcSubmask')) + '</span><b>' + r.mask + '</b></div>' +
          '<div><span>' + esc(T('calcWild')) + '</span><b>' + r.wildcard + '</b></div>' +
          '<div><span>' + esc(T('calcClass')) + '</span><b>' + r.cls + '</b></div>' +
          '<div><span>' + esc(T('calcBinIp')) + '</span><code>' + r.binIp + '</code></div>' +
          '<div><span>' + esc(T('calcBinMask')) + '</span><code>' + r.binMask + '</code></div>' +
          '</div>' : '<div class="formmsg err">Invalid IPv4 address</div>');
      box.querySelector('#sc-ip').addEventListener('input', (e) => { calcIp = e.target.value.trim(); if (U.isValidIp(calcIp)) paintCalc(box); });
      box.querySelector('#sc-cidr').addEventListener('input', (e) => { calcCidr = +e.target.value; paintCalc(box); });
    }

    function paintTable(box) {
      const st = api.getState();
      const devs = Object.values(st.devices);
      box.innerHTML = '<table class="ntbl"><thead><tr><th>' + esc(T('tblDev')) + '</th><th>' + esc(T('tblType')) + '</th><th>' + esc(T('tblIfaces')) + '</th><th>' + esc(T('tblIp')) + '</th><th>' + esc(T('tblGw')) + '</th><th>' + esc(T('tblAction')) + '</th></tr></thead><tbody>' +
        devs.map((d) => {
          const ifs = Object.values(d.interfaces || {});
          let ip = '—', gw = '—';
          if (d.primary && d.interfaces[d.primary]) {
            const f = d.interfaces[d.primary];
            ip = f.ip ? f.ip + '/' + U.maskToCidr(f.mask || '0.0.0.0') : '0.0.0.0';
            gw = f.gateway || '—';
          } else if (d.type === 'wireless-router') {
            ip = d.lanIp + '/' + U.maskToCidr(d.lanMask);
            gw = d.portMode + (d.dhcpEnabled ? ' · DHCP ON' : '');
          } else if (d.type === 'cisco-router') {
            const up = ifs.filter((x) => x.ip).map((x) => x.name.replace('FastEthernet', 'Fa') + ':' + x.ip);
            ip = up.join(', ') || 'unassigned';
          } else {
            ip = 'VLAN ' + Object.keys(d.vlans || {}).filter((v) => v !== '1').join(',');
          }
          return '<tr><td><b>' + esc(d.name) + '</b></td><td>' + esc(d.subtitle) + '</td><td>' + ifs.length + '</td><td class="mono">' + esc(ip) + '</td><td class="mono">' + esc(gw) + '</td><td><button class="btn sm" data-open="' + esc(d.id) + '">' + esc(T('tblOpen')) + '</button></td></tr>';
        }).join('') + '</tbody></table>';
      box.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { api.onSelectDevice(b.dataset.open); hide(); }));
    }

    function paintCapture(box) {
      const logs = api.getLogs();
      box.innerHTML = '<div style="display:flex;justify-content:flex-end;margin-bottom:8px"><button class="btn sm" id="cap-clear">' + I.svg('trash', 13) + ' ' + esc(T('capClear')) + '</button></div>' +
        (logs.length ? '<table class="ntbl"><thead><tr><th>#</th><th>' + esc(T('capTime')) + '</th><th>' + esc(T('capFlow')) + '</th><th>' + esc(T('capProto')) + '</th><th>' + esc(T('capResult')) + '</th><th>' + esc(T('capDetail')) + '</th><th></th></tr></thead><tbody>' +
          logs.slice().reverse().map((l) => '<tr><td>' + l.num + '</td><td class="mono">' + esc(l.time) + '</td><td>' + esc(l.srcName) + ' → ' + esc(l.dst) + '</td><td><span class="pill">' + esc(l.proto) + '</span></td><td><span class="pill ' + (l.ok ? 'ok' : 'bad') + '">' + (l.ok ? 'OK' : 'DROP L' + l.layer) + '</span></td><td>' + esc(l.detail) + '</td><td><button class="btn sm" data-rep="' + l.num + '">' + I.svg('play', 12) + ' ' + esc(T('capReplay')) + '</button></td></tr>').join('') +
          '</tbody></table>' : '<div class="empty">' + esc(T('capEmpty')) + '</div>');
      box.querySelector('#cap-clear').addEventListener('click', () => { api.onClearLogs(); paintCapture(box); });
      box.querySelectorAll('[data-rep]').forEach((b) => b.addEventListener('click', () => { api.onReplayLog(+b.dataset.rep); hide(); }));
    }

    function paintSaveLoad(box) {
      box.innerHTML = '<p style="color:var(--dim);margin-top:0">' + esc(T('slDesc')) + '</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
        '<button class="btn primary" id="sl-exp">' + I.svg('download', 14) + ' ' + esc(T('slExport')) + '</button>' +
        '<label class="btn" style="cursor:pointer">' + I.svg('upload', 14) + ' ' + esc(T('slImport')) + '<input type="file" id="sl-imp" accept=".json,application/json" style="display:none"></label>' +
        '</div>' +
        '<h4 style="margin:8px 0 6px;color:var(--sky);font-size:12px;text-transform:uppercase">' + esc(T('slPresets')) + '</h4>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
        '<button class="btn" id="sl-branch">' + esc(T('slLoadBranch')) + '</button>' +
        '<button class="btn" id="sl-vtp">' + esc(T('slLoadVtp')) + '</button>' +
        '<button class="btn" id="sl-gw">' + esc(T('slLoadGateway')) + '</button>' +
        '<button class="btn" id="sl-l3sw">' + esc(T('slLoadL3Sw')) + '</button>' +
        '<button class="btn" id="sl-blank">' + esc(T('slLoadBlank')) + '</button>' +
        '</div>' +
        (slMsg ? '<div class="formmsg ' + slMsg.cls + '" style="margin:10px 0 0">' + esc(slMsg.text) + '</div>' : '');
      box.querySelector('#sl-exp').addEventListener('click', () => {
        const blob = new Blob([M.exportState(api.getState())], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'netsim-lab.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      box.querySelector('#sl-imp').addEventListener('change', (e) => {
        const f = e.target.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            const st = M.importState(r.result);
            api.onImportState(st);
            slMsg = { cls: 'ok', text: T('slSuccess') };
          } catch (err) { slMsg = { cls: 'err', text: T('slError') }; }
          paintSaveLoad(box);
        };
        r.readAsText(f);
      });
      box.querySelector('#sl-branch').addEventListener('click', () => { api.onLoadBranch(); hide(); });
      box.querySelector('#sl-vtp').addEventListener('click', () => { api.onImportState(M.createVtpPortSecLab()); hide(); });
      box.querySelector('#sl-gw').addEventListener('click', () => { api.onImportState(M.createRouterGatewayLab()); hide(); });
      box.querySelector('#sl-l3sw').addEventListener('click', () => { api.onImportState(M.createL3SwitchLab()); hide(); });
      box.querySelector('#sl-blank').addEventListener('click', () => { api.onLoadBlank(); hide(); });
    }

    return { show, hide, refresh: () => { if (open) render(); }, isOpen: () => open };
  }
  NS.toolsModal = { create };
})(window.NetSim);
