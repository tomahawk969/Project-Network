/* Multi-device terminal / Config GUI / Guided Practice panel — window.NetSim.terminalPanel */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  function cliFor(d) {
    if (d.type === 'windows') return NS.windowsCli;
    if (d.type === 'cisco-switch' || d.type === 'cisco-l3switch' || d.type === 'cisco-router') return NS.ciscoCli;
    if (d.type === 'linux-server') return NS.linuxCli;
    return null;
  }
  const OS_KEYS = { windows: 'osWindows', 'cisco-switch': 'osCisco', 'cisco-l3switch': 'osCisco', 'cisco-router': 'osCisco', 'linux-server': 'osLinux', 'wireless-router': 'osWeb', 'pt-server': 'osPtServer' };
  const CHIPS = {
    windows: ['ipconfig', 'ipconfig /all', 'ping 192.168.50.10', 'nslookup www.cisco.local', 'tracert 192.168.50.10', 'arp -a', 'ipconfig /release', 'ipconfig /renew', 'netsh wlan show interfaces', 'netsh wlan show networks mode=bssid', 'help'],
    'cisco-switch': ['enable', 'configure terminal', 'show ip interface brief', 'show vlan brief', 'show interface trunk', 'show vtp status', 'show port-security', 'show running-config', '?'],
    'cisco-l3switch': ['enable', 'configure terminal', 'ip routing', 'show ip interface brief', 'show vlan brief', 'show ip route', 'show running-config', '?'],
    'cisco-router': ['enable', 'configure terminal', 'show ip interface brief', 'show ip route', 'show running-config', 'show arp', 'ping 192.168.50.10', '?'],
    'linux-server': ['ip addr', 'ss -tulpn', 'sudo ufw status', 'systemctl status oracle-listener', 'systemctl status nginx', 'ping 192.168.10.10', 'help']
  };
  const CHIPS_BEGINNER = {
    windows: ['ipconfig', 'ipconfig /all', 'ping 192.168.50.10', 'help'],
    'cisco-switch': ['enable', 'configure terminal', 'show ip interface brief', '?'],
    'cisco-l3switch': ['enable', 'configure terminal', 'show ip interface brief', '?'],
    'cisco-router': ['enable', 'configure terminal', 'show ip interface brief', 'show ip route', 'ping 192.168.50.10', '?'],
    'linux-server': ['ip addr', 'ping 192.168.10.10', 'help']
  };

  function create(root, api) {
    let sel = 'pc-1', strict = true;
    const bufs = {}, tabOf = {};
    let animTimer = null;
    let practice = null; // { steps: [], idx: 0 }

    function buf(id) {
      if (!bufs[id]) {
        const d = api.getState().devices[id], cli = cliFor(d);
        const lines = [];
        if (d.type === 'windows') lines.push({ text: 'Microsoft Windows [Version 10.0.19045.3693]', cls: 'dim' }, { text: '(c) Microsoft Corporation. All rights reserved. — type "help" for supported commands', cls: 'dim' }, { text: '', cls: 'out' });
        else if (cli === NS.ciscoCli) lines.push({ text: d.name + ' — Cisco IOS Software, ' + (d.type === 'cisco-router' ? '1841 (C1841-ADVIPSERVICESK9-M)' : 'C2960 (C2960-LANBASEK9-M)'), cls: 'dim' }, { text: 'Press "?" for help. Strict Syntax Mode forces full (non-abbreviated) commands, like the exam.', cls: 'dim' }, { text: '', cls: 'out' });
        else if (cli) lines.push({ text: 'Ubuntu 22.04.4 LTS (GNU/Linux 5.15.0-97-generic x86_64) — type "help" for supported commands', cls: 'dim' }, { text: '', cls: 'out' });
        bufs[id] = { cli, session: cli ? cli.create(id) : null, lines, hist: [], hi: 0 };
      }
      return bufs[id];
    }
    function tab() {
      const d = api.getState().devices[sel];
      if (!d) return 'term';
      if (tabOf[sel]) return tabOf[sel];
      if (d.type === 'windows') return 'desktop';
      if (d.type === 'pt-server') return 'services';
      if (d.type === 'wireless-router') return 'gui';
      return 'term';
    }

    function practiceHtml() {
      if (!practice) return '';
      const done = practice.idx >= practice.steps.length;
      if (done) {
        return '<div class="practice-bar ok" id="tp-practice"><span>' + I.svg('check', 13) + ' <b>' + esc(T('wizPracticeDone')) + '</b> (' + practice.steps.length + '/' + practice.steps.length + ')</span><button class="btn sm" id="tp-prac-exit">' + esc(T('wizPracticeExit')) + '</button></div>';
      }
      const cur = practice.steps[practice.idx];
      const needSwitch = cur.deviceId !== sel;
      const explain = NS.autoConfigWizard ? NS.autoConfigWizard.explainStep(cur) : '';
      return '<div class="practice-bar" id="tp-practice">' +
        '<div class="pr-top"><span class="pill warn">' + esc(T('wizPracticeTitle')) + ' · ' + (practice.idx + 1) + '/' + practice.steps.length + '</span>' +
        '<span>' + esc(T('wizPracticeNext', { dev: cur.deviceName })) + '</span>' +
        (needSwitch ? '<button class="btn sm primary" id="tp-prac-sw">' + esc(T('wizSwitchDev', { dev: cur.deviceName })) + '</button>' : '') +
        '<button class="btn sm" id="tp-prac-exit" style="margin-left:auto">' + esc(T('wizPracticeExit')) + '</button></div>' +
        '<div class="pr-cmd"><code>' + esc(cur.cmd) + '</code> <span class="pr-exp">' + esc(explain) + '</span></div>' +
        '</div>';
    }

    function renderFrame() {
      const st = api.getState(), d = sel ? st.devices[sel] : null;
      if (!d) {
        root.innerHTML = '<div class="empty">' + esc(T('noDeviceSel')) + '</div>';
        return;
      }
      const t = tab();
      const tabs = d.type === 'windows'
        ? [['physical', T('tabPhysical')], ['config', T('tabPtConfig')], ['desktop', T('tabDesktop')], ['term', T('tabCmd')]]
        : d.type === 'wireless-router'
          ? [['physical', T('tabPhysical')], ['config', T('tabPtConfig')], ['gui', T('tabWebAdmin')]]
          : d.type === 'pt-server'
            ? [['physical', T('tabPhysical')], ['config', T('tabPtConfig')], ['services', T('tabPtServicesOnly')], ['desktop', T('tabDesktop')]]
            : (d.type === 'cisco-switch' || d.type === 'cisco-l3switch' || d.type === 'cisco-router')
              ? [['physical', T('tabPhysical')], ['config', T('tabConfigGui')], ['term', T('tabTerm')]]
              : [['physical', T('tabPhysical')], ['term', T('tabTerm')]];
      let h = '<div class="tabs">' + tabs.map((x) => '<div class="tab ' + (x[0] === t ? 'on' : '') + '" data-tab="' + x[0] + '">' + esc(x[1]) + '</div>').join('') +
        '<div class="right"><span class="pill">' + I.svg(d.type === 'wireless-router' ? 'wifi' : 'terminal', 12) + ' ' + esc(d.name) + ' · ' + esc(T(OS_KEYS[d.type])) + '</span>' +
        '<button class="btn sm" id="tp-wiz" title="' + esc(T('btnWizard')) + '">' + I.svg('zap', 12) + ' ' + esc(T('btnWizShort')) + '</button>' +
        (cliFor(d) === NS.ciscoCli && t === 'term' ? '<button class="btn sm ' + (strict ? 'on' : '') + '" id="tp-strict" title="' + esc(T('strictTitle')) + '">' + I.svg('shield', 13) + ' ' + esc(T(strict ? 'strictOn' : 'strictOff')) + '</button>' : '') + '</div></div>';
      if (t === 'term' && d.poweredOn !== false) {
        const isBeg = api.isBeginnerMode ? api.isBeginnerMode() : false;
        const chipList = (isBeg && CHIPS_BEGINNER[d.type]) ? CHIPS_BEGINNER[d.type] : (CHIPS[d.type] || []);
        h += practiceHtml() +
          '<div class="chips">' + chipList.filter((c) => !(c.startsWith('netsh') && !d.wireless)).map((c) => '<span class="chip" data-chip="' + esc(c) + '">' + esc(c) + '</span>').join('') + '</div>' +
          '<div class="term ' + (d.type === 'linux-server' ? 'linux' : cliFor(d) === NS.ciscoCli ? 'cisco' : 'win') + '"><div class="scroll" id="tp-scroll"></div><div class="inp"><span class="pr" id="tp-pr"></span><input id="tp-in" type="text" autocomplete="off" spellcheck="false" aria-label="terminal input"></div></div>';
      } else h += '<div id="tp-gui" style="display:flex;flex-direction:column;flex:1;min-height:0"></div>';
      root.innerHTML = h;
      bind(); paintBody();
    }

    function paintTerm() {
      const b = buf(sel), st = api.getState(), sc = root.querySelector('#tp-scroll'); if (!sc) return;
      sc.innerHTML = b.lines.map((l) => '<div class="l ' + (l.cls || 'out') + '">' + (esc(l.text) || '&nbsp;') + '</div>').join('');
      sc.scrollTop = sc.scrollHeight;
      root.querySelector('#tp-pr').textContent = b.cli.prompt(st, b.session) + ' ';
    }
    function paintBody() {
      const st = api.getState(), d = st.devices[sel], t = tab();
      if (!d) return;
      if (d.poweredOn === false && t !== 'physical') {
        const box = root.querySelector('#tp-gui');
        if (box) {
          box.innerHTML = '<div class="gui"><div class="empty" style="display:flex;flex-direction:column;gap:10px;align-items:center">' +
            I.svg('power', 26) + '<div>' + esc(T('physOffNotice')) + '</div>' +
            '<button class="btn primary" id="tp-go-phys">' + esc(T('physOpenTab')) + '</button></div></div>';
          box.querySelector('#tp-go-phys').addEventListener('click', () => { tabOf[sel] = 'physical'; renderFrame(); });
        }
        return;
      }
      if (t === 'term') paintTerm();
      else if (t === 'physical' && NS.physicalPanel) {
        NS.physicalPanel.render(root.querySelector('#tp-gui'), st, sel, {
          onMutate: () => api.onMutate(),
          onOpenInterface: (ifName) => {
            if (NS.ciscoConfigGui) NS.ciscoConfigGui.selectInterface(sel, ifName);
            tabOf[sel] = 'config';
            renderFrame();
          }
        });
      }
      else if (t === 'desktop' && NS.desktopPanel) {
        NS.desktopPanel.render(root.querySelector('#tp-gui'), st, sel, {
          onMutate: () => api.onMutate(),
          onTrigger: (tr) => api.onTrigger(tr),
          onFocusDevice: (id) => api.onFocusDevice && api.onFocusDevice(id),
          openCmd: () => { tabOf[sel] = 'term'; renderFrame(); const i = root.querySelector('#tp-in'); if (i) i.focus(); },
          openCmdAndRun: (cmd) => { tabOf[sel] = 'term'; renderFrame(); run(cmd); const i = root.querySelector('#tp-in'); if (i) i.focus(); }
        });
      }
      else if (t === 'config' && d.type === 'windows' && NS.desktopPanel) NS.desktopPanel.renderHostConfig(root.querySelector('#tp-gui'), st, sel, { onMutate: () => api.onMutate(), onTrigger: (tr) => api.onTrigger(tr) });
      else if (t === 'config' && d.type === 'pt-server' && NS.desktopPanel) NS.desktopPanel.renderHostConfig(root.querySelector('#tp-gui'), st, sel, { onMutate: () => api.onMutate(), onTrigger: (tr) => api.onTrigger(tr) });
      else if (t === 'config' && d.type === 'wireless-router' && NS.wirelessGui) NS.wirelessGui.renderConfig(root.querySelector('#tp-gui'), st, sel, { onMutate: () => api.onMutate() });
      else if (t === 'services' && d.type === 'pt-server' && NS.ptServerGui) NS.ptServerGui.renderServices(root.querySelector('#tp-gui'), st, sel, { onMutate: () => api.onMutate() });
      else if (t === 'config') NS.ciscoConfigGui.render(root.querySelector('#tp-gui'), st, sel, { runCliBatch, onMutate: () => api.onMutate() });
      else if (t === 'status') NS.wirelessGui.renderStatus(root.querySelector('#tp-gui'), st, sel);
      else if (d.type === 'wireless-router') NS.wirelessGui.renderGui(root.querySelector('#tp-gui'), st, sel, { onMutate: () => api.onMutate() });
      else if (d.type === 'pt-server' && NS.ptServerGui) NS.ptServerGui.renderServices(root.querySelector('#tp-gui'), st, sel, { onMutate: () => api.onMutate() });
      else renderWinGui(root.querySelector('#tp-gui'), d);
    }

    function renderWinGui(box, d, msg) {
      const f = M.primaryIface(d);
      box.innerHTML = '<div class="gui"><div class="bar"><span class="pill">' + I.svg('network', 12) + ' ' + esc(f.name) + '</span><div class="url">Internet Protocol Version 4 (TCP/IPv4)</div></div>' +
        '<div class="sec"><div class="row"><label>' + esc(T('ipv4Addr')) + '</label><div class="v"><label><input type="radio" name="wm" value="dhcp"' + (f.dhcp ? ' checked' : '') + '> ' + esc(T('ipv4Auto')) + '</label><label><input type="radio" name="wm" value="static"' + (!f.dhcp ? ' checked' : '') + '> ' + esc(T('ipv4Static')) + '</label></div></div>' +
        [['ip', 'ipv4Ip'], ['mask', 'ipv4Mask'], ['gateway', 'ipv4Gw'], ['dns', 'ipv4Dns']].map((x) => '<div class="row"><label>' + esc(T(x[1])) + '</label><div class="v"><input type="text" data-k="' + x[0] + '" value="' + esc(f[x[0]] && f[x[0]] !== '0.0.0.0' ? f[x[0]] : '') + '" size="18"' + (f.dhcp ? ' disabled' : '') + '></div></div>').join('') +
        '</div>' + (msg ? '<div class="formmsg ' + msg.cls + '">' + esc(msg.text) + '</div>' : '') +
        '<div class="sticky-save"><button class="btn primary" id="wg-apply">' + esc(T('btnApply')) + '</button><span class="kv" style="color:var(--mut)">' + esc(T('ipv4Equiv')) + '</span></div></div>';
      box.querySelectorAll('input[name=wm]').forEach((r) => r.addEventListener('change', () => {
        box.querySelectorAll('[data-k]').forEach((i) => { i.disabled = r.value === 'dhcp'; });
      }));
      box.querySelector('#wg-apply').addEventListener('click', () => {
        const mode = box.querySelector('input[name=wm]:checked').value;
        if (mode === 'dhcp') {
          f.dhcp = true;
          const r = NS.packetEngine.simulateTraffic(api.getState(), { srcId: d.id, protocol: 'DHCP', mutateDhcp: true });
          api.onTrigger({ result: r }); api.onMutate();
          renderWinGui(box, d, r.dhcpOffer ? { cls: 'ok', text: 'Lease obtained: ' + f.ip + ' / gateway ' + f.gateway + ' (DHCP server ' + f.dhcpServer + ')' } : { cls: 'err', text: 'DHCP request failed: ' + r.dropReason });
          return;
        }
        const v = {}; box.querySelectorAll('[data-k]').forEach((i) => { v[i.dataset.k] = i.value.trim(); });
        if (!U.isValidIp(v.ip)) return renderWinGui(box, d, { cls: 'err', text: 'Invalid IP address.' });
        if (!U.isValidMask(v.mask)) return renderWinGui(box, d, { cls: 'err', text: 'Invalid subnet mask.' });
        if (v.gateway && !U.isValidIp(v.gateway)) return renderWinGui(box, d, { cls: 'err', text: 'Invalid default gateway.' });
        Object.assign(f, { dhcp: false, ip: v.ip, mask: v.mask, gateway: v.gateway || null, dns: v.dns || null, dhcpServer: null });
        const dups = M.findDuplicateIps ? M.findDuplicateIps(api.getState(), d.id, f.name, v.ip) : [];
        api.onMutate();
        if (dups.length) {
          renderWinGui(box, d, { cls: 'err', text: T('dupIpWarn', { ip: v.ip, devs: dups.map((x) => x.device.name).join(', ') }) });
        } else {
          renderWinGui(box, d, { cls: 'ok', text: 'Settings applied.' });
        }
      });
    }

    function checkPracticeProgress(line, out) {
      if (!practice || practice.idx >= practice.steps.length) return;
      const cur = practice.steps[practice.idx];
      if (cur.deviceId !== sel) return;
      const clean = line.trim().replace(/\s+/g, ' ').toLowerCase();
      const target = cur.cmd.trim().replace(/\s+/g, ' ').toLowerCase();
      const hasErr = out.lines.some((l) => l.cls === 'err' || /\[EXAM STRICT SYNTAX\]/.test(l.text));
      if (!hasErr && clean === target) {
        practice.idx++;
        const next = practice.steps[practice.idx];
        if (next && next.deviceId !== sel) {
          if (api.onFocusDevice) api.onFocusDevice(next.deviceId);
          else open(next.deviceId);
        } else {
          renderFrame();
          const i = root.querySelector('#tp-in');
          if (i) i.focus();
        }
      }
    }

    function run(line, opts) {
      const b = buf(sel), st = api.getState();
      if (st.devices[sel] && st.devices[sel].poweredOn === false) {
        b.lines.push({ text: T('physOffNotice'), cls: 'err' });
        paintTerm(); return;
      }
      b.lines.push({ text: b.cli.prompt(st, b.session) + ' ' + line, cls: 'cmd' });
      if (line.trim()) { b.hist.push(line); b.hi = b.hist.length; }
      const out = b.cli.execute(st, b.session, line, opts || { strict });
      if (out.clear) b.lines = []; else b.lines.push(...out.lines);
      paintTerm();
      if (out.trigger) api.onTrigger(out.trigger);
      if (out.mutated) api.onMutate();
      checkPracticeProgress(line, out);
    }

    /* Execute a batch of IOS commands through ciscoCli (used by Config GUI) */
    function runCliBatch(deviceId, cmds) {
      const b = buf(deviceId), st = api.getState();
      if (!b || !b.cli) return { transcript: [] };
      const transcript = [];
      let mutated = false;
      // Ensure clean starting mode so `enable` / `configure terminal` work reliably
      if (b.cli === NS.ciscoCli && b.session.mode !== 'user' && cmds[0] === 'enable') {
        b.session.mode = 'priv';
      }
      cmds.forEach((cmd) => {
        if (b.cli === NS.ciscoCli && cmd === 'enable' && b.session.mode === 'priv') return;
        const p = b.cli.prompt(st, b.session);
        const lineStr = p + ' ' + cmd;
        b.lines.push({ text: lineStr, cls: 'cmd' });
        transcript.push(lineStr);
        const out = b.cli.execute(st, b.session, cmd, { strict: false });
        if (out.lines && out.lines.length) {
          b.lines.push(...out.lines);
          out.lines.forEach((l) => transcript.push(l.text));
        }
        if (out.mutated) mutated = true;
      });
      if (sel === deviceId && tab() === 'term') paintTerm();
      if (mutated) api.onMutate();
      return { transcript };
    }

    /* Animated step-by-step execution across devices (Auto-Apply & Watch CLI) */
    function stopAnim() { if (animTimer) { clearTimeout(animTimer); animTimer = null; } }
    function runAnimated(steps, onDone) {
      stopAnim();
      practice = null;
      let i = 0;
      function tick() {
        if (i >= steps.length) {
          animTimer = null;
          if (onDone) onDone();
          return;
        }
        const s = steps[i++];
        if (!api.getState().devices[s.deviceId]) { tick(); return; }
        tabOf[s.deviceId] = 'term';
        if (sel !== s.deviceId) {
          if (api.onFocusDevice) api.onFocusDevice(s.deviceId);
          else open(s.deviceId);
        }
        const b = buf(s.deviceId), st = api.getState();
        if (b.cli === NS.ciscoCli && s.cmd === 'enable' && b.session.mode !== 'user') {
          b.session.mode = 'priv';
          paintTerm();
          animTimer = setTimeout(tick, 120);
          return;
        }
        if (b.cli === NS.ciscoCli && s.cmd === 'configure terminal' && b.session.mode !== 'priv') {
          b.session.mode = 'priv';
        }
        run(s.cmd, { strict: false });
        animTimer = setTimeout(tick, 250);
      }
      tick();
    }

    function startPractice(steps) {
      stopAnim();
      if (!steps || !steps.length) return;
      practice = { steps: steps.slice(), idx: 0 };
      const resetDevs = new Set();
      practice.steps.forEach((st) => {
        if (resetDevs.has(st.deviceId)) return;
        resetDevs.add(st.deviceId);
        const b = buf(st.deviceId);
        if (b && b.cli === NS.ciscoCli && st.cmd === 'enable' && b.session) {
          b.session.mode = 'user'; b.session.ifName = null; b.session.vlanId = null; b.session.dhcpPoolKey = null;
        }
      });
      const first = practice.steps[0];
      tabOf[first.deviceId] = 'term';
      if (api.onFocusDevice) api.onFocusDevice(first.deviceId);
      else open(first.deviceId);
      renderFrame();
      const inp = root.querySelector('#tp-in');
      if (inp) inp.focus();
    }

    function bind() {
      root.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { tabOf[sel] = t.dataset.tab; renderFrame(); }));
      const wb = root.querySelector('#tp-wiz');
      if (wb) wb.addEventListener('click', () => api.onOpenWizard && api.onOpenWizard());
      const sb = root.querySelector('#tp-strict');
      if (sb) sb.addEventListener('click', () => { strict = !strict; renderFrame(); const inp = root.querySelector('#tp-in'); if (inp) inp.focus(); });
      const swBtn = root.querySelector('#tp-prac-sw');
      if (swBtn && practice && practice.steps[practice.idx]) {
        swBtn.addEventListener('click', () => {
          const nid = practice.steps[practice.idx].deviceId;
          tabOf[nid] = 'term';
          if (api.onFocusDevice) api.onFocusDevice(nid); else open(nid);
        });
      }
      const exBtn = root.querySelector('#tp-prac-exit');
      if (exBtn) exBtn.addEventListener('click', () => { practice = null; renderFrame(); });

      const inp = root.querySelector('#tp-in');
      if (inp) {
        const b = buf(sel);
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { const v = inp.value; inp.value = ''; run(v); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); if (b.hi > 0) { b.hi--; inp.value = b.hist[b.hi] || ''; } }
          else if (e.key === 'ArrowDown') { e.preventDefault(); if (b.hi < b.hist.length - 1) { b.hi++; inp.value = b.hist[b.hi]; } else { b.hi = b.hist.length; inp.value = ''; } }
          else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); b.lines = []; paintTerm(); }
        });
        root.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { inp.value = c.dataset.chip; inp.focus(); }));
        root.querySelector('.term').addEventListener('click', () => { if (!window.getSelection().toString()) inp.focus(); });
      }
    }

    function open(id) { sel = id; renderFrame(); const i = root.querySelector('#tp-in'); if (i) i.focus(); }
    function refresh() {
      const st = api.getState();
      if (sel && !st.devices[sel]) { sel = Object.keys(st.devices)[0] || null; renderFrame(); return; }
      const t = tab();
      if (t === 'term' && sel) paintTerm();
      else if ((t === 'status' || (t === 'config' && st.devices[sel] && st.devices[sel].type !== 'pt-server')) && sel) paintBody();
    }
    function resetSessions() {
      stopAnim();
      practice = null;
      Object.keys(bufs).forEach((k) => delete bufs[k]);
      NS.wirelessGui.resetDraft();
      if (NS.ptServerGui) NS.ptServerGui.reset();
      if (NS.desktopPanel) NS.desktopPanel.reset();
      if (NS.physicalPanel) NS.physicalPanel.reset();
      if (NS.ciscoConfigGui) NS.ciscoConfigGui.reset();
      renderFrame();
    }
    return { open, refresh, resetSessions, rerender: renderFrame, runCliBatch, runAnimated, startPractice, getSelected: () => sel };
  }
  NS.terminalPanel = { create };
})(window.NetSim);
