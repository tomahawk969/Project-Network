/* Anti-slop UI icons + authentic Cisco Packet Tracer multi-tone SVG artwork — window.NetSim.icons */
window.NetSim = window.NetSim || {};
(function (NS) {
  const P = {
    pc: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    laptop: '<path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/>',
    switch: '<rect x="2" y="7" width="20" height="10" rx="2"/><path d="M6 11h.01M10 11h.01M14 11h.01M18 11h.01M6 14h12"/>',
    l3switch: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 8v8M8 12h8M9 9l6 6M15 9l-6 6"/>',
    wifirouter: '<rect x="2" y="14" width="20" height="7" rx="2"/><path d="M6.01 18H6M10.01 18H10"/><path d="M15 10v4M17.84 7.17a4 4 0 0 0-5.66 0M20.66 4.34a8 8 0 0 0-11.31 0"/>',
    router: '<rect x="3" y="9" width="18" height="9" rx="2"/><path d="M7 13.5h.01M11 13.5h.01M7 9V5M17 9V5M15 13.5h2"/>',
    server: '<rect width="20" height="8" x="2" y="2" rx="2"/><rect width="20" height="8" x="2" y="14" rx="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
    wifi: '<path d="M12 20h.01"/><path d="M2 8.82a15 15 0 0 1 20 0"/><path d="M5 12.859a10 10 0 0 1 14 0"/><path d="M8.5 16.429a5 5 0 0 1 7 0"/>',
    terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    pause: '<rect x="14" y="4" width="4" height="16" rx="1"/><rect x="6" y="4" width="4" height="16" rx="1"/>',
    next: '<polygon points="5 4 15 12 5 20 5 4"/><line x1="19" x2="19" y1="5" y2="19"/>',
    prev: '<polygon points="19 20 9 12 19 4 19 20"/><line x1="5" x2="5" y1="19" y2="5"/>',
    reset: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
    bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    network: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"/>',
    pointer: '<path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z"/><path d="m13 13 6 6"/>',
    cable: '<path d="M17 21v-2a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1"/><path d="M19 15V6.5a1 1 0 0 0-7 0v11a1 1 0 0 1-7 0V9"/><path d="M21 21v-2h-4"/><path d="M3 5h4V3"/><path d="M7 5a1 1 0 0 1 1 1v1a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a1 1 0 0 1 1-1V3"/>',
    cableCross: '<path d="M4 17 16 5"/><path d="M4 5l12 12"/><circle cx="18" cy="5" r="2"/><circle cx="18" cy="17" r="2"/>',
    envelope: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    note: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    calc: '<rect width="16" height="20" x="4" y="2" rx="2"/><line x1="8" x2="16" y1="6" y2="6"/><line x1="16" x2="16" y1="14" y2="18"/><path d="M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01"/>',
    table: '<path d="M12 3v18"/><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18"/>',
    log: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8M16 17H8M10 9H8"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    clear: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    zoomIn: '<circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/><line x1="11" x2="11" y1="8" y2="14"/><line x1="8" x2="14" y1="11" y2="11"/>',
    zoomOut: '<circle cx="11" cy="11" r="8"/><line x1="21" x2="16.65" y1="21" y2="16.65"/><line x1="8" x2="14" y1="11" y2="11"/>',
    maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
    chevronUp: '<path d="m18 15-6-6-6 6"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    panelRight: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    layers: '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
    grid: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    redo: '<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7"/>',
    book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    sliders: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    fileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/>',
    arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M3 21v-5h5"/>',
    power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>'
  };
  function inner(n) { return P[n] || ''; }
  function svg(n, size, cls) {
    return '<svg class="ico ' + (cls || '') + '" width="' + (size || 16) + '" height="' + (size || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner(n) + '</svg>';
  }
  function forDevice(dev) {
    return ({ windows: dev.wireless ? 'laptop' : 'pc', 'cisco-switch': 'switch', 'cisco-l3switch': 'l3switch', 'cisco-router': 'router', 'wireless-router': 'wifirouter', 'linux-server': 'server', 'pt-server': 'ptserver' })[dev.type] || 'pc';
  }

  /* Authentic Cisco Packet Tracer multi-tone vector artwork centered at (0,0) */
  function artworkForKind(kind) {
    if (kind === 'cisco-router' || kind === 'router' || kind === 'router-1941') {
      return '' +
        '<path d="M-24,-6 v14 a24,10 0 0,0 48,0 v-14 z" fill="#0369a1" stroke="#0c4a6e" stroke-width="1.2"/>' +
        '<ellipse cx="0" cy="-6" rx="24" ry="10" fill="#0ea5e9" stroke="#38bdf8" stroke-width="1"/>' +
        '<g stroke="#ffffff" stroke-width="2" stroke-linecap="round" fill="none">' +
        '<path d="M-12,-9 L-4,-6 M-6,-10 L-4,-6 L-8,-5"/>' +
        '<path d="M12,-3 L4,-6 M6,-2 L4,-6 L8,-7"/>' +
        '<path d="M-12,-3 L-4,-6 M-8,-6 L-4,-6 L-6,-2"/>' +
        '<path d="M12,-9 L4,-6 M8,-10 L4,-6 L6,-5"/>' +
        '</g>';
    }
    if (kind === 'cisco-switch' || kind === 'switch' || kind === 'switch-2950') {
      return '' +
        '<polygon points="-26,-2 -16,-14 26,-14 18,-2" fill="#0284c7" stroke="#38bdf8" stroke-width="1"/>' +
        '<polygon points="-26,-2 18,-2 18,12 -26,12" fill="#0369a1" stroke="#0c4a6e" stroke-width="1"/>' +
        '<polygon points="18,-2 26,-14 26,0 18,12" fill="#075985" stroke="#0c4a6e" stroke-width="1"/>' +
        '<g stroke="#ffffff" stroke-width="1.8" stroke-linecap="round">' +
        '<line x1="-13" y1="-10" x2="1" y2="-10"/><polyline points="-2,-12 1,-10 -2,-8" fill="none"/>' +
        '<line x1="15" y1="-6" x2="1" y2="-6"/><polyline points="4,-8 1,-6 4,-4" fill="none"/>' +
        '</g>' +
        '<g fill="#7dd3fc" opacity=".85"><rect x="-22" y="3" width="5" height="3" rx=".5"/><rect x="-15" y="3" width="5" height="3" rx=".5"/><rect x="-8" y="3" width="5" height="3" rx=".5"/><rect x="-1" y="3" width="5" height="3" rx=".5"/><rect x="6" y="3" width="5" height="3" rx=".5"/></g>';
    }
    if (kind === 'cisco-l3switch' || kind === 'l3switch') {
      return '' +
        '<polygon points="-20,-6 -11,-17 22,-17 14,-6" fill="#0ea5e9" stroke="#7dd3fc" stroke-width="1"/>' +
        '<rect x="-20" y="-6" width="34" height="24" rx="1.5" fill="#0284c7" stroke="#0c4a6e" stroke-width="1"/>' +
        '<polygon points="14,-6 22,-17 22,7 14,18" fill="#0369a1" stroke="#0c4a6e" stroke-width="1"/>' +
        '<circle cx="-3" cy="6" r="4" fill="#e0f2fe"/>' +
        '<g stroke="#ffffff" stroke-width="1.6" stroke-linecap="round">' +
        '<line x1="-3" y1="-3" x2="-3" y2="15"/><line x1="-12" y1="6" x2="6" y2="6"/>' +
        '<line x1="-10" y1="-1" x2="4" y2="13"/><line x1="4" y1="-1" x2="-10" y2="13"/>' +
        '</g>';
    }
    if (kind === 'wireless-router') {
      return '' +
        '<line x1="-14" y1="-4" x2="-14" y2="-20" stroke="#94a3b8" stroke-width="2.5" stroke-linecap="round"/>' +
        '<line x1="14" y1="-4" x2="14" y2="-20" stroke="#94a3b8" stroke-width="2.5" stroke-linecap="round"/>' +
        '<path d="M-7,-15 a9,9 0 0,1 14,0" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>' +
        '<path d="M-11,-19 a14,14 0 0,1 22,0" fill="none" stroke="#38bdf8" stroke-width="1.4" stroke-linecap="round" opacity=".75"/>' +
        '<polygon points="-24,-4 -16,-11 16,-11 24,-4" fill="#0ea5e9" stroke="#38bdf8" stroke-width="1"/>' +
        '<rect x="-24" y="-4" width="48" height="15" rx="2" fill="#0369a1" stroke="#0c4a6e" stroke-width="1"/>' +
        '<circle cx="-15" cy="3.5" r="2" fill="#34d399"/><circle cx="-8" cy="3.5" r="2" fill="#34d399"/><circle cx="-1" cy="3.5" r="2" fill="#38bdf8"/>';
    }
    if (kind === 'laptop') {
      return '' +
        '<rect x="-17" y="-17" width="34" height="22" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="1.3"/>' +
        '<rect x="-14" y="-14" width="28" height="16" rx="1" fill="#0ea5e9" opacity=".85"/>' +
        '<polygon points="-17,5 17,5 23,15 -23,15" fill="#475569" stroke="#64748b" stroke-width="1.2"/>' +
        '<rect x="-7" y="10" width="14" height="3" rx="1" fill="#1e293b"/>' +
        '<path d="M-6,-21 a8,8 0 0,1 12,0" fill="none" stroke="#38bdf8" stroke-width="1.6" stroke-linecap="round"/>';
    }
    if (kind === 'pt-server' || kind === 'ptserver') {
      return '' +
        '<polygon points="-16,-19 -8,-24 16,-24 8,-19" fill="#0284c7" stroke="#38bdf8" stroke-width="1"/>' +
        '<rect x="-16" y="-19" width="24" height="38" rx="1.5" fill="#1e3a5f" stroke="#38bdf8" stroke-width="1.2"/>' +
        '<polygon points="8,-19 16,-24 16,14 8,19" fill="#0f2942" stroke="#0284c7" stroke-width="1"/>' +
        '<rect x="-12" y="-14" width="16" height="5" rx=".8" fill="#0ea5e9" opacity=".85"/><rect x="-12" y="-6" width="16" height="4" rx=".5" fill="#0f172a"/>' +
        '<line x1="-12" y1="3" x2="4" y2="3" stroke="#38bdf8" stroke-width="1.5"/>' +
        '<line x1="-12" y1="7" x2="4" y2="7" stroke="#38bdf8" stroke-width="1.5"/>' +
        '<circle cx="-9" cy="13" r="1.8" fill="#34d399"/><circle cx="-3" cy="13" r="1.8" fill="#f59e0b"/>';
    }
    if (kind === 'linux-server' || kind === 'server') {
      return '' +
        '<polygon points="-16,-19 -8,-24 16,-24 8,-19" fill="#475569" stroke="#64748b" stroke-width="1"/>' +
        '<rect x="-16" y="-19" width="24" height="38" rx="1.5" fill="#334155" stroke="#64748b" stroke-width="1.2"/>' +
        '<polygon points="8,-19 16,-24 16,14 8,19" fill="#1e293b" stroke="#475569" stroke-width="1"/>' +
        '<rect x="-12" y="-14" width="16" height="4" rx=".5" fill="#0f172a"/><rect x="-12" y="-7" width="16" height="4" rx=".5" fill="#0f172a"/>' +
        '<line x1="-12" y1="3" x2="4" y2="3" stroke="#475569" stroke-width="1.5"/>' +
        '<line x1="-12" y1="7" x2="4" y2="7" stroke="#475569" stroke-width="1.5"/>' +
        '<circle cx="-9" cy="13" r="1.8" fill="#34d399"/><circle cx="-3" cy="13" r="1.8" fill="#38bdf8"/>';
    }
    // PC workstation
    return '' +
      '<rect x="-22" y="-17" width="32" height="22" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="1.3"/>' +
      '<rect x="-19" y="-14" width="26" height="16" rx="1" fill="#0284c7" opacity=".9"/>' +
      '<rect x="-9" y="5" width="6" height="5" fill="#64748b"/>' +
      '<rect x="-15" y="10" width="18" height="3" rx="1" fill="#475569"/>' +
      '<rect x="13" y="-14" width="11" height="27" rx="1.5" fill="#334155" stroke="#64748b" stroke-width="1.2"/>' +
      '<circle cx="18.5" cy="7" r="1.6" fill="#34d399"/><line x1="15.5" y1="-9" x2="21.5" y2="-9" stroke="#64748b" stroke-width="1.5"/>';
  }

  function deviceArtwork(dev) {
    if (dev.type === 'windows') return artworkForKind(dev.wireless ? 'laptop' : 'pc');
    return artworkForKind(dev.type);
  }
  function devicePreviewSvg(kind, size) {
    const s = size || 22;
    return '<svg class="ico" width="' + s + '" height="' + Math.round(s * 0.85) + '" viewBox="-30 -25 60 48">' + artworkForKind(kind) + '</svg>';
  }

  NS.icons = { inner, svg, forDevice, deviceArtwork, devicePreviewSvg };
})(window.NetSim);
