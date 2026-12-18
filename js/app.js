/* Application wiring — Authentic Cisco Packet Tracer Workbench — window.NetSim.app */
(function (NS) {
  const M = NS.networkModel, E = NS.packetEngine, F = NS.faultScenarios, B = NS.beginnerLessons, I = NS.icons, L = NS.i18n;
  const $ = (id) => document.getElementById(id);
  const T = (k, v) => L.t(k, v);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const SAVE_KEY = 'netsim_autosave_v1';
  const MODE_KEY = 'netsim_ui_mode';
  const skipSave = typeof location !== 'undefined' && /[?&]nosave=1/.test(location.search);

  let state = M.createBaselineState();
  let cur = { result: null, idx: 0, playing: false };
  let resolved = false, hintsUsed = 0, partial = null, verifyMsg = null, speed = 1, dirty = false;
  let ptMode = 'select', ptMeta = {}, toastMsg = null, vlanOverlay = false, showZones = false;
  let rightTab = 'console', rightCollapsed = false, osiExpanded = false;
  let uiMode = 'beginner';
  if (typeof location !== 'undefined') {
    if (/[?&]mode=full\b/.test(location.search)) uiMode = 'full';
    else if (/[?&]mode=beginner\b/.test(location.search)) uiMode = 'beginner';
    else if (!skipSave) {
      try { const sm = localStorage.getItem(MODE_KEY); if (sm === 'beginner' || sm === 'full') uiMode = sm; } catch (e) {}
    }
  }
  document.documentElement.setAttribute('data-mode', uiMode);
  let theme = 'dark';
  try { const st = localStorage.getItem('netsim_theme'); if (st === 'light' || st === 'dark') theme = st; } catch (e) {}
  document.documentElement.setAttribute('data-theme', theme);
  let packetLogs = [], logSeq = 1;
  const solved = new Set();
  const solvedLessons = new Set();

  function saveWorkspace() {
    if (skipSave) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, state, resolved, hintsUsed, solved: Array.from(solved), solvedLessons: Array.from(solvedLessons), dirty
      }));
    } catch (e) {}
  }
  function restoreWorkspace() {
    if (skipSave) return false;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !d.state || !d.state.devices || !Array.isArray(d.state.links)) return false;
      state = M.importState(JSON.stringify(d.state));
      resolved = !!d.resolved;
      hintsUsed = Number(d.hintsUsed) || 0;
      dirty = !!d.dirty;
      solved.clear();
      solvedLessons.clear();
      if (Array.isArray(d.solved)) d.solved.forEach((id) => solved.add(id));
      if (Array.isArray(d.solvedLessons)) d.solvedLessons.forEach((id) => solvedLessons.add(id));
      return true;
    } catch (e) { return false; }
  }
  function confirmDiscard() {
    return !dirty || confirm(T('confirmDiscard'));
  }

  const MAX_HIST = 40;
  let history = [], histIdx = -1;
  function updateHistoryButtons() {
    const u = $('btn-undo'), r = $('btn-redo');
    if (u) u.disabled = histIdx <= 0;
    if (r) r.disabled = histIdx >= history.length - 1;
  }
  function makeSnapshot() {
    return JSON.stringify({ state, resolved, hintsUsed });
  }
  function resetHistory() {
    history = [makeSnapshot()];
    histIdx = 0;
    updateHistoryButtons();
  }
  function commitHistory() {
    const snap = makeSnapshot();
    if (histIdx >= 0 && history[histIdx] === snap) return;
    history.splice(histIdx + 1);
    history.push(snap);
    if (history.length > MAX_HIST) history.shift();
    histIdx = history.length - 1;
    updateHistoryButtons();
  }
  function restoreFromHistory(idx) {
    if (idx < 0 || idx >= history.length) return;
    histIdx = idx;
    const prevSel = term.getSelected();
    const parsed = JSON.parse(history[histIdx]);
    state = M.importState(JSON.stringify(parsed.state));
    resolved = !!parsed.resolved;
    hintsUsed = Number(parsed.hintsUsed) || 0;
    dirty = histIdx > 0;
    topology.clear();
    refreshViews();
    const nextSel = (prevSel && state.devices[prevSel]) ? prevSel : (Object.keys(state.devices)[0] || null);
    if (nextSel) selectDevice(nextSel); else term.open(null);
    renderHints();
    updateHistoryButtons();
    saveWorkspace();
  }
  function undo() {
    if (histIdx <= 0) return false;
    toastMsg = T('toastUndo');
    restoreFromHistory(histIdx - 1);
    renderToolRail();
    return true;
  }
  function redo() {
    if (histIdx >= history.length - 1) return false;
    toastMsg = T('toastRedo');
    restoreFromHistory(histIdx + 1);
    renderToolRail();
    return true;
  }

  const topology = NS.topology.create($('topo-svg'), {
    onSelect: selectDevice,
    onMoved: () => { dirty = true; commitHistory(); saveWorkspace(); refreshViews(); },
    onZoomChange: (pct) => { $('z-pct').textContent = pct + '%'; },
    onPlace: (kind, x, y) => {
      const d = M.createDevice(state, kind, x, y);
      if (d) {
        dirty = true;
        state.faultId = null;
        commitHistory();
        setPtMode('select');
        refreshViews();
        selectDevice(d.id);
        renderHints();
        saveWorkspace();
      }
    },
    onConnect: (c) => {
      const r = (c.cable === 'auto' || c.cable === 'wireless')
        ? M.autoConnect(state, c.a, c.b)
        : M.addLink(state, c.a, c.ifA, c.b, c.ifB, c.cable);
      if (r.ok) {
        const lst = M.evaluateLinkStatus(state, r.link);
        toastMsg = lst.cableMismatch
          ? lst.reason
          : T('cableCreated', {
            a: state.devices[r.link.a.dev].name, ia: r.link.a.iface,
            b: state.devices[r.link.b.dev].name, ib: r.link.b.iface
          });
        onMutate();
      } else {
        toastMsg = T('cableFailed', { err: r.error });
      }
      renderToolRail();
    },
    onPdu: (srcId, dstId) => {
      const dstDev = state.devices[dstId];
      let dstIp = null;
      if (dstDev) {
        if (dstDev.primary && dstDev.interfaces[dstDev.primary]) dstIp = dstDev.interfaces[dstDev.primary].ip;
        else if (dstDev.type === 'wireless-router') dstIp = dstDev.lanIp;
        else { const f = Object.values(dstDev.interfaces).find((x) => x.ip); if (f) dstIp = f.ip; }
      }
      if (!dstIp) { toastMsg = dstDev ? dstDev.name + ' has no IP' : 'No IP'; renderToolRail(); return; }
      const p = { srcId, protocol: 'ICMP', dstIp };
      inspector.setParams(p);
      runTraffic(p);
    },
    onAddNote: (x, y) => {
      const text = prompt(T('promptNote'), T('noteDefault'));
      if (text && text.trim()) { M.addNote(state, x, y, text.trim()); dirty = true; commitHistory(); setPtMode('select'); saveWorkspace(); refreshViews(); }
    },
    onEditNote: (id) => {
      const n = (state.notes || []).find((x) => x.id === id);
      if (!n) return;
      const text = prompt(T('promptNote'), n.text);
      if (text !== null) { M.updateNote(state, id, text.trim() || n.text); dirty = true; commitHistory(); saveWorkspace(); refreshViews(); }
    },
    onDeleteDevice: (id) => { M.removeDevice(state, id); state.faultId = null; onMutate(); },
    onDeleteLink: (id) => { M.removeLink(state, id); onMutate(); },
    onDeleteNote: (id) => { M.removeNote(state, id); dirty = true; commitHistory(); saveWorkspace(); refreshViews(); },
    onStatusHint: (pend) => renderToolRail(pend)
  });

  function setOsiExpanded(exp) {
    osiExpanded = !!exp;
    $('osi-drawer').classList.toggle('collapsed', !osiExpanded);
    inspector.setExpanded(osiExpanded);
  }

  const inspector = NS.inspector.create($('insp-root'), {
    onSend: (p) => runTraffic(p),
    onToggleDrawer: () => setOsiExpanded(!osiExpanded),
    onPlay: () => { if (!cur.result) return; const last = cur.result.hops.length - 1; startPlay(cur.idx >= last || cur.result.hops[cur.idx].status === 'drop' ? 0 : cur.idx); },
    onPause: () => pause(),
    onPrev: () => { if (!cur.result) return; pause(); cur.idx = Math.max(0, cur.idx - 1); topology.showStep(cur.result, cur.idx); inspector.setCurrent(cur.idx); },
    onNext: () => { if (!cur.result) return; pause(); cur.idx = Math.min(cur.result.hops.length - 1, cur.idx + 1); inspector.setCurrent(cur.idx); topology.playStep(cur.result, cur.idx, speed, () => {}); },
    onReplay: () => { if (cur.result) startPlay(0); },
    onSpeed: (v) => { speed = v; },
    onSelectHop: (i) => { if (!cur.result) return; pause(); cur.idx = i; topology.showStep(cur.result, i); inspector.setCurrent(i); }
  });
  const hints = NS.hintsPanel.create($('scn-body'), {
    onHint: (lvl) => { if (lvl === hintsUsed + 1) { hintsUsed = lvl; renderHints(); saveWorkspace(); } },
    onNext: () => { if (confirmDiscard()) breakRandom(); },
    onStartLesson: (id) => { if (confirmDiscard()) applyLesson(id); },
    onNextLesson: (nextId) => { if (confirmDiscard()) applyLesson(nextId); },
    onStartFaults: () => { if (confirmDiscard()) applyFault(F.scenarios[0].id); },
    onToggleMode: () => setUiMode(uiMode === 'beginner' ? 'full' : 'beginner')
  });
  const term = NS.terminalPanel.create($('term-root'), {
    getState: () => state,
    onMutate,
    onTrigger,
    onFocusDevice: (id) => selectDevice(id),
    onOpenWizard: () => wizard.show(),
    isBeginnerMode: () => uiMode === 'beginner'
  });
  const wizard = NS.autoConfigWizard.create($('wizard-modal-root'), {
    getState: () => state,
    onAutoApply: (steps) => {
      toastMsg = T('wizRunning');
      renderToolRail();
      setRightTab('console');
      term.runAnimated(steps, () => { toastMsg = T('wizDone'); renderToolRail(); });
    },
    onPractice: (steps) => { setRightTab('console'); term.startPractice(steps); }
  });
  const tools = NS.toolsModal.create($('tools-modal-root'), {
    getState: () => state,
    getLogs: () => packetLogs,
    onClearLogs: () => { packetLogs = []; },
    onReplayLog: (num) => { const entry = packetLogs.find((x) => x.num === num); if (entry) showResult(entry.result, true); },
    onSelectDevice: (id) => selectDevice(id),
    onImportState: (st) => { if (confirmDiscard()) loadCustomState(st); },
    onLoadBranch: () => { if (confirmDiscard()) applyFault(null); },
    onLoadBlank: () => { if (confirmDiscard()) loadCustomState(M.createBlankState()); }
  });

  /* ---------- Right Panel Tabs & Resizers ---------- */
  function setRightTab(tab) {
    rightTab = tab;
    if (rightCollapsed) { rightCollapsed = false; $('right-pane').classList.remove('collapsed'); $('right-resizer').classList.remove('collapsed'); }
    $('rp-tab-console').classList.toggle('on', tab === 'console');
    $('rp-tab-hints').classList.toggle('on', tab === 'hints');
    $('term-root').style.display = tab === 'console' ? 'flex' : 'none';
    $('scn-body').style.display = tab === 'hints' ? 'block' : 'none';
  }
  $('rp-tab-console').addEventListener('click', () => setRightTab('console'));
  $('rp-tab-hints').addEventListener('click', () => setRightTab('hints'));
  $('btn-right-toggle').addEventListener('click', () => {
    rightCollapsed = !rightCollapsed;
    $('right-pane').classList.toggle('collapsed', rightCollapsed);
    $('right-resizer').classList.toggle('collapsed', rightCollapsed);
  });

  // Vertical & Horizontal drag resizers
  (function initResizers() {
    let mode = null;
    $('osi-resizer').addEventListener('mousedown', (e) => { e.preventDefault(); mode = 'osi'; });
    $('right-resizer').addEventListener('mousedown', (e) => { e.preventDefault(); mode = 'right'; });
    window.addEventListener('mousemove', (e) => {
      if (mode === 'osi') {
        const h = Math.max(130, Math.min(window.innerHeight * 0.65, window.innerHeight - e.clientY));
        setOsiExpanded(true);
        $('osi-drawer').style.height = h + 'px';
      } else if (mode === 'right') {
        const w = Math.max(300, Math.min(window.innerWidth * 0.65, window.innerWidth - e.clientX));
        $('right-pane').style.width = w + 'px';
      }
    });
    window.addEventListener('mouseup', () => { mode = null; });
  })();

  /* ---------- Left Vertical Tool Rail & Bottom Device Dock ---------- */
  function setPtMode(m, meta) {
    ptMode = m; ptMeta = meta || {}; toastMsg = null;
    topology.setMode(m, meta);
    renderToolRail();
    renderDeviceDock();
  }
  function renderToolRail(pend) {
    const isBeg = uiMode === 'beginner';
    const toolsList = [
      ['select', 'pointer', T('ptSelect'), 'railSelect'],
      ['cable:auto', 'zap', T('ptAuto'), 'railAuto'],
      ['cable:straight', 'cable', T('ptStraight'), 'railStraight'],
      ['cable:crossover', 'cableCross', T('ptCrossover'), 'railCross'],
      ['cable:wireless', 'wifi', T('ptWireless'), 'railWifi'],
      ['pdu', 'envelope', T('ptPdu'), 'railPdu'],
      ['note', 'note', T('ptNote'), 'railNote'],
      ['delete', 'trash', T('ptDelete'), 'railDel']
    ].filter((b) => !(isBeg && b[0] === 'cable:wireless'));
    const activeKey = ptMode === 'cable' ? 'cable:' + ptMeta.cable : ptMode;
    let statusTxt = toastMsg;
    if (!statusTxt) {
      if (ptMode === 'place') statusTxt = T('hintPlaceMode', { kind: ptMeta.label || ptMeta.kind });
      else if (ptMode === 'cable') statusTxt = pend ? T('hintCableDst', { src: state.devices[pend.devId].name }) : T('hintCableSrc', { cable: ptMeta.cable });
      else if (ptMode === 'pdu') statusTxt = pend ? T('hintPduDst', { src: state.devices[pend.devId].name }) : T('hintPduSrc');
      else if (ptMode === 'note') statusTxt = T('hintNoteMode');
      else if (ptMode === 'delete') statusTxt = T('hintDeleteMode');
      else statusTxt = T('hintSelectMode');
    }
    $('pt-rail').innerHTML = toolsList.map((b) => {
      const isDel = b[0] === 'delete' && activeKey === 'delete';
      const cls = 'rail-btn' + (isDel ? ' del-active' : activeKey === b[0] ? ' active' : '');
      return '<button class="' + cls + '" data-tool="' + b[0] + '" title="' + esc(b[2]) + '">' + I.svg(b[1], 15) + '<span class="rail-lbl">' + esc(T(b[3])) + '</span></button>';
    }).join('') +
      '<div class="rail-div"></div>' +
      '<button class="rail-btn" id="btn-undo" title="' + esc(T('ptUndo')) + '"' + (histIdx <= 0 ? ' disabled' : '') + '>' + I.svg('undo', 15) + '<span class="rail-lbl">' + esc(T('railUndo')) + '</span></button>' +
      '<button class="rail-btn" id="btn-redo" title="' + esc(T('ptRedo')) + '"' + (histIdx >= history.length - 1 ? ' disabled' : '') + '>' + I.svg('redo', 15) + '<span class="rail-lbl">' + esc(T('railRedo')) + '</span></button>' +
      '<div class="rail-div"></div>' +
      (isBeg ? '' :
        '<button class="rail-btn' + (vlanOverlay ? ' on' : '') + '" id="pt-vlan" title="' + esc(T('ptVlanView')) + '">' + I.svg('layers', 15) + '<span class="rail-lbl">' + esc(T('railVlan')) + '</span></button>' +
        '<button class="rail-btn' + (showZones ? ' active' : '') + '" id="pt-zones" title="' + esc(T('toggleZones')) + '">' + I.svg('grid', 15) + '<span class="rail-lbl">' + esc(T('railZones')) + '</span></button>') +
      '<button class="rail-btn" id="pt-blank" title="' + esc(T('ptBlank')) + '">' + I.svg('clear', 15) + '<span class="rail-lbl">' + esc(T('railBlank')) + '</span></button>';

    $('pt-status').textContent = statusTxt;
    $('btn-undo').addEventListener('click', undo);
    $('btn-redo').addEventListener('click', redo);
    $('pt-rail').querySelectorAll('[data-tool]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.tool;
      if (k.startsWith('cable:')) setPtMode('cable', { cable: k.split(':')[1] });
      else setPtMode(k);
    }));
    if ($('pt-vlan')) {
      $('pt-vlan').addEventListener('click', () => {
        vlanOverlay = !vlanOverlay;
        topology.setVlanOverlay(vlanOverlay);
        renderToolRail();
      });
    }
    if ($('pt-zones')) {
      $('pt-zones').addEventListener('click', () => {
        showZones = !showZones;
        topology.setShowZones(showZones);
        renderToolRail();
      });
    }
    $('pt-blank').addEventListener('click', () => {
      if (!Object.keys(state.devices).length || confirm(T('blankConfirm'))) loadCustomState(M.createBlankState());
    });
  }

  function renderDeviceDock() {
    const core = ['pc', 'laptop', 'switch', 'router'];
    const allItems = [
      ['pc', 'pc', T('dockPc')],
      ['laptop', 'laptop', T('dockLaptop')],
      ['switch', 'switch', T('dockSwitch')],
      ['switch-2950', 'switch-2950', T('dockSw2950')],
      ['l3switch', 'l3switch', T('dockL3Switch')],
      ['router', 'router', T('dockRouter')],
      ['router-1941', 'router-1941', T('dockR1941')],
      ['wireless-router', 'wireless-router', T('dockAp')],
      ['server', 'server', T('dockServer')],
      ['pt-server', 'pt-server', T('dockPtServer')]
    ];
    const items = uiMode === 'beginner' ? allItems.filter((x) => core.includes(x[0])) : allItems;
    $('pt-dock').innerHTML = items.map((x) =>
      '<button class="dock-item' + (ptMode === 'place' && ptMeta.kind === x[0] ? ' active' : '') + '" data-add="' + x[0] + '" data-lbl="' + esc(x[2]) + '">' +
      I.devicePreviewSvg(x[1], 28) + '<span>' + esc(x[2]) + '</span></button>'
    ).join('');
    $('pt-dock').querySelectorAll('[data-add]').forEach((b) => {
      b.addEventListener('click', () => {
        if (ptMode === 'place' && ptMeta.kind === b.dataset.add) setPtMode('select');
        else setPtMode('place', { kind: b.dataset.add, label: b.dataset.lbl });
      });
      b.addEventListener('dblclick', () => {
        const n = Object.keys(state.devices).length;
        const d = M.createDevice(state, b.dataset.add, 190 + (n % 5) * 165, 130 + Math.floor(n / 5) * 140);
        if (d) { dirty = true; state.faultId = null; commitHistory(); setPtMode('select'); refreshViews(); selectDevice(d.id); renderHints(); saveWorkspace(); }
      });
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (wizard.isOpen()) wizard.hide(); else if (tools.isOpen()) tools.hide(); else setPtMode('select'); return; }
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    }
  });

  /* ---------- traffic & animation ---------- */
  function pause() { cur.playing = false; topology.stop(); inspector.setPlaying(false); if (cur.result) topology.showStep(cur.result, cur.idx); }
  function startPlay(from) {
    const r = cur.result; if (!r) return;
    cur.playing = true; inspector.setPlaying(true);
    cur.idx = from; inspector.setCurrent(from);
    topology.play(r, {
      speed, from,
      onStep: (i) => { cur.idx = i; inspector.setCurrent(i); },
      onDone: (res, i) => { cur.playing = false; inspector.setPlaying(false); cur.idx = i >= 0 ? i : res.hops.length - 1; inspector.setCurrent(cur.idx); }
    });
  }
  function recordLog(result) {
    const tm = new Date().toTimeString().slice(0, 8);
    const srcName = state.devices[result.srcId] ? state.devices[result.srcId].name : result.srcId;
    packetLogs.push({
      num: logSeq++, time: tm, srcName,
      dst: result.protocol === 'DHCP' ? 'Broadcast (DHCP)' : result.dstIp + (result.dstPort ? ':' + result.dstPort : ''),
      proto: result.protocol, ok: result.success, layer: result.failedLayer,
      detail: result.success ? 'Delivered (' + result.hops.length + ' hops)' : result.dropReason,
      result
    });
    if (packetLogs.length > 60) packetLogs.shift();
  }
  function showResult(result, skipLog) {
    if (!skipLog) recordLog(result);
    cur = { result, idx: 0, playing: false };
    setOsiExpanded(true);
    inspector.setResult(result, 0);
    startPlay(0);
    if (tools.isOpen()) tools.refresh();
    if (state.lessonId && !resolved) checkLessonProgress(result);
  }
  function runTraffic(p) { showResult(E.simulateTraffic(state, p)); }
  function onTrigger(t) { if (t.result) showResult(t.result); else if (t.srcId) runTraffic(t); }

  /* ---------- state, theme & localization ---------- */
  function renderScenarioSelect() {
    const sel = $('scenario-select');
    const keep = state.lessonId ? ('lesson:' + state.lessonId) : (state.faultId || '');
    const lessonsHtml = '<optgroup label="' + esc(T('grpBeginnerLessons')) + '">' +
      B.lessons.map((ls) => '<option value="lesson:' + ls.id + '">' + esc(T('lessonPrefix', { n: ls.number })) + ' · ' + ls.layerBadge + ' · ' + esc(L.lessonText(ls).title) + '</option>').join('') +
      '</optgroup>';
    const faultsHtml = '<optgroup label="' + esc(T('grpFaultScenarios')) + '">' +
      F.scenarios.map((s) => '<option value="' + s.id + '">#' + s.number + ' · ' + s.layerBadge + ' · ' + esc(L.scenarioText(s).title) + '</option>').join('') +
      '</optgroup>';
    sel.innerHTML = '<option value="">' + esc(T('healthyBaselineOpt')) + '</option>' + lessonsHtml + faultsHtml;
    sel.value = keep;
  }
  function renderHeader() {
    $('brand-logo').innerHTML = I.svg('network', 16);
    $('brand-title').textContent = T('appTitle');
    $('brand-sub').textContent = T('appSubtitle');
    $('btn-break').innerHTML = I.svg('alert', 14) + ' ' + esc(T('btnBreak'));
    $('btn-wizard').innerHTML = I.svg('zap', 14) + ' ' + esc(T('btnWizard'));
    $('btn-tools').innerHTML = I.svg('wrench', 14) + ' ' + esc(T('btnTools'));
    $('btn-reset').innerHTML = I.svg('reset', 14);
    $('btn-reset').title = T('btnReset');
    const isBeg = uiMode === 'beginner';
    const modeBtn = $('btn-mode');
    if (modeBtn) {
      modeBtn.className = 'btn sm' + (isBeg ? ' beg-on' : '');
      modeBtn.innerHTML = I.svg(isBeg ? 'book' : 'sliders', 13) + ' <span class="mode-lbl">' + esc(T(isBeg ? 'modeBeginner' : 'modeFull')) + '</span>';
      modeBtn.title = T(isBeg ? 'modeToFullTitle' : 'modeToBeginnerTitle');
    }
    $('btn-theme').innerHTML = I.svg(theme === 'dark' ? 'sun' : 'moon', 13) + ' <span class="theme-lbl">' + esc(T(theme === 'dark' ? 'themeLight' : 'themeDark')) + '</span>';
    $('btn-right-toggle').innerHTML = I.svg('panelRight', 15);
    $('z-out').innerHTML = I.svg('zoomOut', 13);
    $('z-in').innerHTML = I.svg('zoomIn', 13);
    $('z-fit').textContent = T('fitView');
    $('leg-up').textContent = T('legendUp');
    $('leg-warn').textContent = T('legendWarn');
    $('leg-down').textContent = T('legendDown');
    $('lang-en').classList.toggle('on', L.getLang() === 'en');
    $('lang-lo').classList.toggle('on', L.getLang() === 'lo');

    $('rp-tab-console').innerHTML = I.svg('terminal', 13) + ' ' + esc(T('tabConsole'));
    const sc = F.byId(state.faultId);
    const ls = B.byId(state.lessonId);
    $('rp-tab-hints').innerHTML = I.svg('bulb', 13) + ' ' + esc(T('tabTicketHints')) + ((sc || ls) && !resolved ? ' <span class="fault-dot"></span>' : '');

    const pill = $('status-pill');
    if (ls) {
      if (resolved) { pill.className = 'pill ok'; pill.textContent = T('statusLessonDone', { n: ls.number }); }
      else { pill.className = 'pill info'; pill.textContent = T('statusLesson', { n: ls.number, badge: ls.layerBadge }); }
    } else if (!sc) { pill.className = 'pill ok'; pill.textContent = T('statusHealthy'); }
    else if (resolved) { pill.className = 'pill ok'; pill.textContent = T('statusResolved', { n: sc.number }); }
    else { pill.className = 'pill bad'; pill.textContent = T('statusFault', { n: sc.number, badge: sc.layerBadge }); }
    $('mastered').textContent = solved.size + ' / ' + F.scenarios.length;
    renderScenarioSelect();
    renderTicketStrip();
  }
  function renderTicketStrip() {
    const strip = $('ticket-strip'), sc = F.byId(state.faultId), ls = B.byId(state.lessonId);
    if (!sc && !ls) { strip.style.display = 'none'; strip.innerHTML = ''; return; }
    if (ls) {
      const lt = L.lessonText(ls);
      strip.style.display = 'flex';
      strip.className = 'float-ticket ' + (resolved ? 'resolved' : 'lesson');
      strip.innerHTML = '<span class="pill ' + (resolved ? 'ok' : 'info') + '">' + esc(ls.layerBadge) + '</span>' +
        '<span class="ft-title">' + esc(T('lessonPrefix', { n: ls.number })) + ' · ' + esc(lt.ticketTitle) + '</span>' +
        '<button class="btn sm" id="ft-open">' + esc(T('openHints')) + '</button>';
      strip.querySelector('#ft-open').addEventListener('click', () => setRightTab('hints'));
      return;
    }
    const st = L.scenarioText(sc);
    strip.style.display = 'flex';
    strip.className = 'float-ticket' + (resolved ? ' resolved' : '');
    strip.innerHTML = '<span class="pill ' + (resolved ? 'ok' : 'bad') + '">' + esc(sc.layerBadge) + '</span>' +
      '<span class="ft-title">#' + sc.number + ' · ' + esc(st.ticketTitle) + '</span>' +
      '<button class="btn sm" id="ft-open">' + esc(T('openHints')) + '</button>';
    strip.querySelector('#ft-open').addEventListener('click', () => setRightTab('hints'));
  }
  function renderHints() {
    hints.render({
      scenario: F.byId(state.faultId),
      lesson: B.byId(state.lessonId),
      lessonsList: B.lessons,
      lessonsSolved: solvedLessons.size,
      lessonsTotal: B.lessons.length,
      solvedLessons: Array.from(solvedLessons),
      uiMode,
      hintsUsed, resolved, partial, verifyMessage: verifyMsg,
      solved: solved.size, total: F.scenarios.length
    });
    renderHeader();
  }
  function refreshViews() {
    topology.update(state, M.evaluateAllLinks(state));
    inspector.refresh(state);
    term.refresh();
    if (tools.isOpen()) tools.refresh();
  }
  function checkLessonProgress(lastResult) {
    const ls = B.byId(state.lessonId);
    if (!ls || resolved) return false;
    const v = B.verify(state, { lastResult });
    if (v.ok) {
      resolved = true; partial = null; verifyMsg = v.message; solvedLessons.add(state.lessonId);
      renderHints();
      commitHistory();
      saveWorkspace();
      if (!lastResult && ls.autoTestOnPass) {
        const tp = v.testParams || ls.defaultTest;
        inspector.setParams(tp);
        setTimeout(() => runTraffic(tp), 250);
      }
      return true;
    }
    partial = !!v.partial;
    verifyMsg = v.message || null;
    if (lastResult) { renderHints(); saveWorkspace(); }
    return false;
  }

  function onMutate() {
    dirty = true;
    refreshViews();
    if (state.lessonId && !resolved) {
      if (checkLessonProgress(null)) return;
    } else if (state.faultId && !resolved) {
      const v = F.verify(state);
      if (v.ok) {
        resolved = true; partial = null; verifyMsg = v.message; solved.add(state.faultId);
        renderHints();
        commitHistory();
        saveWorkspace();
        const t = F.byId(state.faultId).defaultTest;
        inspector.setParams(t);
        setTimeout(() => runTraffic(t), 250);
        return;
      }
      partial = v.partial ? v.message : null;
    }
    renderHints();
    commitHistory();
    saveWorkspace();
  }

  function loadCustomState(newState) {
    topology.clear();
    state = newState;
    state.faultId = null;
    state.lessonId = null;
    dirty = false;
    resolved = false; hintsUsed = 0; partial = null; verifyMsg = null;
    cur = { result: null, idx: 0, playing: false };
    inspector.setResult(null);
    inspector.setPlaying(false);
    setPtMode('select');
    refreshViews();
    topology.fitToView();
    term.resetSessions();
    const first = Object.keys(state.devices)[0] || null;
    if (first) selectDevice(first); else term.open(null);
    renderHints();
    resetHistory();
    saveWorkspace();
  }

  function applyLesson(id) {
    const ls = B.byId(id);
    if (!ls) return;
    topology.clear();
    state = ls.setup();
    dirty = false;
    resolved = false; hintsUsed = 0; partial = null; verifyMsg = null;
    cur = { result: null, idx: 0, playing: false };
    inspector.setResult(null);
    inspector.setPlaying(false);
    setPtMode('select');
    refreshViews();
    topology.fitToView();
    inspector.setParams(ls.defaultTest);
    term.resetSessions();
    const first = state.devices['pc-1'] ? 'pc-1' : (Object.keys(state.devices)[0] || null);
    if (first) selectDevice(first); else term.open(null);
    if (window.innerWidth > 768) setRightTab('hints');
    renderHints();
    resetHistory();
    saveWorkspace();
  }

  function applyFault(id) {
    topology.clear();
    state = M.createBaselineState();
    state.lessonId = null;
    if (id) F.inject(state, id);
    dirty = false;
    resolved = false; hintsUsed = 0; partial = null; verifyMsg = null;
    cur = { result: null, idx: 0, playing: false };
    inspector.setResult(null);
    inspector.setPlaying(false);
    setPtMode('select');
    refreshViews();
    if (window.innerWidth <= 768) topology.fitToView();
    else topology.resetView();
    const sc = F.byId(id);
    if (sc) inspector.setParams(sc.defaultTest);
    term.resetSessions();
    renderHints();
    resetHistory();
    saveWorkspace();
  }
  function breakRandom() {
    let id = F.randomId(), guard = 0;
    while (id === state.faultId && guard++ < 20) id = F.randomId();
    applyFault(id);
  }
  function selectDevice(id) { topology.select(id); term.open(id); }

  function setUiMode(m, silent) {
    if (m !== 'beginner' && m !== 'full') return;
    uiMode = m;
    document.documentElement.setAttribute('data-mode', uiMode);
    if (!skipSave) { try { localStorage.setItem(MODE_KEY, uiMode); } catch (e) {} }
    if (uiMode === 'beginner') {
      const core = ['pc', 'laptop', 'switch', 'router'];
      if (ptMode === 'place' && !core.includes(ptMeta.kind)) { ptMode = 'select'; ptMeta = {}; topology.setMode('select'); }
      if (ptMode === 'cable' && ptMeta.cable === 'wireless') { ptMode = 'select'; ptMeta = {}; topology.setMode('select'); }
      if (vlanOverlay) { vlanOverlay = false; topology.setVlanOverlay(false); }
      if (showZones) { showZones = false; topology.setShowZones(false); }
    }
    inspector.setBeginnerMode(uiMode === 'beginner');
    if (!silent) toastMsg = T(uiMode === 'beginner' ? 'toastModeBeginner' : 'toastModeFull');
    renderHeader();
    renderToolRail();
    renderDeviceDock();
    renderHints();
    term.rerender();
  }

  /* ---------- header, zoom & theme wiring ---------- */
  $('scenario-select').addEventListener('change', () => {
    const nextVal = $('scenario-select').value || null;
    if (!confirmDiscard()) {
      $('scenario-select').value = state.lessonId ? ('lesson:' + state.lessonId) : (state.faultId || '');
      return;
    }
    if (nextVal && nextVal.startsWith('lesson:')) applyLesson(nextVal.slice(7));
    else applyFault(nextVal);
  });
  $('btn-break').addEventListener('click', () => { if (confirmDiscard()) breakRandom(); });
  $('btn-reset').addEventListener('click', () => { if (confirmDiscard()) applyFault(null); });
  $('btn-wizard').addEventListener('click', () => wizard.show());
  $('btn-tools').addEventListener('click', () => tools.show());
  $('btn-mode').addEventListener('click', () => setUiMode(uiMode === 'beginner' ? 'full' : 'beginner'));
  $('btn-theme').addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    try { localStorage.setItem('netsim_theme', theme); } catch (e) {}
    renderHeader();
  });
  $('lang-en').addEventListener('click', () => L.setLang('en'));
  $('lang-lo').addEventListener('click', () => L.setLang('lo'));
  $('z-in').addEventListener('click', () => topology.zoomIn());
  $('z-out').addEventListener('click', () => topology.zoomOut());
  $('z-fit').addEventListener('click', () => topology.fitToView());

  L.onChange(() => {
    topology.updateLabels();
    renderHeader();
    renderToolRail();
    renderDeviceDock();
    inspector.rerenderStatic();
    inspector.setExpanded(osiExpanded);
    renderHints();
    term.rerender();
    tools.refresh();
    wizard.refresh();
  });

  window.addEventListener('error', (e) => { console.error('Runtime error:', e.message); });

  restoreWorkspace();
  resetHistory();
  inspector.setBeginnerMode(uiMode === 'beginner');
  if (window.innerWidth <= 768) {
    rightCollapsed = true;
    $('right-pane').classList.add('collapsed');
    $('right-resizer').classList.add('collapsed');
  }
  renderHeader();
  renderToolRail();
  renderDeviceDock();
  refreshViews();
  renderHints();
  if (window.innerWidth <= 768) topology.fitToView();
  const initDev = state.devices['pc-1'] ? 'pc-1' : (Object.keys(state.devices)[0] || null);
  if (initDev) selectDevice(initDev); else term.open(null);
  NS.app = {
    getState: () => state, applyFault, applyLesson, breakRandom, runTraffic, selectDevice, loadCustomState,
    undo, redo, canUndo: () => histIdx > 0, canRedo: () => histIdx < history.length - 1,
    isResolved: () => resolved, getResult: () => cur.result, isDirty: () => dirty,
    getSolvedLessons: () => Array.from(solvedLessons),
    getUiMode: () => uiMode,
    setUiMode: (m) => setUiMode(m),
    toggleUiMode: () => setUiMode(uiMode === 'beginner' ? 'full' : 'beginner'),
    clearAutosave: () => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }
  };
})(window.NetSim);
