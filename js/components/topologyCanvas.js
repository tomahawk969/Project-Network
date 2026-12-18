/* Authentic Cisco Packet Tracer Topology Canvas (Artwork, Pan/Zoom, Hover Inspector, VLAN Overlay) — window.NetSim.topology */
window.NetSim = window.NetSim || {};
(function (NS) {
  const SVGNS = 'http://www.w3.org/2000/svg';
  const POS = {
    'pc-1': { x: 130, y: 100 }, 'pc-2': { x: 130, y: 265 }, 'laptop-wifi': { x: 130, y: 435 },
    'switch-1': { x: 360, y: 100 }, 'switch-2': { x: 540, y: 265 }, 'wireless-router-2': { x: 360, y: 435 },
    'core-router': { x: 790, y: 265 }, 'linux-server': { x: 910, y: 435 }
  };
  const ICON_R = 28;
  const BASE_W = 1040, BASE_H = 540;
  const PCOL = { ICMP: '#10b981', HTTP: '#0ea5e9', SQL: '#f59e0b', DHCP: '#8b5cf6', ARP: '#ec4899' };

  function el(name, attrs, parent) {
    const e = document.createElementNS(SVGNS, name);
    Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(e);
    return e;
  }
  const short = (n) => n.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi');
  const T = (k, v) => (NS.i18n ? NS.i18n.t(k, v) : k);

  function create(container, opts) {
    opts = opts || {};
    const svg = el('svg', { viewBox: '0 0 ' + BASE_W + ' ' + BASE_H, preserveAspectRatio: 'xMidYMid meet' });
    container.appendChild(svg);
    const gZones = el('g', { style: 'display:none' }, svg);
    const gLinks = el('g', {}, svg);
    const gVlan = el('g', {}, svg);
    const gNodes = el('g', {}, svg);
    const gNotes = el('g', {}, svg);
    const gOver = el('g', {}, svg);

    const zoneDefs = [
      ['zoneClient', 24, 24, 210, 490],
      ['zoneAccess', 254, 24, 396, 490],
      ['zoneCore', 670, 24, 346, 490]
    ];
    const zoneTexts = [];
    zoneDefs.forEach((z) => {
      const g = el('g', { class: 'zone' }, gZones);
      el('rect', { x: z[1], y: z[2], width: z[3], height: z[4], rx: 12 }, g);
      const t = el('text', { x: z[1] + 12, y: z[2] + 18 }, g);
      t.textContent = T(z[0]);
      zoneTexts.push({ key: z[0], el: t });
    });

    const previewLine = el('line', { class: 'cable-preview', style: 'display:none' }, gOver);

    const linkEls = {}, nodeEls = {}, noteEls = {}, vlanBadges = {};
    let stateRef = null, statusRef = {}, selected = null, vlanOverlay = false, showZones = false;
    let mode = 'select', modeMeta = {};
    let pending = null;
    let portPicker = null, hoverTimer = null, tooltipEl = null;
    let panDrag = null;
    const vb = { x: 0, y: 0, w: BASE_W, h: BASE_H };
    const anim = { raf: 0, token: 0 };
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const VLAN_COLORS = { 1: '#94a3b8', 10: '#0ea5e9', 20: '#8b5cf6', 30: '#f59e0b', 40: '#ec4899', 50: '#10b981' };
    function vlanColor(v) { return VLAN_COLORS[v] || ('hsl(' + ((v * 57) % 360) + ',72%,52%)'); }

    function applyVb() {
      svg.setAttribute('viewBox', vb.x.toFixed(1) + ' ' + vb.y.toFixed(1) + ' ' + vb.w.toFixed(1) + ' ' + vb.h.toFixed(1));
      opts.onZoomChange && opts.onZoomChange(Math.round((BASE_W / vb.w) * 100));
    }
    function zoomAt(factor, cx, cy) {
      const newW = Math.max(BASE_W / 2.2, Math.min(BASE_W / 0.5, vb.w / factor));
      const newH = newW * (BASE_H / BASE_W);
      const p = (cx != null && cy != null) ? screenToSvg(cx, cy) : { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
      const rx = (p.x - vb.x) / vb.w, ry = (p.y - vb.y) / vb.h;
      vb.w = newW; vb.h = newH;
      vb.x = p.x - rx * vb.w; vb.y = p.y - ry * vb.h;
      applyVb();
    }
    function zoomIn() { zoomAt(1.2); }
    function zoomOut() { zoomAt(1 / 1.2); }
    function resetView() { vb.x = 0; vb.y = 0; vb.w = BASE_W; vb.h = BASE_H; applyVb(); }
    function fitToView() {
      const devs = stateRef ? Object.values(stateRef.devices) : [];
      if (!devs.length) { resetView(); return; }
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      devs.forEach((d) => { const p = devPos(d); minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); });
      const rect = container.getBoundingClientRect();
      const aspect = (rect.width > 40 && rect.height > 40) ? (rect.width / rect.height) : (BASE_W / BASE_H);
      const pad = (rect.width > 0 && rect.width <= 600) ? 55 : 110;
      const w = Math.max(420, maxX - minX + pad * 2);
      const h = Math.max(240, maxY - minY + pad * 2);
      if (w / h > aspect) { vb.w = w; vb.h = w / aspect; }
      else { vb.h = h; vb.w = h * aspect; }
      vb.x = (minX + maxX) / 2 - vb.w / 2;
      vb.y = (minY + maxY) / 2 - vb.h / 2;
      applyVb();
    }

    svg.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      zoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, ev.clientX, ev.clientY);
    }, { passive: false });

    function hideTooltip() {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      if (tooltipEl) { tooltipEl.remove(); tooltipEl = null; }
    }
    function showTooltip(devId, ev) {
      hideTooltip();
      if (!stateRef || !stateRef.devices[devId] || portPicker) return;
      const d = stateRef.devices[devId];
      const ifList = Object.values(d.interfaces || {});
      const maxRows = 10;
      const shownIfs = ifList.slice(0, maxRows);
      const rows = shownIfs.map((f) => {
        const stUp = f.adminUp !== false && !(f.portSecurity && f.portSecurity.errDisabled);
        let detail = '';
        if (f.kind === 'switchport') detail = f.vlanMode === 'trunk' ? 'TRUNK (' + (f.trunkAllowed || []).slice(0, 4).join(',') + ')' : 'VLAN ' + f.accessVlan + (f.portSecurity && f.portSecurity.enabled ? ' [PS]' : '');
        else if (d.type === 'wireless-router') detail = d.portMode + (f.name === 'LAN1' ? ' · ' + d.lanIp : '');
        else detail = f.ip ? f.ip + '/' + NS.ipUtils.maskToCidr(f.mask || '0.0.0.0') : (f.vlan ? 'VLAN ' + f.vlan : 'unassigned');
        return '<tr><td class="mono">' + esc(short(f.name)) + '</td><td class="' + (stUp ? 'tt-up' : 'tt-dn') + '">' + esc(stUp ? T('ttUp') : T('ttDown')) + '</td><td class="mono">' + esc(detail) + '</td><td class="mono">' + esc((f.mac || '').slice(-8)) + '</td></tr>';
      }).join('') + (ifList.length > maxRows ? '<tr><td colspan="4" class="mono" style="color:var(--dim)">(+ ' + (ifList.length - maxRows) + ' more ports)</td></tr>' : '');
      const elCard = document.createElement('div');
      elCard.className = 'topo-tooltip';
      elCard.innerHTML = '<div class="tt-hdr"><b>' + esc(d.name) + '</b> <span>' + esc(d.subtitle) + '</span></div>' +
        '<table><thead><tr><th>' + esc(T('ttPorts')) + '</th><th>' + esc(T('ttStatus')) + '</th><th>' + esc(d.type === 'cisco-switch' ? T('ttVlan') : T('ttIp')) + '</th><th>' + esc(T('ttMac')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>';
      const rect = container.getBoundingClientRect();
      const cx = (ev.clientX || rect.left + 100) - rect.left;
      const cy = (ev.clientY || rect.top + 100) - rect.top;
      elCard.style.left = Math.min(Math.max(8, rect.width - 335), Math.max(8, cx + 14)) + 'px';
      elCard.style.top = Math.min(Math.max(8, rect.height - 170), Math.max(8, cy + 14)) + 'px';
      container.appendChild(elCard);
      tooltipEl = elCard;
    }

    function devPos(d) {
      if (d.x != null && d.y != null) return { x: d.x, y: d.y };
      return POS[d.id] || { x: 520, y: 270 };
    }
    function screenToSvg(cx, cy) {
      const pt = svg.createSVGPoint();
      pt.x = cx; pt.y = cy;
      const ctm = svg.getScreenCTM();
      if (!ctm) return { x: 520, y: 270 };
      const p = pt.matrixTransform(ctm.inverse());
      return { x: p.x, y: p.y };
    }
    function geometry(pa, pb) {
      const dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.max(1, Math.hypot(dx, dy)), ux = dx / len, uy = dy / len;
      return { pa, pb, ux, uy, r: ICON_R, len };
    }

    function triPoints(cx, cy, ux, uy) {
      // small Cisco Packet Tracer directional triangle pointing toward peer
      const sz = 5.5, px = -uy, py = ux;
      const x1 = cx + ux * sz, y1 = cy + uy * sz;
      const x2 = cx - ux * sz * 0.7 + px * sz * 0.75, y2 = cy - uy * sz * 0.7 + py * sz * 0.75;
      const x3 = cx - ux * sz * 0.7 - px * sz * 0.75, y3 = cy - uy * sz * 0.7 - py * sz * 0.75;
      return x1.toFixed(1) + ',' + y1.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1) + ' ' + x3.toFixed(1) + ',' + y3.toFixed(1);
    }

    function positionLink(l, e) {
      const A = stateRef.devices[l.a.dev], B = stateRef.devices[l.b.dev];
      if (!A || !B) return;
      const g = geometry(devPos(A), devPos(B));
      e.line.setAttribute('x1', g.pa.x); e.line.setAttribute('y1', g.pa.y);
      e.line.setAttribute('x2', g.pb.x); e.line.setAttribute('y2', g.pb.y);
      e.hit.setAttribute('x1', g.pa.x); e.hit.setAttribute('y1', g.pa.y);
      e.hit.setAttribute('x2', g.pb.x); e.hit.setAttribute('y2', g.pb.y);
      const put = (sx, uxs, uys, led, pt) => {
        const lx = sx.x + uxs * (g.r + 12), ly = sx.y + uys * (g.r + 12);
        led.setAttribute('points', triPoints(lx, ly, uxs, uys));
        pt.setAttribute('x', sx.x + uxs * (g.r + 22) - uys * 11);
        pt.setAttribute('y', sx.y + uys * (g.r + 22) + uxs * 11 + 3);
      };
      put(g.pa, g.ux, g.uy, e.ledA, e.ptA);
      put(g.pb, -g.ux, -g.uy, e.ledB, e.ptB);
      if (e.wifi) {
        const mx = (g.pa.x + g.pb.x) / 2, my = (g.pa.y + g.pb.y) / 2;
        e.wifi.setAttribute('transform', 'translate(' + (mx - 8) + ',' + (my - 8) + ')');
      }
      if (vlanBadges[l.id]) {
        const mx = (g.pa.x + g.pb.x) / 2, my = (g.pa.y + g.pb.y) / 2;
        vlanBadges[l.id].setAttribute('transform', 'translate(' + mx + ',' + my + ')');
      }
    }

    function createLinkEl(l) {
      const grp = el('g', { 'data-link': l.id }, gLinks);
      const hit = el('line', { class: 'link-hit' }, grp);
      const line = el('line', { class: 'link' }, grp);
      const title = el('title', {}, grp);
      const ledA = el('polygon', { class: 'led up' }, grp);
      el('title', {}, ledA);
      const ledB = el('polygon', { class: 'led up' }, grp);
      el('title', {}, ledB);
      const ptA = el('text', { class: 'port', 'text-anchor': 'middle' }, grp); ptA.textContent = short(l.a.iface);
      const ptB = el('text', { class: 'port', 'text-anchor': 'middle' }, grp); ptB.textContent = short(l.b.iface);
      let wifi = null;
      if (l.wireless) {
        wifi = el('g', { style: 'color:#64748b;pointer-events:none' }, grp);
        wifi.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' + NS.icons.inner('wifi') + '</svg>';
      }
      grp.addEventListener('click', (ev) => {
        if (mode === 'delete') { ev.stopPropagation(); opts.onDeleteLink && opts.onDeleteLink(l.id); }
      });
      return { grp, hit, line, ledA, ledB, ptA, ptB, wifi, title };
    }

    function createNodeEl(d) {
      const p = devPos(d);
      const g = el('g', { class: 'node', transform: 'translate(' + p.x + ',' + p.y + ')', tabindex: 0, role: 'button', 'aria-label': d.name, 'data-id': d.id }, gNodes);
      el('circle', { class: 'halo', cx: 0, cy: 0, r: 32 }, g);
      const art = el('g', { class: 'art' }, g);
      art.innerHTML = NS.icons.deviceArtwork(d);
      const nm = el('text', { class: 'nm', x: 0, y: 34, 'text-anchor': 'middle' }, g);
      const ip = el('text', { class: 'ipb', x: 0, y: 47, 'text-anchor': 'middle' }, g);

      let drag = null;
      g.addEventListener('mouseenter', (ev) => {
        if (drag) return;
        hoverTimer = setTimeout(() => showTooltip(d.id, ev), 250);
      });
      g.addEventListener('mouseleave', () => hideTooltip());
      g.addEventListener('mousedown', (ev) => {
        hideTooltip();
        if (ev.button !== 0 || mode !== 'select') return;
        ev.stopPropagation();
        const sp = screenToSvg(ev.clientX, ev.clientY);
        const cur = devPos(stateRef.devices[d.id]);
        drag = { sx: sp.x, sy: sp.y, ox: cur.x, oy: cur.y, moved: false };
      });
      window.addEventListener('mousemove', (ev) => {
        if (!drag || !stateRef.devices[d.id]) { drag = null; return; }
        const sp = screenToSvg(ev.clientX, ev.clientY);
        const dx = sp.x - drag.sx, dy = sp.y - drag.sy;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (!drag.moved) return;
        const dev = stateRef.devices[d.id];
        dev.x = Math.round(drag.ox + dx);
        dev.y = Math.round(drag.oy + dy);
        g.setAttribute('transform', 'translate(' + dev.x + ',' + dev.y + ')');
        stateRef.links.forEach((l) => { if ((l.a.dev === d.id || l.b.dev === d.id) && linkEls[l.id]) positionLink(l, linkEls[l.id]); });
      });
      window.addEventListener('mouseup', () => {
        if (!drag) return;
        const wasMoved = drag.moved;
        drag = null;
        if (wasMoved) { opts.onMoved && opts.onMoved(d.id); }
      });

      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (drag && drag.moved) return;
        handleDeviceClick(d.id, ev);
      });
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleDeviceClick(d.id, e); }
      });
      return { g, ip, nm };
    }

    function createNoteEl(n) {
      const g = el('g', { class: 'canvas-note', transform: 'translate(' + n.x + ',' + n.y + ')', 'data-note': n.id }, gNotes);
      const rect = el('rect', { x: -4, y: -14, width: 120, height: 22, rx: 5 }, g);
      const txt = el('text', { x: 4, y: 1 }, g);
      let drag = null;
      g.addEventListener('mousedown', (ev) => {
        hideTooltip();
        if (ev.button !== 0 || mode !== 'select') return;
        ev.stopPropagation();
        const sp = screenToSvg(ev.clientX, ev.clientY);
        drag = { sx: sp.x, sy: sp.y, ox: n.x, oy: n.y, moved: false };
      });
      window.addEventListener('mousemove', (ev) => {
        if (!drag) return;
        const sp = screenToSvg(ev.clientX, ev.clientY);
        if (Math.hypot(sp.x - drag.sx, sp.y - drag.sy) > 4) drag.moved = true;
        if (!drag.moved) return;
        n.x = Math.round(drag.ox + sp.x - drag.sx);
        n.y = Math.round(drag.oy + sp.y - drag.sy);
        g.setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')');
      });
      window.addEventListener('mouseup', () => { if (drag) { const m = drag.moved; drag = null; if (m && opts.onMoved) opts.onMoved(); } });
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (mode === 'delete') { opts.onDeleteNote && opts.onDeleteNote(n.id); return; }
        if (mode === 'select') { opts.onEditNote && opts.onEditNote(n.id); }
      });
      return { g, rect, txt };
    }

    /* ---------- port picker popover ---------- */
    function closePortPicker() { if (portPicker) { portPicker.remove(); portPicker = null; } }
    function showPortPicker(devId, ev, onPick) {
      closePortPicker();
      const d = stateRef.devices[devId];
      const free = NS.networkModel.getFreePorts(stateRef, devId, modeMeta.cable === 'wireless' ? 'wireless' : 'wired');
      const pop = document.createElement('div');
      pop.className = 'port-picker';
      if (!free.length) {
        pop.innerHTML = '<div class="pp-title">' + esc(T('noFreePorts', { dev: d.name })) + '</div>';
      } else {
        pop.innerHTML = '<div class="pp-title">' + esc(T('pickPortTitle', { dev: d.name })) + '</div>' +
          free.map((p) => '<button data-port="' + esc(p) + '">' + esc(p) + '</button>').join('');
        pop.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => {
          e.stopPropagation();
          closePortPicker();
          onPick(b.dataset.port);
        }));
      }
      const rect = container.getBoundingClientRect();
      const cx = (ev.clientX || rect.left + rect.width / 2) - rect.left;
      const cy = (ev.clientY || rect.top + rect.height / 2) - rect.top;
      pop.style.left = Math.min(rect.width - 170, Math.max(8, cx + 8)) + 'px';
      pop.style.top = Math.min(rect.height - 140, Math.max(8, cy + 8)) + 'px';
      container.appendChild(pop);
      portPicker = pop;
    }

    function clearPendingMarks() {
      Object.keys(nodeEls).forEach((k) => nodeEls[k].g.classList.remove('pending-src'));
      previewLine.style.display = 'none';
      closePortPicker();
    }
    function cancelPending() {
      pending = null;
      clearPendingMarks();
      opts.onStatusHint && opts.onStatusHint();
    }

    function handleDeviceClick(id, ev) {
      if (mode === 'select') { opts.onSelect && opts.onSelect(id); return; }
      if (mode === 'delete') { opts.onDeleteDevice && opts.onDeleteDevice(id); return; }
      if (mode === 'pdu') {
        if (!pending) {
          pending = { devId: id };
          nodeEls[id].g.classList.add('pending-src');
          opts.onStatusHint && opts.onStatusHint(pending);
        } else {
          const src = pending.devId;
          cancelPending();
          if (src !== id) opts.onPdu && opts.onPdu(src, id);
        }
        return;
      }
      if (mode === 'cable') {
        const ctype = modeMeta.cable || 'auto';
        if (!pending) {
          if (ctype === 'straight' || ctype === 'crossover') {
            showPortPicker(id, ev, (port) => {
              pending = { devId: id, port };
              nodeEls[id].g.classList.add('pending-src');
              opts.onStatusHint && opts.onStatusHint(pending);
            });
          } else {
            pending = { devId: id, port: null };
            nodeEls[id].g.classList.add('pending-src');
            opts.onStatusHint && opts.onStatusHint(pending);
          }
        } else {
          if (pending.devId === id) { cancelPending(); return; }
          const srcId = pending.devId, srcPort = pending.port;
          if (ctype === 'straight' || ctype === 'crossover') {
            showPortPicker(id, ev, (dstPort) => {
              cancelPending();
              opts.onConnect && opts.onConnect({ a: srcId, ifA: srcPort, b: id, ifB: dstPort, cable: ctype });
            });
          } else {
            cancelPending();
            opts.onConnect && opts.onConnect({ a: srcId, b: id, cable: ctype });
          }
        }
      }
    }

    /* Pan on empty canvas drag in select mode */
    svg.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0 || mode !== 'select') return;
      if (ev.target.closest('.node') || ev.target.closest('.canvas-note')) return;
      hideTooltip();
      panDrag = { sx: ev.clientX, sy: ev.clientY, vx: vb.x, vy: vb.y, moved: false };
    });
    window.addEventListener('mousemove', (ev) => {
      if (panDrag) {
        const rect = svg.getBoundingClientRect();
        if (Math.hypot(ev.clientX - panDrag.sx, ev.clientY - panDrag.sy) > 3) panDrag.moved = true;
        if (panDrag.moved && rect.width > 0) {
          vb.x = panDrag.vx - (ev.clientX - panDrag.sx) * (vb.w / rect.width);
          vb.y = panDrag.vy - (ev.clientY - panDrag.sy) * (vb.h / rect.height);
          applyVb();
        }
      }
      if (mode === 'cable' && pending && stateRef && stateRef.devices[pending.devId]) {
        const p0 = devPos(stateRef.devices[pending.devId]);
        const p1 = screenToSvg(ev.clientX, ev.clientY);
        previewLine.setAttribute('x1', p0.x); previewLine.setAttribute('y1', p0.y);
        previewLine.setAttribute('x2', p1.x); previewLine.setAttribute('y2', p1.y);
        previewLine.style.display = '';
      }
    });
    window.addEventListener('mouseup', () => { panDrag = null; });

    svg.addEventListener('click', (ev) => {
      if (portPicker) { closePortPicker(); return; }
      if (mode === 'place' && modeMeta.kind) {
        const sp = screenToSvg(ev.clientX, ev.clientY);
        opts.onPlace && opts.onPlace(modeMeta.kind, sp.x, sp.y);
        return;
      }
      if (mode === 'note') {
        const sp = screenToSvg(ev.clientX, ev.clientY);
        opts.onAddNote && opts.onAddNote(sp.x, sp.y);
        return;
      }
      if (pending) cancelPending();
    });

    function ipLabel(d) {
      if (d.type === 'windows' || d.type === 'linux-server') { const f = d.interfaces[d.primary]; return f.ip && f.ip !== '0.0.0.0' ? f.ip + '/' + NS.ipUtils.maskToCidr(f.mask || '0.0.0.0') : 'no IP'; }
      if (d.type === 'wireless-router') return d.portMode + ' · DHCP ' + (d.dhcpEnabled ? 'ON' : 'off') + (d.macFilterEnabled ? ' · MACflt' : '');
      if (d.type === 'cisco-router' || d.type === 'cisco-l3switch') {
        const ips = Object.values(d.interfaces).filter((x) => x.ip && x.adminUp).map((x) => x.ip);
        if (ips.length) return ips.length + ' subnet' + (ips.length > 1 ? 's' : '') + ' up';
        if (d.type === 'cisco-l3switch') { const vl = Object.keys(d.vlans || {}).filter((v) => v !== '1'); return 'L3 · VLAN ' + (vl.join(',') || '1'); }
        return 'no IP configured';
      }
      const vl = Object.keys(d.vlans || {}).filter((v) => v !== '1');
      return 'VLAN ' + (vl.join(' · ') || '1');
    }

    function update(state, statuses) {
      stateRef = state;
      statusRef = statuses || {};
      const activeLinks = new Set(state.links.map((l) => l.id));
      Object.keys(linkEls).forEach((id) => { if (!activeLinks.has(id)) { linkEls[id].grp.remove(); delete linkEls[id]; } });
      state.links.forEach((l) => {
        if (!linkEls[l.id]) linkEls[l.id] = createLinkEl(l);
        const e = linkEls[l.id];
        positionLink(l, e);
        const st = statusRef[l.id] || { status: 'up', reason: 'Link up' };
        const cls = 'link ' + st.status + (l.wireless ? ' wireless' : l.cableType === 'crossover' ? ' crossover' : '');
        e.line.setAttribute('class', cls);
        e.line.style.stroke = '';
        e.ledA.setAttribute('class', 'led ' + st.status);
        e.ledB.setAttribute('class', 'led ' + st.status);
        const A = state.devices[l.a.dev], B = state.devices[l.b.dev];
        const txt = (A ? A.name : l.a.dev) + ' ' + short(l.a.iface) + ' ↔ ' + (B ? B.name : l.b.dev) + ' ' + short(l.b.iface) + ' — ' + st.status.toUpperCase() + ': ' + st.reason;
        e.title.textContent = txt; e.ledA.firstChild.textContent = txt; e.ledB.firstChild.textContent = txt;
      });

      Object.keys(vlanBadges).forEach((id) => { vlanBadges[id].remove(); delete vlanBadges[id]; });
      if (vlanOverlay) {
        state.links.forEach((l) => {
          const A = state.devices[l.a.dev], B = state.devices[l.b.dev];
          if (!A || !B) return;
          const swEnd = NS.networkModel.isSwitchType(A.type) ? { d: A, f: A.interfaces[l.a.iface] } : NS.networkModel.isSwitchType(B.type) ? { d: B, f: B.interfaces[l.b.iface] } : null;
          if (!swEnd || !swEnd.f) return;
          const isTrunk = swEnd.f.vlanMode === 'trunk';
          const lbl = isTrunk ? 'TRUNK' : 'V' + swEnd.f.accessVlan;
          const col = isTrunk ? '#14b8a6' : vlanColor(swEnd.f.accessVlan);
          const st = statusRef[l.id] || { status: 'up' };
          if (st.status !== 'down' && linkEls[l.id]) linkEls[l.id].line.style.stroke = col;
          const pa = devPos(A), pb = devPos(B), mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
          const bg = el('g', { class: 'vlan-badge', transform: 'translate(' + mx + ',' + my + ')' }, gVlan);
          const w = lbl.length * 6.5 + 10;
          el('rect', { x: -w / 2, y: -9, width: w, height: 17, rx: 8, stroke: col, 'stroke-width': 1.5 }, bg);
          const vt = el('text', { x: 0, y: 3, 'text-anchor': 'middle', fill: col }, bg);
          vt.textContent = lbl;
          vlanBadges[l.id] = bg;
        });
      }

      const activeNodes = new Set(Object.keys(state.devices));
      Object.keys(nodeEls).forEach((id) => { if (!activeNodes.has(id)) { nodeEls[id].g.remove(); delete nodeEls[id]; } });
      Object.keys(state.devices).forEach((id) => {
        const d = state.devices[id];
        if (!nodeEls[id]) nodeEls[id] = createNodeEl(d);
        const e = nodeEls[id], p = devPos(d);
        e.g.setAttribute('transform', 'translate(' + p.x + ',' + p.y + ')');
        e.nm.textContent = d.name;
        e.ip.textContent = ipLabel(d);
      });
      if (selected && nodeEls[selected]) select(selected);

      const notes = state.notes || [];
      const activeNotes = new Set(notes.map((n) => n.id));
      Object.keys(noteEls).forEach((id) => { if (!activeNotes.has(id)) { noteEls[id].g.remove(); delete noteEls[id]; } });
      notes.forEach((n) => {
        if (!noteEls[n.id]) noteEls[n.id] = createNoteEl(n);
        const e = noteEls[n.id];
        e.g.setAttribute('transform', 'translate(' + n.x + ',' + n.y + ')');
        e.txt.textContent = n.text;
        e.rect.setAttribute('width', Math.max(70, n.text.length * 7.2 + 16));
      });
    }

    function select(id) {
      selected = id;
      Object.keys(nodeEls).forEach((k) => nodeEls[k].g.classList.toggle('selected', k === id));
    }
    function setMode(m, meta) { mode = m || 'select'; modeMeta = meta || {}; cancelPending(); svg.setAttribute('class', 'mode-' + mode); }
    function updateLabels() { zoneTexts.forEach((z) => { z.el.textContent = T(z.key); }); }
    function setVlanOverlay(v) { vlanOverlay = !!v; if (stateRef) update(stateRef, statusRef); }
    function setShowZones(v) { showZones = !!v; gZones.style.display = showZones ? '' : 'none'; }

    /* ---------- packet animation ---------- */
    const pkt = el('g', { class: 'pkt', style: 'display:none' }, gOver);
    const pc = el('circle', { r: 9, cx: 0, cy: 0 }, pkt);
    el('text', { x: 0, y: 3.5, 'text-anchor': 'middle' }, pkt);
    const plabel = el('g', {}, pkt);
    const lrect = el('rect', { x: -22, y: -26, width: 44, height: 15, rx: 7, fill: '#0f172a', stroke: '#475569' }, plabel);
    const ltext = el('text', { x: 0, y: -15, 'text-anchor': 'middle', style: 'fill:#e2e8f0;font-size:9.5px' }, plabel);
    let badge = null;

    function clearMarks() {
      Object.keys(nodeEls).forEach((k) => nodeEls[k].g.classList.remove('visited', 'failed', 'success'));
      Object.keys(linkEls).forEach((k) => linkEls[k].line.classList.remove('hl'));
      if (badge) { badge.remove(); badge = null; }
    }
    function stop() { cancelAnimationFrame(anim.raf); anim.token++; pkt.style.display = 'none'; }
    function clear() { stop(); clearMarks(); }

    function pktStyle(result, hop) {
      let proto = result.protocol;
      const arp = hop.status === 'drop' && /ARP/.test(hop.summary) && !hop.fromDeviceId;
      if (arp) proto = 'ARP';
      const col = PCOL[proto] || '#e2e8f0';
      pkt.style.color = col; pc.setAttribute('fill', col);
      const label = proto + (hop.dir === 'ret' ? ' ↩' : '');
      ltext.textContent = label;
      const w = Math.max(40, label.length * 6.6 + 10);
      lrect.setAttribute('width', w); lrect.setAttribute('x', -w / 2);
      lrect.setAttribute('stroke', col);
    }
    function markUpTo(result, i) {
      clearMarks();
      for (let k = 0; k <= i; k++) {
        const h = result.hops[k];
        if (nodeEls[h.deviceId]) nodeEls[h.deviceId].g.classList.add('visited');
        if (h.fromDeviceId && nodeEls[h.fromDeviceId]) nodeEls[h.fromDeviceId].g.classList.add('visited');
      }
      const h = result.hops[i];
      if (h.linkId && linkEls[h.linkId]) linkEls[h.linkId].line.classList.add('hl');
      if (h.status === 'drop' && nodeEls[h.deviceId]) {
        nodeEls[h.deviceId].g.classList.remove('visited'); nodeEls[h.deviceId].g.classList.add('failed');
        const p = devPos(stateRef.devices[h.deviceId]);
        badge = el('g', { class: 'dropbadge', transform: 'translate(' + p.x + ',' + (p.y - 42) + ')' }, gOver);
        el('rect', { x: -34, y: -10, width: 68, height: 19, rx: 9 }, badge);
        const t = el('text', { x: 0, y: 4, 'text-anchor': 'middle' }, badge); t.textContent = 'DROP L' + h.failedLayer;
      }
    }
    function placeAt(devId) { if (!stateRef.devices[devId]) return; const p = devPos(stateRef.devices[devId]); pkt.setAttribute('transform', 'translate(' + p.x + ',' + p.y + ')'); }

    function showStep(result, i) {
      cancelAnimationFrame(anim.raf); anim.token++;
      const h = result.hops[i]; if (!h) return;
      markUpTo(result, i); pktStyle(result, h); pkt.style.display = ''; placeAt(h.deviceId);
    }
    function animateHop(result, i, speed, done) {
      const h = result.hops[i], token = anim.token;
      if (!stateRef.devices[h.deviceId]) { done(); return; }
      pktStyle(result, h);
      const to = devPos(stateRef.devices[h.deviceId]);
      const from = h.fromDeviceId && stateRef.devices[h.fromDeviceId] ? devPos(stateRef.devices[h.fromDeviceId]) : to;
      const dur = (h.fromDeviceId ? 650 : 280) / speed;
      let t0 = null;
      pkt.style.display = '';
      if (h.linkId && linkEls[h.linkId]) linkEls[h.linkId].line.classList.add('hl');
      function frame(now) {
        if (token !== anim.token) return;
        if (t0 === null) t0 = now;
        const p = Math.min(1, (now - t0) / dur), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        pkt.setAttribute('transform', 'translate(' + (from.x + (to.x - from.x) * e) + ',' + (from.y + (to.y - from.y) * e) + ')');
        if (p < 1) anim.raf = requestAnimationFrame(frame);
        else { markUpTo(result, i); done(); }
      }
      anim.raf = requestAnimationFrame(frame);
    }
    function playStep(result, i, speed, done) { stopLoop(); animateHop(result, i, speed || 1, done || function () {}); }
    function stopLoop() { cancelAnimationFrame(anim.raf); anim.token++; }

    function play(result, o) {
      o = o || {};
      stopLoop(); clearMarks();
      const speed = o.speed || 1, token = anim.token;
      let i = o.from || 0;
      function next() {
        if (token !== anim.token) return;
        if (i >= result.hops.length) { finish(); return; }
        o.onStep && o.onStep(i);
        animateHop(result, i, speed, () => {
          if (token !== anim.token) return;
          const h = result.hops[i];
          if (h.status === 'drop') { o.onDone && o.onDone(result, i); return; }
          i++;
          if (i >= result.hops.length) { finish(); return; }
          setTimeout(next, 120 / speed);
        });
      }
      function finish() {
        if (token !== anim.token) return;
        const last = result.hops[result.hops.length - 1];
        if (result.success) {
          markUpTo(result, result.hops.length - 1);
          const fwdEnd = result.hops.filter((h) => h.dir === 'fwd').pop();
          [last.deviceId, fwdEnd && fwdEnd.deviceId, result.srcId].forEach((d) => d && nodeEls[d] && nodeEls[d].g.classList.add('success'));
          pc.setAttribute('fill', '#10b981'); pkt.style.color = '#10b981'; ltext.textContent = 'OK';
        }
        setTimeout(() => { if (token === anim.token && result.success) pkt.style.display = 'none'; }, 900);
        o.onDone && o.onDone(result, -1);
      }
      next();
    }

    return {
      update, select, play, playStep, showStep, stop, clear,
      setMode, cancelPending, updateLabels, setVlanOverlay, setShowZones,
      zoomIn, zoomOut, resetView, fitToView, getZoom: () => Math.round((BASE_W / vb.w) * 100),
      getMode: () => mode, getPending: () => pending, getAnimToken: () => anim.token
    };
  }
  NS.topology = { create, POS };
})(window.NetSim);
