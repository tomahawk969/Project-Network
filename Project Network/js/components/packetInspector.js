/* Packet inspector + step debugger (collapsible bottom drawer body) — window.NetSim.inspector */
window.NetSim = window.NetSim || {};
(function (NS) {
  const I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  function create(root, api) {
    let result = null, cur = 0, playing = false, proto = 'ICMP', state = null, expanded = false, showOsi = true;
    let srcSel, dstSel, custom;

    function buildShell() {
      const keepSrc = srcSel ? srcSel.value : '';
      const keepDst = dstSel ? dstSel.value : '';
      const keepCustom = custom ? custom.value : '';
      const keepSpeed = root.querySelector('#ti-speed') ? root.querySelector('#ti-speed').value : '1';
      root.innerHTML = '' +
        '<div class="ctrl drawer-bar">' +
        '<span class="drawer-title">' + I.svg('layers', 13) + ' <b>' + esc(T('panelInspector')) + '</b></span>' +
        '<label>' + esc(T('srcLabel')) + '</label><select id="ti-src"></select>' +
        '<div class="seg" id="ti-proto">' +
        '<button data-p="ICMP">' + esc(T('pPing')) + '</button>' +
        '<button data-p="DHCP">' + esc(T('pDhcp')) + '</button>' +
        '<button data-p="HTTP">' + esc(T('pHttp')) + '</button>' +
        '<button data-p="SQL">' + esc(T('pSql')) + '</button></div>' +
        '<span id="ti-dstwrap"><label>' + esc(T('dstLabel')) + '</label> <select id="ti-dst"></select> <input id="ti-custom" type="text" placeholder="x.x.x.x" size="12" style="display:none"></span>' +
        '<button class="btn sm primary" id="ti-send">' + I.svg('send', 13) + ' ' + esc(T('btnSend')) + '</button>' +
        '<span class="spacer"></span>' +
        '<span class="pill" id="ti-mini">' + esc(T('noTrace')) + '</span>' +
        '<button class="btn sm" id="ti-toggle" title="Toggle OSI Drawer">' + I.svg(expanded ? 'chevronDown' : 'chevronUp', 14) + '</button>' +
        '</div>' +
        '<div class="drawer-content" id="ti-body">' +
        '<div class="ctrl"><span class="pill">' + esc(T('stepDebugger')) + '</span>' +
        '<button class="btn sm" id="ti-prev">' + I.svg('prev', 13) + '</button>' +
        '<button class="btn sm" id="ti-play">' + I.svg(playing ? 'pause' : 'play', 13) + ' <span>' + esc(T(playing ? 'pause' : 'play')) + '</span></button>' +
        '<button class="btn sm" id="ti-next">' + I.svg('next', 13) + '</button>' +
        '<button class="btn sm" id="ti-replay">' + I.svg('reset', 13) + ' ' + esc(T('replay')) + '</button>' +
        '<label>' + esc(T('speedLabel')) + '</label><select id="ti-speed"><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>' +
        '<span class="pill" id="ti-count">' + esc(T('noTrace')) + '</span></div>' +
        '<div id="ti-result"></div><div class="insp-grid"><div class="hops" id="ti-hops"></div><div class="osi" id="ti-osi"></div></div>' +
        '</div>';
      srcSel = root.querySelector('#ti-src');
      dstSel = root.querySelector('#ti-dst');
      custom = root.querySelector('#ti-custom');
      root.querySelector('#ti-speed').value = keepSpeed;

      root.querySelector('#ti-proto').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; proto = b.dataset.p; syncProto(); });
      dstSel.addEventListener('change', syncProto);
      root.querySelector('#ti-send').addEventListener('click', () => api.onSend(getParams()));
      root.querySelector('#ti-toggle').addEventListener('click', () => api.onToggleDrawer && api.onToggleDrawer());
      root.querySelector('#ti-play').addEventListener('click', () => (playing ? api.onPause() : api.onPlay()));
      root.querySelector('#ti-prev').addEventListener('click', () => api.onPrev());
      root.querySelector('#ti-next').addEventListener('click', () => api.onNext());
      root.querySelector('#ti-replay').addEventListener('click', () => api.onReplay());
      root.querySelector('#ti-speed').addEventListener('change', (e) => api.onSpeed(+e.target.value));
      root.querySelector('#ti-hops').addEventListener('click', (e) => { const h = e.target.closest('.hop'); if (h && !h.classList.contains('pending')) api.onSelectHop(+h.dataset.i); });
      if (state) refresh(state, keepSrc, keepDst, keepCustom);
      renderResult();
    }

    function setExpanded(exp) {
      expanded = !!exp;
      const b = root.querySelector('#ti-toggle');
      if (b) b.innerHTML = I.svg(expanded ? 'chevronDown' : 'chevronUp', 14);
    }

    function refresh(st, keepSrc, keepDst, keepCustom) {
      state = st;
      keepSrc = keepSrc != null ? keepSrc : srcSel.value;
      keepDst = keepDst != null ? keepDst : dstSel.value;
      if (keepCustom != null) custom.value = keepCustom;
      const srcs = Object.values(st.devices).filter((d) => d.type === 'windows' || d.type === 'linux-server' || d.type === 'pt-server' || d.type === 'cisco-router' || (d.type === 'cisco-l3switch' && d.ipRouting));
      srcSel.innerHTML = srcs.map((d) => '<option value="' + d.id + '">' + esc(d.name) + '</option>').join('');
      const opts = [], seenIp = new Set();
      const add = (label, ip) => { if (ip && ip !== '0.0.0.0' && !seenIp.has(ip)) { seenIp.add(ip); opts.push([label + ' (' + ip + ')', ip]); } };
      Object.values(st.devices).filter((d) => d.type === 'linux-server' || d.type === 'pt-server').forEach((d) => add(d.name, d.interfaces[d.primary].ip));
      Object.values(st.devices).filter((d) => d.type === 'windows').forEach((d) => add(d.name, d.interfaces[d.primary].ip));
      Object.values(st.devices).filter((d) => d.type === 'cisco-router' || d.type === 'cisco-l3switch').forEach((d) => Object.values(d.interfaces).forEach((f) => { if (f.ip) add(d.name + ' ' + f.name.replace('FastEthernet', 'Fa'), f.ip); }));
      Object.values(st.devices).filter((d) => d.type === 'wireless-router').forEach((d) => add(d.name + ' LAN', d.lanIp));
      dstSel.innerHTML = opts.map((o) => '<option value="' + o[1] + '">' + esc(o[0]) + '</option>').join('') + '<option value="__custom">' + esc(T('customIpOpt')) + '</option>';
      if (keepSrc && st.devices[keepSrc]) srcSel.value = keepSrc;
      if (keepDst && [...dstSel.options].some((o) => o.value === keepDst)) dstSel.value = keepDst;
      syncProto();
    }
    function syncProto() {
      root.querySelector('#ti-dstwrap').style.display = proto === 'DHCP' ? 'none' : '';
      custom.style.display = dstSel.value === '__custom' ? '' : 'none';
      [...root.querySelector('#ti-proto').children].forEach((b) => b.classList.toggle('on', b.dataset.p === proto));
    }
    function getParams() {
      let dst = dstSel.value === '__custom' ? custom.value.trim() : dstSel.value;
      if (['HTTP', 'SQL'].includes(proto) && !dst) dst = '192.168.50.10';
      return { srcId: srcSel.value, protocol: proto, dstIp: proto === 'DHCP' ? '255.255.255.255' : dst };
    }
    function setParams(p) {
      if (p.srcId && state && state.devices[p.srcId]) srcSel.value = p.srcId;
      if (p.protocol) proto = p.protocol;
      if (p.dstIp && p.protocol !== 'DHCP') {
        if ([...dstSel.options].some((o) => o.value === p.dstIp)) dstSel.value = p.dstIp;
        else { dstSel.value = '__custom'; custom.value = p.dstIp; }
      }
      syncProto();
    }

    function renderResult() {
      const box = root.querySelector('#ti-result');
      const mini = root.querySelector('#ti-mini');
      if (!result || !state) {
        box.innerHTML = '';
        root.querySelector('#ti-hops').innerHTML = '<div class="empty">' + esc(T('emptyTrace')) + '</div>';
        root.querySelector('#ti-osi').innerHTML = '';
        root.querySelector('#ti-count').textContent = T('noTrace');
        if (mini) { mini.className = 'pill'; mini.textContent = T('noTrace'); }
        return;
      }
      const r = result;
      const srcName = state.devices[r.srcId] ? state.devices[r.srcId].name : r.srcId;
      const failName = r.failedDeviceId && state.devices[r.failedDeviceId] ? state.devices[r.failedDeviceId].name : r.failedDeviceId;
      if (mini) {
        mini.className = 'pill ' + (r.success ? 'ok' : 'bad');
        mini.textContent = r.success ? r.protocol + ' OK (' + r.hops.length + ')' : 'DROP L' + r.failedLayer + ' · ' + (failName || '?');
      }
      const liveReason = r.dropKey ? ((r.returnPath ? T('dropReturnPrefix') : '') + T(r.dropKey, r.dropVars)) : r.dropReason;
      box.innerHTML = r.success
        ? '<div class="result ok">' + I.svg('check', 18) + '<div><b>' + esc(T('deliveredTitle')) + '</b> — ' + esc(r.protocol === 'DHCP' ? T('deliveredDhcpMsg', { proto: r.protocol, src: srcName, ip: (r.dhcpOffer && r.dhcpOffer.ip) || '—', hops: r.hops.length }) : T('deliveredMsg', { proto: r.protocol, src: srcName, dst: r.dstIp + (r.dstPort ? ':' + r.dstPort : ''), hops: r.hops.length })) + '</div></div>'
        : '<div class="result bad">' + I.svg('x', 18) + '<div><b>' + esc(T('droppedTitle', { dev: failName || '?', layer: r.failedLayer })) + '</b><br>' + esc(liveReason) + '</div></div>';
      renderHops(); renderOsi();
    }
    function renderHops() {
      const box = root.querySelector('#ti-hops');
      box.innerHTML = result.hops.map((h, i) => {
        const d = state.devices[h.deviceId];
        return '<div class="hop ' + (i === cur ? 'cur ' : '') + (h.status === 'drop' ? 'drop ' : '') + (i > cur ? 'pending ' : '') + (h.dir === 'ret' ? 'ret' : '') + '" data-i="' + i + '"><div class="n">' + (i + 1) + '</div><div><div class="t"><b>' + esc(d ? d.name : h.deviceId) + '</b></div><div class="s">' + esc(h.summary) + '</div></div></div>';
      }).join('');
      const c = box.querySelector('.cur'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' });
      root.querySelector('#ti-count').textContent = T('hopCount', { c: Math.min(cur + 1, result.hops.length), n: result.hops.length });
    }
    function renderOsi() {
      const h = result.hops[cur], box = root.querySelector('#ti-osi');
      if (!h) { box.innerHTML = ''; return; }
      const d = state.devices[h.deviceId];
      const devName = d ? d.name : h.deviceId;
      const isDrop = h.status === 'drop';
      const storyText = isDrop
        ? (T('storyDropAt', { dev: devName, layer: h.failedLayer }) + ' ' + (h.dropKey ? T(h.dropKey, h.dropVars) : h.summary))
        : (h.storyKey ? T(h.storyKey, h.storyVars) : h.summary);
      const LAYERS = [[4, T('l4Name'), 'l4'], [3, T('l3Name'), 'l3'], [2, T('l2Name'), 'l2'], [1, T('l1Name'), 'l1']];
      box.innerHTML =
        '<div class="step-story ' + (isDrop ? 'drop' : 'ok') + '" id="ti-story">' +
        '<div class="st-hdr"><span class="pill ' + (isDrop ? 'bad' : 'ok') + '">' + esc(T('stepLabel', { c: cur + 1, n: result.hops.length })) + '</span>' +
        '<b>' + esc(devName) + '</b> <span class="st-dir">' + esc(T(h.dir === 'ret' ? 'returnPath' : 'forwardPath')) + '</span>' +
        '<button class="btn sm" id="ti-osi-toggle" style="margin-left:auto">' + esc(T(showOsi ? 'hideOsiDetails' : 'showOsiDetails')) + '</button></div>' +
        '<p class="st-txt">' + esc(storyText) + '</p>' +
        '</div>' +
        (showOsi ? LAYERS.map((L) => {
          const o = h.osi[L[2]];
          const badge = o.state === 'fail' ? T('dropBadge') : o.state === 'ok' ? T('passBadge') : T('idleBadge');
          return '<div class="lay ' + o.state + '"><b>' + esc(L[1]) + '<span>' + esc(badge) + '</span></b><p>' + esc(o.text) + '</p></div>';
        }).join('') : '');
      const tb = box.querySelector('#ti-osi-toggle');
      if (tb) tb.addEventListener('click', () => { showOsi = !showOsi; renderOsi(); });
    }
    function setResult(r, idx) { result = r; cur = idx || 0; renderResult(); }
    function setCurrent(i) { cur = i; if (result) { renderHops(); renderOsi(); } }
    function setPlaying(p) { playing = p; const b = root.querySelector('#ti-play'); if (b) b.innerHTML = I.svg(p ? 'pause' : 'play', 13) + ' <span>' + esc(T(p ? 'pause' : 'play')) + '</span>'; }
    function setBeginnerMode(isBeg) {
      showOsi = !isBeg;
      if (isBeg && (proto === 'HTTP' || proto === 'SQL')) proto = 'ICMP';
      syncProto();
      if (result) renderOsi();
    }

    buildShell();
    return { refresh, getParams, setParams, setResult, setCurrent, setPlaying, setExpanded, setBeginnerMode, rerenderStatic: buildShell, getSpeed: () => +root.querySelector('#ti-speed').value };
  }
  NS.inspector = { create };
})(window.NetSim);
