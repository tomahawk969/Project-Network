/* Interactive Physical Hardware Faceplate, Power Switch, Modular HWIC & Swappable NICs — window.NetSim.physicalPanel */
window.NetSim = window.NetSim || {};
(function (NS) {
  const M = NS.networkModel, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  const slotSelByDev = {};
  let errMsg = null;

  function linkForPort(state, devId, ifName) {
    return (state.links || []).find((l) => (l.a.dev === devId && l.a.iface === ifName) || (l.b.dev === devId && l.b.iface === ifName)) || null;
  }

  function portLed(state, dev, ifName) {
    if (dev.poweredOn === false) return '#1e293b';
    const f = dev.interfaces[ifName];
    if (!f || f.adminUp === false || (f.portSecurity && f.portSecurity.errDisabled)) return '#f43f5e';
    const l = linkForPort(state, dev.id, ifName);
    if (!l) return '#475569';
    const st = M.evaluateLinkStatus(state, l).status;
    return st === 'up' ? '#10b981' : st === 'warning' ? '#f59e0b' : '#f43f5e';
  }

  function portTooltip(state, dev, ifName) {
    const f = dev.interfaces[ifName];
    const l = linkForPort(state, dev.id, ifName);
    const peerId = l ? (l.a.dev === dev.id ? l.b.dev : l.a.dev) : null;
    const peerName = peerId && state.devices[peerId] ? state.devices[peerId].name : 'unplugged';
    const vlanTxt = f && f.kind === 'switchport' ? (' · ' + (f.vlanMode === 'trunk' ? 'Trunk' : 'VLAN ' + f.accessVlan)) : (f && f.ip ? ' · ' + f.ip : '');
    return ifName + vlanTxt + ' (' + peerName + ')';
  }

  function shortPort(n) {
    return n.replace('FastEthernet', 'Fa').replace('GigabitEthernet', 'Gi').replace('Ethernet', 'Eth').replace('Wireless', 'Wi');
  }

  function renderPortSvg(x, y, state, dev, ifName, clickable) {
    const led = portLed(state, dev, ifName);
    const tip = portTooltip(state, dev, ifName);
    return '<g class="phys-port" data-port="' + esc(ifName) + '" style="cursor:' + (clickable ? 'pointer' : 'default') + '">' +
      '<title>' + esc(tip) + '</title>' +
      '<rect x="' + x + '" y="' + y + '" width="22" height="16" rx="2" fill="#0f172a" stroke="#64748b" stroke-width="1"/>' +
      '<rect x="' + (x + 5) + '" y="' + (y + 4) + '" width="12" height="7" rx="1" fill="#334155"/>' +
      '<polygon points="' + (x + 11) + ',' + (y - 5) + ' ' + (x + 7) + ',' + (y + 1) + ' ' + (x + 15) + ',' + (y + 1) + '" fill="' + led + '"/>' +
      '<text x="' + (x + 11) + '" y="' + (y + 25) + '" text-anchor="middle" font-size="7.5" fill="#94a3b8" font-family="monospace">' + esc(shortPort(ifName)) + '</text>' +
      '</g>';
  }

  function renderChassisSvg(state, dev) {
    const isOn = dev.poweredOn !== false;
    const isSw = dev.type === 'cisco-switch' || dev.type === 'cisco-l3switch';
    const sysLed = isOn ? '#10b981' : '#334155';

    if (isSw) {
      const ports = Object.keys(dev.interfaces).filter((n) => dev.interfaces[n].kind === 'switchport');
      const cols = ports.length > 12 ? 12 : Math.max(ports.length, 6);
      const rows = Math.ceil(ports.length / 12);
      const w = Math.max(320, cols * 26 + 56);
      const h = rows > 1 ? 104 : 68;
      let inner = '<rect x="2" y="2" width="' + (w - 4) + '" height="' + (h - 4) + '" rx="6" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>' +
        '<text x="14" y="16" font-size="9" font-weight="700" fill="#38bdf8" font-family="sans-serif">' + esc(dev.subtitle || 'Cisco Catalyst') + '</text>' +
        '<circle cx="' + (w - 22) + '" cy="13" r="4" fill="' + sysLed + '"/><text x="' + (w - 30) + '" y="16" text-anchor="end" font-size="7.5" fill="#94a3b8">SYST</text>';
      ports.forEach((pn, idx) => {
        const col = idx % 12, row = Math.floor(idx / 12);
        inner += renderPortSvg(16 + col * 26, 26 + row * 36, state, dev, pn, true);
      });
      return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="phys-svg">' + inner + '</svg>';
    }

    if (dev.type === 'cisco-router') {
      const slots = dev.hwicSlots || [null, null];
      const slotPortSet = new Set();
      slots.forEach((sl) => { if (sl && sl.ports) sl.ports.forEach((p) => slotPortSet.add(p)); });
      const basePorts = Object.keys(dev.interfaces).filter((n) => !/\.\d+$/.test(n) && !slotPortSet.has(n));
      const w = 360, h = 92;
      let inner = '<rect x="2" y="2" width="356" height="88" rx="6" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>' +
        '<text x="14" y="16" font-size="9" font-weight="700" fill="#38bdf8" font-family="sans-serif">' + esc(dev.subtitle || 'Cisco Router') + '</text>' +
        '<circle cx="338" cy="13" r="4" fill="' + sysLed + '"/><text x="330" y="16" text-anchor="end" font-size="7.5" fill="#94a3b8">PWR</text>';
      basePorts.forEach((pn, i) => { inner += renderPortSvg(14 + i * 32, 34, state, dev, pn, true); });
      [0, 1].forEach((si) => {
        const sx = 148 + si * 100;
        const mod = slots[si];
        inner += '<rect x="' + sx + '" y="24" width="92" height="54" rx="4" fill="' + (mod ? '#0f172a' : '#111827') + '" stroke="' + (mod ? '#38bdf8' : '#334155') + '" stroke-dasharray="' + (mod ? 'none' : '3 3') + '"/>' +
          '<text x="' + (sx + 6) + '" y="34" font-size="7.5" fill="#94a3b8" font-family="monospace">' + (mod ? esc(mod.type) : 'HWIC ' + si + ' EMPTY') + '</text>';
        if (mod && mod.ports) {
          mod.ports.forEach((pn, pi) => { inner += renderPortSvg(sx + 10 + pi * 40, 44, state, dev, pn, true); });
        }
      });
      return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="phys-svg">' + inner + '</svg>';
    }

    // PC / Laptop / Server-PT / Wireless Router / Linux Server
    const ports = Object.keys(dev.interfaces).filter((n) => !/\.\d+$/.test(n));
    const w = 320, h = 76;
    let inner = '<rect x="2" y="2" width="316" height="72" rx="6" fill="#1e293b" stroke="#475569" stroke-width="1.5"/>' +
      '<text x="14" y="17" font-size="9.5" font-weight="700" fill="#38bdf8" font-family="sans-serif">' + esc(dev.name) + ' · ' + esc(dev.subtitle || dev.type) + '</text>' +
      '<circle cx="298" cy="14" r="4" fill="' + sysLed + '"/><text x="290" y="17" text-anchor="end" font-size="7.5" fill="#94a3b8">PWR</text>';
    ports.forEach((pn, i) => { inner += renderPortSvg(18 + i * 44, 30, state, dev, pn, false); });
    if (dev.type === 'windows') {
      inner += '<rect x="160" y="26" width="142" height="36" rx="4" fill="#0f172a" stroke="#334155"/>' +
        '<text x="170" y="42" font-size="8.5" fill="#38bdf8" font-family="monospace">' + (dev.wireless ? 'WPC300N (Wi-Fi)' : 'PT-HOST-NM-1CFE') + '</text>' +
        '<text x="170" y="54" font-size="7.5" fill="#94a3b8" font-family="monospace">' + esc(dev.interfaces[dev.primary].mac) + '</text>';
    }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="phys-svg">' + inner + '</svg>';
  }

  function render(root, state, devId, api) {
    const dev = state.devices[devId];
    if (!dev) { root.innerHTML = ''; return; }
    const isOn = dev.poweredOn !== false;
    const isRouter = dev.type === 'cisco-router';
    const isWin = dev.type === 'windows';
    const curSlot = slotSelByDev[devId] || 0;

    let extraHtml = '';
    if (isRouter) {
      const mods = [
        ['HWIC-2FE', '2 × FastEthernet'],
        ['HWIC-2GE', '2 × GigabitEthernet'],
        ['cover', T('physCoverDesc')]
      ];
      extraHtml = '<div class="sec"><h4>' + esc(T('physModules')) + '</h4>' +
        '<div class="row"><label>' + esc(T('physSlot')) + '</label><div class="v"><div class="seg" id="phys-slots">' +
        '<button data-slot="0" class="' + (curSlot === 0 ? 'on' : '') + '">Slot 0' + (dev.hwicSlots && dev.hwicSlots[0] ? ' (' + esc(dev.hwicSlots[0].type) + ')' : '') + '</button>' +
        '<button data-slot="1" class="' + (curSlot === 1 ? 'on' : '') + '">Slot 1' + (dev.hwicSlots && dev.hwicSlots[1] ? ' (' + esc(dev.hwicSlots[1].type) + ')' : '') + '</button>' +
        '</div></div></div>' +
        '<div class="mod-grid">' + mods.map((m) =>
          '<button class="mod-card" data-mod="' + esc(m[0]) + '"><b>' + esc(m[0] === 'cover' ? T('physSlotCover') : m[0]) + '</b><small>' + esc(m[1]) + '</small></button>'
        ).join('') + '</div></div>';
    } else if (isWin) {
      extraHtml = '<div class="sec"><h4>' + esc(T('physNicTitle')) + '</h4>' +
        '<div class="mod-grid">' +
        '<button class="mod-card' + (!dev.wireless ? ' on' : '') + '" data-nic="wired"><b>PT-HOST-NM-1CFE</b><small>' + esc(T('physNicWired')) + '</small></button>' +
        '<button class="mod-card' + (dev.wireless ? ' on' : '') + '" data-nic="wireless"><b>WPC300N</b><small>' + esc(T('physNicWifi')) + '</small></button>' +
        '</div></div>';
    }

    root.innerHTML = '<div class="gui phys-wrap" id="phys-root">' +
      '<div class="bar">' +
      '<button class="pwr-switch ' + (isOn ? 'on' : 'off') + '" id="phys-power">' +
      '<span class="pwr-led"></span>' + I.svg('power', 13) + ' <span>' + esc(T(isOn ? 'physPowerOn' : 'physPowerOff')) + '</span></button>' +
      '<span class="pill">' + esc(dev.name) + ' · ' + esc(dev.subtitle || dev.type) + '</span>' +
      '</div>' +
      '<div class="sec"><div class="phys-chassis">' + renderChassisSvg(state, dev) + '</div></div>' +
      extraHtml +
      (errMsg ? '<div class="formmsg err" id="phys-err">' + esc(errMsg) + '</div>' : '') +
      '</div>';

    root.querySelector('#phys-power').addEventListener('click', () => {
      dev.poweredOn = dev.poweredOn === false ? true : false;
      errMsg = null;
      api.onMutate();
      render(root, state, devId, api);
    });

    root.querySelectorAll('.phys-port[data-port]').forEach((el) => {
      el.addEventListener('click', () => {
        if (dev.type === 'cisco-switch' || dev.type === 'cisco-l3switch' || dev.type === 'cisco-router') {
          if (api.onOpenInterface) api.onOpenInterface(el.dataset.port);
        }
      });
    });

    if (isRouter) {
      root.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
        slotSelByDev[devId] = +b.dataset.slot; errMsg = null; render(root, state, devId, api);
      }));
      root.querySelectorAll('[data-mod]').forEach((b) => b.addEventListener('click', () => {
        const r = M.installRouterModule(state, devId, curSlot, b.dataset.mod);
        if (!r.ok) { errMsg = r.error; render(root, state, devId, api); return; }
        errMsg = null;
        api.onMutate();
        render(root, state, devId, api);
      }));
    }

    if (isWin) {
      root.querySelectorAll('[data-nic]').forEach((b) => b.addEventListener('click', () => {
        const r = M.swapHostNic(state, devId, b.dataset.nic);
        if (!r.ok) { errMsg = r.error; render(root, state, devId, api); return; }
        errMsg = null;
        api.onMutate();
        render(root, state, devId, api);
      }));
    }
  }

  NS.physicalPanel = { render, reset() { Object.keys(slotSelByDev).forEach((k) => delete slotSelByDev[k]); errMsg = null; } };
})(window.NetSim);
