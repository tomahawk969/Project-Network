/* Authentic Packet Tracer Desktop App Launcher (8 functional apps) — window.NetSim.desktopPanel */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel, P = () => NS.packetEngine, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  const appByDev = {};
  const subState = {}; // per-device UI substate: browser, wireless, email, editor, cmd

  const APPS = [
    ['ipconfig', 'network', 'dtIpConfig'],
    ['cmd', 'terminal', 'dtCmd'],
    ['browser', 'globe', 'dtWebBrowser'],
    ['wireless', 'wifi', 'dtWireless'],
    ['firewall', 'shield', 'dtFirewall'],
    ['email', 'mail', 'dtEmail'],
    ['editor', 'fileText', 'dtEditor'],
    ['terminal', 'link', 'dtTerminal']
  ];

  function parseHttpUrl(rawUrl) {
    let u = String(rawUrl || '').trim();
    if (!u) return { scheme: 'http', host: '192.168.50.10', path: 'index.html' };
    let scheme = 'http';
    const sm = u.match(/^(https?):\/\//i);
    if (sm) { scheme = sm[1].toLowerCase(); u = u.slice(sm[0].length); }
    const slash = u.indexOf('/');
    const hostPort = (slash >= 0 ? u.slice(0, slash) : u).split(':')[0].trim();
    let path = slash >= 0 ? u.slice(slash + 1).trim() : 'index.html';
    if (!path) path = 'index.html';
    return { scheme, host: hostPort, path };
  }

  function fetchWebPage(state, srcId, rawUrl) {
    const parsed = parseHttpUrl(rawUrl);
    let dstIp = parsed.host, dnsRes = null;
    if (!U.isValidIp(parsed.host)) {
      dnsRes = P().resolveDns(state, srcId, parsed.host);
      if (!dnsRes.ok) {
        return { ok: false, error: dnsRes.error || 'Host Name Unresolved', result: dnsRes.result || null, url: rawUrl };
      }
      dstIp = dnsRes.address;
    }
    const proto = parsed.scheme === 'https' ? 'HTTPS' : 'HTTP';
    const tr = P().simulateTraffic(state, { srcId, protocol: proto, dstIp });
    if (!tr.success) {
      return { ok: false, error: tr.dropReason || 'Request timed out', result: tr, url: rawUrl, ip: dstIp };
    }
    const owner = M.findDeviceByIp(state, dstIp);
    const dev = owner && owner.device;
    if (dev && dev.type === 'pt-server') {
      const ps = M.ensurePtServices(dev);
      const html = (ps.http.files || {})[parsed.path];
      if (html == null) {
        return { ok: true, status: 404, html: '<h2>404 Not Found</h2><p>File <code>' + esc(parsed.path) + '</code> not found on ' + esc(dev.name) + '.</p>', result: tr, url: rawUrl, ip: dstIp };
      }
      return { ok: true, status: 200, html, result: tr, url: rawUrl, ip: dstIp };
    }
    if (dev && dev.type === 'linux-server') {
      return {
        ok: true, status: 200,
        html: '<h1>Welcome to nginx on ' + esc(dev.hostname || dev.name) + '!</h1><p>Ubuntu HTTP Port 80 is reachable and responding cleanly.</p>',
        result: tr, url: rawUrl, ip: dstIp
      };
    }
    return { ok: false, error: 'Connection refused by ' + dstIp, result: tr, url: rawUrl, ip: dstIp };
  }

  function sendMail(state, srcId, msg) {
    const dev = M.ensureHostExtras(state.devices[srcId]);
    const cfg = dev.mailConfig;
    const srvIp = (cfg.outgoing || '').trim();
    if (!U.isValidIp(srvIp)) return { ok: false, error: 'Configure Outgoing Mail Server IP first.' };
    const tr = P().simulateTraffic(state, { srcId, protocol: 'SMTP', dstIp: srvIp, dstPort: 25 });
    if (!tr.success) return { ok: false, error: tr.dropReason, result: tr };
    const owner = M.findDeviceByIp(state, srvIp);
    const srv = owner && owner.device;
    if (!srv || srv.type !== 'pt-server') return { ok: false, error: 'No Mail Server at ' + srvIp, result: tr };
    const ps = M.ensurePtServices(srv);
    if (!ps.email.smtpEnabled) return { ok: false, error: 'SMTP service is disabled on ' + srv.name, result: tr };
    const toAddr = String(msg.to || '').trim();
    const atIdx = toAddr.indexOf('@');
    const rcptUser = atIdx >= 0 ? toAddr.slice(0, atIdx) : toAddr;
    const rcptDom = atIdx >= 0 ? toAddr.slice(atIdx + 1) : ps.email.domain;
    if (rcptDom.toLowerCase() !== (ps.email.domain || '').toLowerCase()) {
      return { ok: false, error: 'Unknown mail domain: ' + rcptDom, result: tr };
    }
    const validUser = (ps.email.users || []).some((u) => u.user === rcptUser);
    if (!validUser) return { ok: false, error: 'Unknown recipient: ' + toAddr, result: tr };
    ps.email.mailboxes[rcptUser] = ps.email.mailboxes[rcptUser] || [];
    ps.email.mailboxes[rcptUser].push({
      id: 'm-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      from: cfg.email || ((cfg.user || dev.name) + '@' + ps.email.domain),
      to: toAddr,
      subject: msg.subject || '(no subject)',
      body: msg.body || '',
      time: new Date().toTimeString().slice(0, 8)
    });
    return { ok: true, result: tr };
  }

  function receiveMail(state, srcId) {
    const dev = M.ensureHostExtras(state.devices[srcId]);
    const cfg = dev.mailConfig;
    const srvIp = (cfg.incoming || '').trim();
    if (!U.isValidIp(srvIp)) return { ok: false, error: 'Configure Incoming Mail Server IP first.' };
    const tr = P().simulateTraffic(state, { srcId, protocol: 'POP3', dstIp: srvIp, dstPort: 110 });
    if (!tr.success) return { ok: false, error: tr.dropReason, result: tr };
    const owner = M.findDeviceByIp(state, srvIp);
    const srv = owner && owner.device;
    if (!srv || srv.type !== 'pt-server') return { ok: false, error: 'No Mail Server at ' + srvIp, result: tr };
    const ps = M.ensurePtServices(srv);
    if (!ps.email.pop3Enabled) return { ok: false, error: 'POP3 service is disabled on ' + srv.name, result: tr };
    const auth = (ps.email.users || []).find((u) => u.user === cfg.user && u.pass === cfg.pass);
    if (!auth) return { ok: false, error: 'POP3 authentication failed for user "' + (cfg.user || '') + '".', result: tr };
    const queued = (ps.email.mailboxes[auth.user] || []).splice(0);
    queued.forEach((m) => dev.mailInbox.push(m));
    return { ok: true, count: queued.length, result: tr };
  }

  function render(root, state, devId, api) {
    const d = state.devices[devId];
    if (!d || (d.type !== 'windows' && d.type !== 'pt-server')) { root.innerHTML = ''; return; }
    M.ensureHostExtras(d);
    const st = subState[devId] = subState[devId] || {
      url: 'http://www.cisco.local/index.html', webRes: null,
      wifiTab: 'connect', apId: null, wifiMsg: null,
      emailTab: 'inbox', emailMsg: null, selMailIdx: -1,
      selFile: Object.keys(d.files)[0] || 'notes.txt', editorMsg: null,
      ptCli: d.type === 'pt-server' ? { session: NS.windowsCli.create(d.id), lines: [{ text: d.name + ' Command Prompt', cls: 'dim' }] } : null
    };
    const app = appByDev[devId] || null;

    if (!app) {
      const grid = APPS.map((a) =>
        '<button class="dt-app" data-app="' + a[0] + '">' +
        '<span class="dt-ico">' + I.svg(a[1], 22) + '</span>' +
        '<span>' + esc(T(a[2])) + '</span></button>'
      ).join('');
      root.innerHTML = '<div class="gui" id="dt-home"><div class="dt-grid">' + grid + '</div></div>';
      root.querySelectorAll('[data-app]').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.app;
        if (k === 'cmd' && d.type === 'windows' && api.openCmd) { api.openCmd(); return; }
        appByDev[devId] = k;
        render(root, state, devId, api);
      }));
      return;
    }

    const meta = APPS.find((a) => a[0] === app) || APPS[0];
    let body = '';
    if (app === 'ipconfig') {
      const f = M.primaryIface(d);
      const isDhcp = !!f.dhcp && d.type === 'windows';
      const fLink = state.links.find((l) => (l.a.dev === d.id && l.a.iface === f.name) || (l.b.dev === d.id && l.b.iface === f.name));
      const linkUp = !!(f.adminUp && fLink && M.evaluateLinkStatus(state, fLink).status === 'up');
      body = '<div class="sec">' +
        '<div class="row"><label>' + esc(T('ttStatus')) + '</label><div class="v"><span class="pill ' + (linkUp ? 'ok' : 'bad') + '">' + esc(T(linkUp ? 'ttUp' : 'ttDown')) + '</span> <span class="pill">' + esc(f.mac) + '</span></div></div>' +
        (d.type === 'windows'
          ? '<div class="row"><label>' + esc(T('ipv4Addr')) + '</label><div class="v"><label><input type="radio" name="dtipm" value="dhcp"' + (isDhcp ? ' checked' : '') + '> ' + esc(T('ipv4Auto')) + '</label><label><input type="radio" name="dtipm" value="static"' + (!isDhcp ? ' checked' : '') + '> ' + esc(T('ipv4Static')) + '</label></div></div>'
          : '') +
        [['ip', 'ipv4Ip'], ['mask', 'ipv4Mask'], ['gateway', 'ipv4Gw'], ['dns', 'ipv4Dns']].map((x) =>
          '<div class="row"><label>' + esc(T(x[1])) + '</label><div class="v"><input type="text" data-dtip="' + x[0] + '" value="' + esc(f[x[0]] && f[x[0]] !== '0.0.0.0' ? f[x[0]] : '') + '" size="17"' + (isDhcp ? ' disabled' : '') + '></div></div>'
        ).join('') +
        '<div class="row"><label></label><div class="v"><button class="btn primary" id="dt-ip-apply">' + esc(T('btnApply')) + '</button></div></div>' +
        (st.ipMsg ? '<div class="formmsg ' + st.ipMsg.cls + '">' + esc(st.ipMsg.text) + '</div>' : '') +
        '</div>';
    } else if (app === 'cmd') {
      const cli = st.ptCli;
      body = '<div class="term win" style="margin:8px;flex:1;min-height:220px"><div class="scroll" id="dt-cmd-sc">' +
        cli.lines.map((l) => '<div class="l ' + (l.cls || 'out') + '">' + (esc(l.text) || '&nbsp;') + '</div>').join('') +
        '</div><div class="inp"><span class="pr">' + esc(d.name) + '&gt; </span><input id="dt-cmd-in" type="text" autocomplete="off" spellcheck="false"></div></div>';
    } else if (app === 'browser') {
      let pageBox = '<div class="empty">' + esc(T('dtBrowserHint')) + '</div>';
      if (st.webRes) {
        if (!st.webRes.ok) {
          pageBox = '<div class="formmsg err" style="margin:8px"><b>HTTP Request Failed:</b> ' + esc(st.webRes.error) + '</div>';
        } else {
          pageBox = '<iframe class="dt-webframe" sandbox="" srcdoc="' + esc('<!doctype html><html><body style="font:13px/1.45 system-ui,sans-serif;padding:10px;background:#fff;color:#0f172a">' + st.webRes.html + '</body></html>') + '"></iframe>';
        }
      }
      body = '<div class="sec"><div style="display:flex;gap:6px;align-items:center">' +
        '<input type="text" id="dt-url" value="' + esc(st.url) + '" style="flex:1" placeholder="http://www.cisco.local/index.html">' +
        '<button class="btn sm primary" id="dt-go">' + esc(T('dtGo')) + '</button></div></div>' +
        '<div style="flex:1;min-height:170px;display:flex;flex-direction:column;padding:6px">' + pageBox + '</div>';
    } else if (app === 'wireless') {
      if (!d.wireless) {
        body = '<div class="empty">' + esc(T('dtNoWireless')) + '</div>';
      } else {
        const aps = Object.values(state.devices).filter((x) => x.type === 'wireless-router' && x.interfaces.WLAN0 && x.interfaces.WLAN0.adminUp !== false);
        const curLink = state.links.find((l) => l.wireless && (l.a.dev === d.id || l.b.dev === d.id));
        const curAp = curLink ? state.devices[curLink.a.dev === d.id ? curLink.b.dev : curLink.a.dev] : null;
        if (!st.apId && aps[0]) st.apId = aps[0].id;
        const selAp = aps.find((x) => x.id === st.apId) || aps[0] || null;
        const macOk = curAp && !M.macFilterBlocks(curAp, M.primaryIface(d).mac);
        body = '<div class="sec"><div class="seg">' +
          ['connect', 'profiles', 'info'].map((t) => '<button data-wtab="' + t + '" class="' + (st.wifiTab === t ? 'on' : '') + '">' + esc(T('dtWifi_' + t)) + '</button>').join('') +
          '</div></div>';
        if (st.wifiTab === 'connect') {
          const apRows = aps.map((ap) =>
            '<tr style="cursor:pointer" data-ap-pick="' + esc(ap.id) + '" class="' + (selAp && selAp.id === ap.id ? 'on' : '') + '">' +
            '<td><b>' + esc(ap.ssidBroadcast === false ? '(hidden)' : ap.ssid) + '</b></td><td>92%</td><td>' + esc(ap.security) + '</td></tr>'
          ).join('');
          body += '<div class="sec"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><span>Available Wireless Networks</span><button class="btn sm" id="dt-wref">' + I.svg('refresh', 12) + ' Refresh</button></div>' +
            '<table class="ntbl"><thead><tr><th>SSID</th><th>Signal</th><th>Security</th></tr></thead><tbody>' +
            (apRows || '<tr><td colspan="3" style="color:var(--mut)">No Wireless AP found</td></tr>') + '</tbody></table>' +
            (selAp && selAp.security !== 'Open' ? '<div class="row" style="margin-top:8px"><label>' + esc(T('wrPassphrase')) + '</label><div class="v"><input type="text" id="dt-wpass" size="16" value="' + esc(selAp.passphrase || '') + '"></div></div>' : '') +
            '<div style="margin-top:8px"><button class="btn sm primary" id="dt-wconn"' + (selAp ? '' : ' disabled') + '>Connect</button></div>' +
            (st.wifiMsg ? '<div class="formmsg ' + st.wifiMsg.cls + '">' + esc(st.wifiMsg.text) + '</div>' : '') + '</div>';
        } else if (st.wifiTab === 'profiles') {
          body += '<div class="sec"><div class="kv"><div><span>Profile:</span><b>' + esc((d.wifi && d.wifi.profile) || 'None') + '</b></div><div><span>SSID:</span><b>' + esc((d.wifi && d.wifi.ssid) || 'None') + '</b></div></div></div>';
        } else {
          body += '<div class="sec"><div class="kv">' +
            '<div><span>Status:</span><b style="color:var(--' + (curAp && macOk ? 'ok' : 'bad') + ')">' + (curAp && macOk ? 'Connected' : curAp ? 'Rejected (MAC Filter)' : 'Disconnected') + '</b></div>' +
            (curAp ? '<div><span>SSID:</span><b>' + esc(curAp.ssid) + '</b></div><div><span>BSSID:</span><b>' + esc(curAp.interfaces.WLAN0.mac) + '</b></div><div><span>Security:</span><b>' + esc(curAp.security) + '</b></div>' : '') +
            '</div></div>';
        }
      }
    } else if (app === 'firewall') {
      const fw = d.firewall;
      const rrows = fw.rules.map((r, i) =>
        '<tr><td>' + esc(r.dir) + '</td><td style="color:var(--' + (r.action === 'allow' ? 'ok' : 'bad') + ')"><b>' + esc(r.action.toUpperCase()) + '</b></td>' +
        '<td class="mono">' + esc(r.proto) + '</td><td class="mono">' + esc(r.remoteIp || 'any') + (r.port ? ':' + r.port : '') + '</td>' +
        '<td><button class="btn sm" data-fw-rm="' + i + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      body = '<div class="sec"><h4>' + esc(T('dtFirewall')) + '</h4>' +
        '<div class="row"><label>Firewall</label><div class="v"><label><input type="checkbox" id="dt-fw-on"' + (fw.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>Rule</label><div class="v">' +
        '<select id="dt-fw-dir"><option value="in">Inbound</option><option value="out">Outbound</option></select>' +
        '<select id="dt-fw-act"><option value="deny">Deny</option><option value="allow">Allow</option></select>' +
        '<select id="dt-fw-proto"><option>IP</option><option>ICMP</option><option>TCP</option><option>UDP</option></select>' +
        '<input type="text" id="dt-fw-ip" placeholder="any or IP" size="11">' +
        '<input type="text" id="dt-fw-port" placeholder="port" size="5">' +
        '<button class="btn sm primary" id="dt-fw-add">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<table class="ntbl" style="margin-top:6px"><thead><tr><th>Dir</th><th>Action</th><th>Proto</th><th>Remote</th><th></th></tr></thead><tbody>' +
        (rrows || '<tr><td colspan="5" style="color:var(--mut)">No rules (default allow)</td></tr>') + '</tbody></table></div>';
    } else if (app === 'email') {
      const cfg = d.mailConfig;
      body = '<div class="sec"><div class="seg">' +
        [['inbox', 'dtMailInbox'], ['compose', 'dtMailCompose'], ['config', 'dtMailCfg']].map((x) =>
          '<button data-mtab="' + x[0] + '" class="' + (st.emailTab === x[0] ? 'on' : '') + '">' + esc(T(x[1])) + '</button>'
        ).join('') + '</div></div>';
      if (st.emailTab === 'config') {
        body += '<div class="sec">' +
          [['name', 'Your Name'], ['email', 'Email Address'], ['incoming', 'Incoming (POP3 IP)'], ['outgoing', 'Outgoing (SMTP IP)'], ['user', 'Username'], ['pass', 'Password']].map((x) =>
            '<div class="row"><label>' + esc(x[1]) + '</label><div class="v"><input type="text" data-mcfg="' + x[0] + '" value="' + esc(cfg[x[0]] || '') + '" size="18"></div></div>'
          ).join('') +
          '<div class="row"><label></label><div class="v"><button class="btn sm primary" id="dt-em-save">' + esc(T('wrSave')) + '</button></div></div></div>';
      } else if (st.emailTab === 'compose') {
        body += '<div class="sec">' +
          '<div class="row"><label>To</label><div class="v"><input type="text" id="dt-em-to" placeholder="staff@lab.local" size="22"></div></div>' +
          '<div class="row"><label>Subject</label><div class="v"><input type="text" id="dt-em-subj" placeholder="Hello" size="22"></div></div>' +
          '<div style="margin:6px 0"><textarea id="dt-em-body" rows="4" style="width:100%" placeholder="Message..."></textarea></div>' +
          '<button class="btn sm primary" id="dt-em-send">' + I.svg('send', 12) + ' Send</button></div>';
      } else {
        const mrows = (d.mailInbox || []).map((m, i) =>
          '<tr style="cursor:pointer" data-m-read="' + i + '"><td class="mono">' + esc(m.from) + '</td><td>' + esc(m.subject) + '</td><td>' + esc(m.time) + '</td></tr>'
        ).join('');
        const selM = d.mailInbox[st.selMailIdx];
        body += '<div class="sec"><button class="btn sm primary" id="dt-em-recv">' + I.svg('refresh', 12) + ' Receive</button>' +
          '<table class="ntbl" style="margin-top:6px"><thead><tr><th>From</th><th>Subject</th><th>Time</th></tr></thead><tbody>' +
          (mrows || '<tr><td colspan="3" style="color:var(--mut)">Inbox empty</td></tr>') + '</tbody></table>' +
          (selM ? '<div style="margin-top:8px;padding:8px;border:1px solid var(--line);border-radius:6px;background:var(--surface)"><b>' + esc(selM.subject) + '</b><br><small style="color:var(--dim)">From: ' + esc(selM.from) + '</small><p style="margin:6px 0 0;white-space:pre-wrap">' + esc(selM.body) + '</p></div>' : '') +
          '</div>';
      }
      if (st.emailMsg) body += '<div class="formmsg ' + st.emailMsg.cls + '">' + esc(st.emailMsg.text) + '</div>';
    } else if (app === 'editor') {
      const fnames = Object.keys(d.files);
      if (!(st.selFile in d.files)) st.selFile = fnames[0] || '';
      const fn = st.selFile;
      body = '<div class="sec"><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        '<select id="dt-ed-pick">' + fnames.map((n) => '<option value="' + esc(n) + '"' + (n === fn ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>' +
        '<input type="text" id="dt-ed-name" value="' + esc(fn || 'notes.txt') + '" size="12">' +
        '<button class="btn sm" id="dt-ed-new">' + esc(T('ptNewFile')) + '</button>' +
        '<button class="btn sm primary" id="dt-ed-save">' + esc(T('wrSave')) + '</button>' +
        '<button class="btn sm" id="dt-ed-del">' + I.svg('clear', 11) + '</button></div></div>' +
        '<div style="padding:8px;flex:1;display:flex;flex-direction:column"><textarea id="dt-ed-body" style="flex:1;min-height:170px;width:100%;font:12px var(--mono)">' + esc(fn ? d.files[fn] : '') + '</textarea>' +
        (st.editorMsg ? '<div class="formmsg ' + st.editorMsg.cls + '" style="margin:6px 0 0">' + esc(st.editorMsg.text) + '</div>' : '') + '</div>';
    } else if (app === 'terminal') {
      const cabled = state.links.map((l) => l.a.dev === d.id ? state.devices[l.b.dev] : l.b.dev === d.id ? state.devices[l.a.dev] : null)
        .filter((x) => x && (x.type === 'cisco-switch' || x.type === 'cisco-l3switch' || x.type === 'cisco-router'));
      body = '<div class="sec"><h4>Direct Console (RS-232)</h4>' +
        (cabled.length
          ? cabled.map((c) => '<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0"><span>' + esc(c.name) + '</span><button class="btn sm primary" data-con-dev="' + esc(c.id) + '">Open Console</button></div>').join('')
          : '<div style="color:var(--mut)">No directly cabled Cisco device.</div>') +
        '</div><div class="sec"><h4>SSH Client (TCP 22)</h4>' +
        '<div class="row"><label>Host IP</label><div class="v"><input type="text" id="dt-ssh-ip" placeholder="192.168.10.1" size="15"></div></div>' +
        '<div class="row"><label>Username</label><div class="v"><input type="text" id="dt-ssh-user" value="admin" size="15"><button class="btn sm primary" id="dt-ssh-go">Connect</button></div></div>' +
        '</div>';
    }

    root.innerHTML = '<div class="gui" id="dt-app-wrap" style="display:flex;flex-direction:column">' +
      '<div class="dt-head"><button class="btn sm" id="dt-back">' + I.svg('arrowLeft', 12) + ' ' + esc(T('dtBack')) + '</button>' +
      '<b>' + esc(T(meta[2])) + '</b></div>' +
      body + '</div>';

    root.querySelector('#dt-back').addEventListener('click', () => { appByDev[devId] = null; render(root, state, devId, api); });

    if (app === 'ipconfig') {
      root.querySelectorAll('input[name=dtipm]').forEach((r) => r.addEventListener('change', () => {
        root.querySelectorAll('[data-dtip]').forEach((i) => { i.disabled = r.value === 'dhcp'; });
      }));
      root.querySelector('#dt-ip-apply').addEventListener('click', () => {
        const f = M.primaryIface(d);
        const modeEl = root.querySelector('input[name=dtipm]:checked');
        const mode = modeEl ? modeEl.value : 'static';
        if (mode === 'dhcp') {
          f.dhcp = true;
          const r = P().simulateTraffic(state, { srcId: d.id, protocol: 'DHCP', mutateDhcp: true });
          api.onTrigger({ result: r }); api.onMutate();
          st.ipMsg = r.dhcpOffer ? { cls: 'ok', text: 'DHCP Lease: ' + f.ip + ' / gw ' + f.gateway } : { cls: 'err', text: 'DHCP Failed: ' + r.dropReason };
          render(root, state, devId, api); return;
        }
        const v = {}; root.querySelectorAll('[data-dtip]').forEach((i) => { v[i.dataset.dtip] = i.value.trim(); });
        if (!U.isValidIp(v.ip) || !U.isValidMask(v.mask) || (v.gateway && !U.isValidIp(v.gateway))) {
          st.ipMsg = { cls: 'err', text: 'Invalid IPv4 settings.' }; render(root, state, devId, api); return;
        }
        Object.assign(f, { dhcp: false, ip: v.ip, mask: v.mask, gateway: v.gateway || null, dns: v.dns || null, dhcpServer: null });
        const dups = M.findDuplicateIps ? M.findDuplicateIps(state, d.id, f.name, v.ip) : [];
        api.onMutate();
        st.ipMsg = dups.length ? { cls: 'err', text: T('dupIpWarn', { ip: v.ip, devs: dups.map((x) => x.device.name).join(', ') }) } : { cls: 'ok', text: T('ptSavedOk') };
        render(root, state, devId, api);
      });
    } else if (app === 'cmd') {
      const inp = root.querySelector('#dt-cmd-in');
      const cli = st.ptCli;
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const cmd = inp.value; inp.value = '';
        cli.lines.push({ text: d.name + '> ' + cmd, cls: 'cmd' });
        const res = NS.windowsCli.execute(state, cli.session, cmd);
        if (res.clear) cli.lines = []; else cli.lines.push(...res.lines);
        if (res.trigger) api.onTrigger(res.trigger);
        if (res.mutated) api.onMutate();
        render(root, state, devId, api);
        const ni = root.querySelector('#dt-cmd-in'); if (ni) ni.focus();
      });
      const sc = root.querySelector('#dt-cmd-sc'); if (sc) sc.scrollTop = sc.scrollHeight;
    } else if (app === 'browser') {
      const runNav = () => {
        st.url = root.querySelector('#dt-url').value.trim();
        st.webRes = fetchWebPage(state, devId, st.url);
        if (st.webRes.result) api.onTrigger({ result: st.webRes.result });
        render(root, state, devId, api);
      };
      root.querySelector('#dt-go').addEventListener('click', runNav);
      root.querySelector('#dt-url').addEventListener('keydown', (e) => { if (e.key === 'Enter') runNav(); });
    } else if (app === 'wireless' && d.wireless) {
      root.querySelectorAll('[data-wtab]').forEach((b) => b.addEventListener('click', () => { st.wifiTab = b.dataset.wtab; st.wifiMsg = null; render(root, state, devId, api); }));
      root.querySelectorAll('[data-ap-pick]').forEach((r) => r.addEventListener('click', () => { st.apId = r.dataset.apPick; render(root, state, devId, api); }));
      const wrf = root.querySelector('#dt-wref'); if (wrf) wrf.addEventListener('click', () => render(root, state, devId, api));
      const wc = root.querySelector('#dt-wconn');
      if (wc) wc.addEventListener('click', () => {
        const ap = state.devices[st.apId]; if (!ap) return;
        const passEl = root.querySelector('#dt-wpass');
        const pass = passEl ? passEl.value : '';
        if (ap.security !== 'Open' && pass !== (ap.passphrase || '')) {
          st.wifiMsg = { cls: 'err', text: 'Incorrect wireless passphrase.' }; render(root, state, devId, api); return;
        }
        state.links = state.links.filter((l) => !(l.wireless && (l.a.dev === d.id || l.b.dev === d.id)));
        M.addLink(state, ap.id, 'WLAN0', d.id, 'Wi-Fi0', 'wireless');
        d.wifi = Object.assign(d.wifi || {}, { ssid: ap.ssid, profile: ap.ssid, signal: '92%', channel: 6, radio: '802.11n' });
        const blocked = M.macFilterBlocks(ap, M.primaryIface(d).mac);
        st.wifiMsg = blocked ? { cls: 'err', text: 'Associated link denied by AP MAC Filter!' } : { cls: 'ok', text: 'Connected to ' + ap.ssid };
        api.onMutate(); render(root, state, devId, api);
      });
    } else if (app === 'firewall') {
      root.querySelector('#dt-fw-on').addEventListener('change', (e) => { d.firewall.enabled = e.target.checked; api.onMutate(); render(root, state, devId, api); });
      root.querySelector('#dt-fw-add').addEventListener('click', () => {
        const dir = root.querySelector('#dt-fw-dir').value;
        const action = root.querySelector('#dt-fw-act').value;
        const proto = root.querySelector('#dt-fw-proto').value;
        const remoteIp = root.querySelector('#dt-fw-ip').value.trim() || 'any';
        const port = root.querySelector('#dt-fw-port').value.trim();
        d.firewall.rules.push({ dir, action, proto, remoteIp, port: port ? Number(port) : '' });
        api.onMutate(); render(root, state, devId, api);
      });
      root.querySelectorAll('[data-fw-rm]').forEach((b) => b.addEventListener('click', () => { d.firewall.rules.splice(+b.dataset.fwRm, 1); api.onMutate(); render(root, state, devId, api); }));
    } else if (app === 'email') {
      root.querySelectorAll('[data-mtab]').forEach((b) => b.addEventListener('click', () => { st.emailTab = b.dataset.mtab; st.emailMsg = null; render(root, state, devId, api); }));
      const sv = root.querySelector('#dt-em-save');
      if (sv) sv.addEventListener('click', () => {
        root.querySelectorAll('[data-mcfg]').forEach((i) => { d.mailConfig[i.dataset.mcfg] = i.value.trim(); });
        st.emailMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); render(root, state, devId, api);
      });
      const sd = root.querySelector('#dt-em-send');
      if (sd) sd.addEventListener('click', () => {
        const res = sendMail(state, devId, { to: root.querySelector('#dt-em-to').value, subject: root.querySelector('#dt-em-subj').value, body: root.querySelector('#dt-em-body').value });
        if (res.result) api.onTrigger({ result: res.result });
        st.emailMsg = res.ok ? { cls: 'ok', text: 'Email sent via SMTP (25/tcp).' } : { cls: 'err', text: res.error };
        if (res.ok) api.onMutate();
        render(root, state, devId, api);
      });
      const rc = root.querySelector('#dt-em-recv');
      if (rc) rc.addEventListener('click', () => {
        const res = receiveMail(state, devId);
        if (res.result) api.onTrigger({ result: res.result });
        st.emailMsg = res.ok ? { cls: 'ok', text: 'Received ' + res.count + ' new message(s) via POP3 (110/tcp).' } : { cls: 'err', text: res.error };
        if (res.ok) api.onMutate();
        render(root, state, devId, api);
      });
      root.querySelectorAll('[data-m-read]').forEach((r) => r.addEventListener('click', () => { st.selMailIdx = +r.dataset.mRead; render(root, state, devId, api); }));
    } else if (app === 'editor') {
      root.querySelector('#dt-ed-pick').addEventListener('change', (e) => { st.selFile = e.target.value; st.editorMsg = null; render(root, state, devId, api); });
      root.querySelector('#dt-ed-new').addEventListener('click', () => {
        const n = 'file' + (Object.keys(d.files).length + 1) + '.txt';
        d.files[n] = ''; st.selFile = n; st.editorMsg = null; api.onMutate(); render(root, state, devId, api);
      });
      root.querySelector('#dt-ed-save').addEventListener('click', () => {
        const n = root.querySelector('#dt-ed-name').value.trim(); if (!n) return;
        d.files[n] = root.querySelector('#dt-ed-body').value;
        st.selFile = n; st.editorMsg = { cls: 'ok', text: 'Saved "' + n + '" (' + d.files[n].length + ' B)' };
        api.onMutate(); render(root, state, devId, api);
      });
      root.querySelector('#dt-ed-del').addEventListener('click', () => {
        if (st.selFile) delete d.files[st.selFile];
        st.selFile = Object.keys(d.files)[0] || ''; st.editorMsg = null; api.onMutate(); render(root, state, devId, api);
      });
    } else if (app === 'terminal') {
      root.querySelectorAll('[data-con-dev]').forEach((b) => b.addEventListener('click', () => api.onFocusDevice && api.onFocusDevice(b.dataset.conDev)));
      root.querySelector('#dt-ssh-go').addEventListener('click', () => {
        const ip = root.querySelector('#dt-ssh-ip').value.trim();
        const user = root.querySelector('#dt-ssh-user').value.trim() || 'admin';
        if (ip && api.openCmdAndRun) api.openCmdAndRun('ssh ' + user + '@' + ip);
      });
    }
  }

  const cfgSecByDev = {};

  function renderHostConfig(root, state, devId, api) {
    const d = state.devices[devId];
    if (!d || (d.type !== 'windows' && d.type !== 'pt-server')) { root.innerHTML = ''; return; }
    const f = M.primaryIface(d);
    if (!f) { root.innerHTML = ''; return; }
    const ifName = f.name;
    if (!cfgSecByDev[devId] || (cfgSecByDev[devId] !== 'global' && cfgSecByDev[devId] !== 'iface')) cfgSecByDev[devId] = 'global';
    const curSec = cfgSecByDev[devId];
    const st = subState[devId] = subState[devId] || {};

    const nav = '<div class="cfg-grp">' + esc(T('cfgCatGlobal')) + '</div>' +
      '<button class="cfg-nav-btn' + (curSec === 'global' ? ' on' : '') + '" data-hsec="global">' + esc(T('cfgSettings')) + '</button>' +
      '<div class="cfg-grp">' + esc(T('cfgCatIface')) + '</div>' +
      '<button class="cfg-nav-btn' + (curSec === 'iface' ? ' on' : '') + '" data-hsec="iface"><span class="cdot ' + (f.adminUp !== false ? 'up' : 'dn') + '"></span>' + esc(ifName) + '</button>';

    let main = '';
    if (curSec === 'global') {
      const isDhcp = !!f.dhcp && d.type === 'windows';
      main = '<div class="sec"><h4>' + esc(T('cfgSettings')) + '</h4>' +
        '<div class="row"><label>' + esc(T('cfgDisplayName')) + '</label><div class="v"><input type="text" id="hc-name" value="' + esc(d.name) + '" size="15"><button class="btn sm primary" id="hc-name-ok">' + esc(T('cfgApply')) + '</button></div></div>' +
        (d.type === 'windows'
          ? '<div class="row"><label>' + esc(T('ipv4Addr')) + '</label><div class="v"><label><input type="radio" name="hcm" value="dhcp"' + (isDhcp ? ' checked' : '') + '> DHCP</label><label><input type="radio" name="hcm" value="static"' + (!isDhcp ? ' checked' : '') + '> Static</label></div></div>'
          : '') +
        '<div class="row"><label>' + esc(T('ipv4Gw')) + '</label><div class="v"><input type="text" id="hc-gw" value="' + esc(f.gateway || '') + '" size="15"' + (isDhcp ? ' disabled' : '') + '></div></div>' +
        '<div class="row"><label>' + esc(T('ipv4Dns')) + '</label><div class="v"><input type="text" id="hc-dns" value="' + esc(f.dns || '') + '" size="15"' + (isDhcp ? ' disabled' : '') + '></div></div>' +
        '<div class="row"><label></label><div class="v"><button class="btn sm primary" id="hc-gapply">' + esc(T('cfgApply')) + '</button></div></div>' +
        '</div>';
    } else {
      const isDhcp = !!f.dhcp && d.type === 'windows';
      main = '<div class="sec"><h4>' + esc(ifName) + '</h4>' +
        '<div class="row"><label>MAC</label><div class="v"><span class="pill">' + esc(f.mac || '—') + '</span></div></div>' +
        '<div class="row"><label>' + esc(T('cfgPortStatus')) + '</label><div class="v"><label><input type="checkbox" id="hc-up"' + (f.adminUp !== false ? ' checked' : '') + '> On</label></div></div>' +
        '<div class="row"><label>' + esc(T('ipv4Ip')) + '</label><div class="v"><input type="text" id="hc-ip" value="' + esc(f.ip && f.ip !== '0.0.0.0' ? f.ip : '') + '" size="15"' + (isDhcp ? ' disabled' : '') + '></div></div>' +
        '<div class="row"><label>' + esc(T('ipv4Mask')) + '</label><div class="v"><input type="text" id="hc-mask" value="' + esc(f.mask || '255.255.255.0') + '" size="15"' + (isDhcp ? ' disabled' : '') + '></div></div>' +
        (d.wireless ? '<div class="row"><label>SSID</label><div class="v"><input type="text" id="hc-ssid" value="' + esc((d.wifi && d.wifi.ssid) || '') + '" size="15"></div></div>' : '') +
        '<div class="row"><label></label><div class="v"><button class="btn sm primary" id="hc-ifapply">' + esc(T('cfgApply')) + '</button></div></div>' +
        '</div>';
    }

    root.innerHTML = '<div class="gui cfg-split" id="ptsgui">' +
      '<div class="cfg-nav">' + nav + '</div>' +
      '<div class="cfg-main">' + main + (st.cfgMsg ? '<div class="formmsg ' + st.cfgMsg.cls + '">' + esc(st.cfgMsg.text) + '</div>' : '') + '</div>' +
      '</div>';

    root.querySelectorAll('[data-hsec]').forEach((b) => b.addEventListener('click', () => {
      cfgSecByDev[devId] = b.dataset.hsec; st.cfgMsg = null; renderHostConfig(root, state, devId, api);
    }));
    if (curSec === 'global') {
      root.querySelector('#hc-name-ok').addEventListener('click', () => {
        const nm = root.querySelector('#hc-name').value.trim(); if (!nm) return;
        d.name = nm; if (d.hostname != null) d.hostname = nm;
        st.cfgMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderHostConfig(root, state, devId, api);
      });
      root.querySelectorAll('input[name=hcm]').forEach((r) => r.addEventListener('change', () => {
        const dh = r.value === 'dhcp';
        root.querySelector('#hc-gw').disabled = dh; root.querySelector('#hc-dns').disabled = dh;
      }));
      root.querySelector('#hc-gapply').addEventListener('click', () => {
        const rEl = root.querySelector('input[name=hcm]:checked');
        if (rEl && rEl.value === 'dhcp') {
          f.dhcp = true;
          const res = P().simulateTraffic(state, { srcId: d.id, protocol: 'DHCP', mutateDhcp: true });
          api.onTrigger({ result: res }); api.onMutate();
          st.cfgMsg = res.dhcpOffer ? { cls: 'ok', text: 'DHCP: ' + f.ip } : { cls: 'err', text: res.dropReason };
          renderHostConfig(root, state, devId, api); return;
        }
        const gw = root.querySelector('#hc-gw').value.trim(), dns = root.querySelector('#hc-dns').value.trim();
        if ((gw && !U.isValidIp(gw)) || (dns && !U.isValidIp(dns))) { st.cfgMsg = { cls: 'err', text: 'Invalid Gateway/DNS IP.' }; renderHostConfig(root, state, devId, api); return; }
        f.dhcp = false; f.gateway = gw || null; f.dns = dns || null;
        st.cfgMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderHostConfig(root, state, devId, api);
      });
    } else {
      root.querySelector('#hc-up').addEventListener('change', (e) => {
        f.adminUp = e.target.checked; st.cfgMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderHostConfig(root, state, devId, api);
      });
      root.querySelector('#hc-ifapply').addEventListener('click', () => {
        const ip = root.querySelector('#hc-ip').value.trim(), mask = root.querySelector('#hc-mask').value.trim();
        if (!U.isValidIp(ip) || !U.isValidMask(mask)) { st.cfgMsg = { cls: 'err', text: 'Invalid IP/Mask.' }; renderHostConfig(root, state, devId, api); return; }
        f.dhcp = false; f.ip = ip; f.mask = mask; f.dhcpServer = null;
        const ssEl = root.querySelector('#hc-ssid');
        if (ssEl && d.wifi) d.wifi.ssid = ssEl.value.trim() || d.wifi.ssid;
        const dups = M.findDuplicateIps ? M.findDuplicateIps(state, d.id, f.name, ip) : [];
        api.onMutate();
        st.cfgMsg = dups.length ? { cls: 'err', text: T('dupIpWarn', { ip, devs: dups.map((x) => x.device.name).join(', ') }) } : { cls: 'ok', text: T('ptSavedOk') };
        renderHostConfig(root, state, devId, api);
      });
    }
  }

  NS.desktopPanel = {
    render,
    renderHostConfig,
    fetchWebPage,
    sendMail,
    receiveMail,
    reset() {
      Object.keys(appByDev).forEach((k) => delete appByDev[k]);
      Object.keys(subState).forEach((k) => delete subState[k]);
      Object.keys(cfgSecByDev).forEach((k) => delete cfgSecByDev[k]);
    }
  };
})(window.NetSim);
