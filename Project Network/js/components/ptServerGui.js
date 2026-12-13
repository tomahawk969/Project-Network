/* Cisco Packet Tracer Server-PT GUI (Config + 9-Service Sidebar) — window.NetSim.ptServerGui */
window.NetSim = window.NetSim || {};
(function (NS) {
  const U = NS.ipUtils, M = NS.networkModel, I = NS.icons;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const T = (k, v) => NS.i18n.t(k, v);

  const svcOfDev = {};
  const editFileOfDev = {};
  const tftpPreviewOfDev = {};
  let statusMsg = null;

  const SERVICES = [
    ['http', 'HTTP'], ['dhcp', 'DHCP'], ['dns', 'DNS'], ['syslog', 'SYSLOG'],
    ['tftp', 'TFTP'], ['ftp', 'FTP'], ['email', 'EMAIL'], ['aaa', 'AAA'], ['ntp', 'NTP']
  ];

  function renderConfig(root, state, devId, api) {
    const d = state.devices[devId];
    if (!d || d.type !== 'pt-server') { root.innerHTML = ''; return; }
    const f = d.interfaces[d.primary || 'FastEthernet0'];
    let html = '<div class="gui" id="ptsgui">' +
      '<div class="sec"><h4>' + esc(T('cfgGlobal')) + '</h4>' +
      '<div class="row"><label>' + esc(T('cfgHostname')) + '</label><div class="v"><input type="text" id="ptc-name" value="' + esc(d.name) + '" size="18"><button class="btn sm primary" id="ptc-name-save">' + esc(T('cfgApply')) + '</button></div></div>' +
      '</div>' +
      '<div class="sec"><h4>' + esc(T('ptIpTab')) + ' (' + esc(f.name) + ')</h4>' +
      '<div class="row"><label>' + esc(T('cfgPortStatus')) + '</label><div class="v"><label><input type="checkbox" id="ptc-up"' + (f.adminUp !== false ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label> <span class="pill">' + esc(f.mac) + '</span></div></div>' +
      '<div class="row"><label>' + esc(T('ipv4Ip')) + '</label><div class="v"><input type="text" id="pts-ip" value="' + esc(f.ip || '') + '" size="16"></div></div>' +
      '<div class="row"><label>' + esc(T('ipv4Mask')) + '</label><div class="v"><input type="text" id="pts-mask" value="' + esc(f.mask || '255.255.255.0') + '" size="16"></div></div>' +
      '<div class="row"><label>' + esc(T('ipv4Gw')) + '</label><div class="v"><input type="text" id="pts-gw" value="' + esc(f.gateway || '') + '" size="16"></div></div>' +
      '<div class="row"><label>' + esc(T('ipv4Dns')) + '</label><div class="v"><input type="text" id="pts-dns" value="' + esc(f.dns || '') + '" size="16"></div></div>' +
      '<div class="row"><label></label><div class="v"><button class="btn primary" id="pts-ip-apply">' + esc(T('btnApply')) + '</button></div></div>' +
      '</div>' +
      (statusMsg ? '<div class="formmsg ' + statusMsg.cls + '">' + esc(statusMsg.text) + '</div>' : '') +
      '</div>';
    root.innerHTML = html;

    root.querySelector('#ptc-name-save').addEventListener('click', () => {
      const nm = root.querySelector('#ptc-name').value.trim();
      if (!nm) return;
      d.name = nm; d.hostname = nm;
      statusMsg = { cls: 'ok', text: T('ptSavedOk') };
      api.onMutate(); renderConfig(root, state, devId, api);
    });
    root.querySelector('#ptc-up').addEventListener('change', (e) => {
      f.adminUp = e.target.checked;
      statusMsg = { cls: 'ok', text: T('ptSavedOk') };
      api.onMutate(); renderConfig(root, state, devId, api);
    });
    root.querySelector('#pts-ip-apply').addEventListener('click', () => {
      const ip = root.querySelector('#pts-ip').value.trim();
      const mask = root.querySelector('#pts-mask').value.trim();
      const gw = root.querySelector('#pts-gw').value.trim();
      const dns = root.querySelector('#pts-dns').value.trim();
      if (!U.isValidIp(ip) || !U.isValidMask(mask) || (gw && !U.isValidIp(gw)) || (dns && !U.isValidIp(dns))) {
        statusMsg = { cls: 'err', text: 'Invalid IPv4 settings.' };
        renderConfig(root, state, devId, api); return;
      }
      f.ip = ip; f.mask = mask; f.gateway = gw || null; f.dns = dns || null;
      const dups = M.findDuplicateIps ? M.findDuplicateIps(state, d.id, f.name, ip) : [];
      statusMsg = dups.length
        ? { cls: 'err', text: T('dupIpWarn', { ip, devs: dups.map((x) => x.device.name).join(', ') }) }
        : { cls: 'ok', text: T('ptSavedOk') };
      api.onMutate(); renderConfig(root, state, devId, api);
    });
  }

  function renderServices(root, state, devId, api) {
    const d = state.devices[devId];
    if (!d || d.type !== 'pt-server') { root.innerHTML = ''; return; }
    const ps = M.ensurePtServices(d);
    const f = d.interfaces[d.primary || 'FastEthernet0'];
    const curSvc = svcOfDev[devId] || 'http';

    let bodyHtml = '';
    if (curSvc === 'http') {
      const files = ps.http.files || {};
      const ef = editFileOfDev[devId];
      const rows = Object.keys(files).map((fn) =>
        '<tr><td class="mono">' + esc(fn) + '</td><td>' + files[fn].length + ' B</td>' +
        '<td style="white-space:nowrap"><button class="btn sm" data-http-edit="' + esc(fn) + '">' + esc(T('ptEdit')) + '</button> ' +
        '<button class="btn sm" data-http-del="' + esc(fn) + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      bodyHtml = '<div class="sec"><h4>' + esc(T('ptHttpTitle')) + '</h4>' +
        '<div class="row"><label>HTTP (80)</label><div class="v"><label><input type="checkbox" id="pts-http-on"' + (ps.http.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>HTTPS (443)</label><div class="v"><label><input type="checkbox" id="pts-https-on"' + (ps.http.httpsEnabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '</div><div class="sec"><h4>' + esc(T('ptFileManager')) + '</h4>' +
        '<table class="ntbl"><thead><tr><th>' + esc(T('ptFileName')) + '</th><th>Size</th><th></th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="3" style="color:var(--mut)">Empty</td></tr>') + '</tbody></table>' +
        '<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap"><input type="text" id="pts-http-newname" placeholder="page.html" size="14"><button class="btn sm primary" id="pts-http-new">' + esc(T('ptNewFile')) + '</button></div>' +
        (ef != null && (ef in files)
          ? '<div style="margin-top:8px;border-top:1px solid var(--line);padding-top:8px"><div class="kv" style="margin-bottom:4px"><span>Editing:</span><b>' + esc(ef) + '</b></div>' +
            '<textarea id="pts-http-editor" rows="5" style="width:100%;font:11.5px var(--mono)">' + esc(files[ef]) + '</textarea>' +
            '<div style="display:flex;gap:6px;margin-top:5px"><button class="btn sm primary" id="pts-http-savefile">' + esc(T('wrSave')) + '</button>' +
            '<button class="btn sm" id="pts-http-closefile">' + esc(T('cfgClearCli')) + '</button></div></div>'
          : '') + '</div>';
    } else if (curSvc === 'dhcp') {
      const p0 = ps.dhcp.pools[0] || { name: 'serverPool', gateway: '192.168.50.1', dns: (f && f.ip) || '', startIp: '192.168.50.100', mask: '255.255.255.0', maxUsers: 50 };
      const poolRows = (ps.dhcp.pools || []).map((p, idx) =>
        '<tr><td class="mono">' + esc(p.name) + '</td><td class="mono">' + esc(p.startIp) + '</td><td class="mono">' + esc(p.gateway) + '</td>' +
        '<td style="white-space:nowrap"><button class="btn sm" data-pool-load="' + idx + '">' + esc(T('ptEdit')) + '</button> ' +
        (ps.dhcp.pools.length > 1 ? '<button class="btn sm" data-pool-rm="' + idx + '">' + I.svg('clear', 11) + '</button>' : '') + '</td></tr>'
      ).join('');
      bodyHtml = '<div class="sec"><h4>' + esc(T('ptDhcpTitle')) + '</h4>' +
        '<div class="row"><label>DHCP</label><div class="v"><label><input type="checkbox" id="pts-dhcp-on"' + (ps.dhcp.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>Pool Name</label><div class="v"><input type="text" id="pts-dhcp-pool" value="' + esc(p0.name) + '" size="14"></div></div>' +
        '<div class="row"><label>Gateway</label><div class="v"><input type="text" id="pts-dhcp-gw" value="' + esc(p0.gateway || '') + '" size="15"></div></div>' +
        '<div class="row"><label>DNS Server</label><div class="v"><input type="text" id="pts-dhcp-dns" value="' + esc(p0.dns || '') + '" size="15"></div></div>' +
        '<div class="row"><label>Start IP</label><div class="v"><input type="text" id="pts-dhcp-start" value="' + esc(p0.startIp || '') + '" size="15"></div></div>' +
        '<div class="row"><label>Subnet Mask</label><div class="v"><input type="text" id="pts-dhcp-mask" value="' + esc(p0.mask || '255.255.255.0') + '" size="15"></div></div>' +
        '<div class="row"><label>Max Users</label><div class="v"><input type="text" id="pts-dhcp-max" value="' + esc(p0.maxUsers || 50) + '" size="6">' +
        '<button class="btn sm primary" id="pts-dhcp-add">' + esc(T('wrAddBtn')) + '</button><button class="btn sm" id="pts-dhcp-save">' + esc(T('wrSave')) + '</button></div></div>' +
        '</div><div class="sec"><table class="ntbl"><thead><tr><th>Pool</th><th>Start IP</th><th>Gateway</th><th></th></tr></thead><tbody>' + poolRows + '</tbody></table></div>';
    } else if (curSvc === 'dns') {
      const recRows = (ps.dns.records || []).map((r, idx) =>
        '<tr><td class="mono">' + esc(r.name) + '</td><td class="mono">' + esc(r.type || 'A') + '</td><td class="mono">' + esc(r.target || r.ip) + '</td>' +
        '<td><button class="btn sm" data-dns-rm="' + idx + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      bodyHtml = '<div class="sec"><h4>' + esc(T('ptDnsTitle')) + '</h4>' +
        '<div class="row"><label>DNS (53/udp)</label><div class="v"><label><input type="checkbox" id="pts-dns-on"' + (ps.dns.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>' + esc(T('ptAddRecord')) + '</label><div class="v">' +
        '<select id="pts-dns-type"><option value="A">A Record</option><option value="CNAME">CNAME</option></select>' +
        '<input type="text" id="pts-dns-name" placeholder="app.cisco.local" size="13">' +
        '<input type="text" id="pts-dns-ip" placeholder="192.168.50.10" size="13">' +
        '<button class="btn sm primary" id="pts-dns-add">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<table class="ntbl" style="margin-top:6px"><thead><tr><th>Name</th><th>Type</th><th>Address / Host</th><th></th></tr></thead><tbody>' +
        (recRows || '<tr><td colspan="4" style="color:var(--mut)">No DNS records</td></tr>') + '</tbody></table></div>';
    } else if (curSvc === 'syslog') {
      const lrows = (ps.syslog.logs || []).slice().reverse().map((l) =>
        '<tr><td class="mono">' + esc(l.time) + '</td><td class="mono">' + esc(l.host) + '</td><td class="mono" style="word-break:break-word">' + esc(l.msg) + '</td></tr>'
      ).join('');
      bodyHtml = '<div class="sec"><h4>SYSLOG (UDP 514)</h4>' +
        '<div class="row"><label>Syslog</label><div class="v"><label><input type="checkbox" id="pts-sys-on"' + (ps.syslog.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label>' +
        '<button class="btn sm" id="pts-sys-clear" style="margin-left:auto">' + esc(T('capClear')) + '</button></div></div>' +
        '<table class="ntbl" style="margin-top:6px"><thead><tr><th>Time</th><th>Host</th><th>Message</th></tr></thead><tbody>' +
        (lrows || '<tr><td colspan="3" style="color:var(--mut)">No syslog messages. Use "logging ' + esc((f && f.ip) || 'IP') + '" on a router/switch.</td></tr>') +
        '</tbody></table></div>';
    } else if (curSvc === 'tftp') {
      const tf = ps.tftp.files || {};
      const trows = Object.keys(tf).map((fn) =>
        '<tr><td class="mono">' + esc(fn) + '</td><td>' + tf[fn].length + ' B</td>' +
        '<td style="white-space:nowrap"><button class="btn sm" data-tftp-view="' + esc(fn) + '">' + esc(T('ptView')) + '</button> ' +
        '<button class="btn sm" data-tftp-rm="' + esc(fn) + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      const pv = tftpPreviewOfDev[devId];
      bodyHtml = '<div class="sec"><h4>TFTP (UDP 69)</h4>' +
        '<div class="row"><label>TFTP</label><div class="v"><label><input type="checkbox" id="pts-tftp-on"' + (ps.tftp.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div style="display:flex;gap:6px;margin:6px 0;flex-wrap:wrap"><input type="text" id="pts-tftp-name" placeholder="config.txt" size="14"><button class="btn sm primary" id="pts-tftp-add">' + esc(T('ptNewFile')) + '</button></div>' +
        '<table class="ntbl"><thead><tr><th>' + esc(T('ptFileName')) + '</th><th>Size</th><th></th></tr></thead><tbody>' +
        (trows || '<tr><td colspan="3" style="color:var(--mut)">No files</td></tr>') + '</tbody></table>' +
        (pv && (pv in tf) ? '<pre style="margin:8px 0 0;padding:8px;background:#090d13;color:#cbd5e1;border:1px solid var(--line);border-radius:6px;font:11.5px var(--mono);max-height:160px;overflow:auto">' + esc(tf[pv]) + '</pre>' : '') +
        '</div>';
    } else if (curSvc === 'ftp') {
      const urows = (ps.ftp.users || []).map((u, i) =>
        '<tr><td class="mono">' + esc(u.user) + '</td><td class="mono">' + (u.r ? 'R' : '') + (u.w ? 'W' : '') + (u.d ? 'D' : '') + '</td>' +
        '<td><button class="btn sm" data-ftpu-rm="' + i + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      const frows = Object.keys(ps.ftp.files || {}).map((fn) =>
        '<tr><td class="mono">' + esc(fn) + '</td><td>' + ps.ftp.files[fn].length + ' B</td>' +
        '<td><button class="btn sm" data-ftpf-rm="' + esc(fn) + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      bodyHtml = '<div class="sec"><h4>FTP (TCP 21)</h4>' +
        '<div class="row"><label>FTP</label><div class="v"><label><input type="checkbox" id="pts-ftp-on"' + (ps.ftp.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>User</label><div class="v"><input type="text" id="pts-ftp-u" placeholder="user" size="8"><input type="text" id="pts-ftp-p" placeholder="pass" size="8">' +
        '<label><input type="checkbox" id="pts-ftp-r" checked>R</label><label><input type="checkbox" id="pts-ftp-w" checked>W</label><label><input type="checkbox" id="pts-ftp-d" checked>D</label>' +
        '<button class="btn sm primary" id="pts-ftp-uadd">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<table class="ntbl"><thead><tr><th>Username</th><th>Perms</th><th></th></tr></thead><tbody>' + urows + '</tbody></table></div>' +
        '<div class="sec"><h4>' + esc(T('ptFileManager')) + '</h4><table class="ntbl"><thead><tr><th>' + esc(T('ptFileName')) + '</th><th>Size</th><th></th></tr></thead><tbody>' +
        (frows || '<tr><td colspan="3" style="color:var(--mut)">Empty</td></tr>') + '</tbody></table></div>';
    } else if (curSvc === 'email') {
      const mrows = (ps.email.users || []).map((u, i) => {
        const cnt = ((ps.email.mailboxes || {})[u.user] || []).length;
        return '<tr><td class="mono">' + esc(u.user) + '@' + esc(ps.email.domain) + '</td><td>' + cnt + '</td>' +
          '<td><button class="btn sm" data-emu-rm="' + i + '">' + I.svg('clear', 11) + '</button></td></tr>';
      }).join('');
      bodyHtml = '<div class="sec"><h4>EMAIL (SMTP 25 / POP3 110)</h4>' +
        '<div class="row"><label>SMTP (25)</label><div class="v"><label><input type="checkbox" id="pts-em-smtp"' + (ps.email.smtpEnabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>POP3 (110)</label><div class="v"><label><input type="checkbox" id="pts-em-pop3"' + (ps.email.pop3Enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>Domain</label><div class="v"><input type="text" id="pts-em-dom" value="' + esc(ps.email.domain) + '" size="14"><button class="btn sm primary" id="pts-em-set">Set</button></div></div>' +
        '<div class="row"><label>User</label><div class="v"><input type="text" id="pts-em-u" placeholder="username" size="9"><input type="text" id="pts-em-p" placeholder="password" size="9"><button class="btn sm primary" id="pts-em-uadd">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<table class="ntbl" style="margin-top:6px"><thead><tr><th>Address</th><th>Mail</th><th></th></tr></thead><tbody>' + mrows + '</tbody></table></div>';
    } else if (curSvc === 'aaa') {
      const crows = (ps.aaa.clients || []).map((c, i) =>
        '<tr><td>' + esc(c.name) + '</td><td class="mono">' + esc(c.ip) + '</td><td>' + esc(c.type) + '</td>' +
        '<td><button class="btn sm" data-aaac-rm="' + i + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      const urows = (ps.aaa.users || []).map((u, i) =>
        '<tr><td class="mono">' + esc(u.user) + '</td><td><button class="btn sm" data-aaau-rm="' + i + '">' + I.svg('clear', 11) + '</button></td></tr>'
      ).join('');
      bodyHtml = '<div class="sec"><h4>AAA (RADIUS / TACACS+)</h4>' +
        '<div class="row"><label>AAA</label><div class="v"><label><input type="checkbox" id="pts-aaa-on"' + (ps.aaa.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>Client</label><div class="v"><input type="text" id="pts-aaa-cn" placeholder="Switch-1" size="8"><input type="text" id="pts-aaa-cip" placeholder="192.168.10.2" size="11"><input type="text" id="pts-aaa-csec" placeholder="secret" size="7"><select id="pts-aaa-ct"><option>RADIUS</option><option>TACACS</option></select><button class="btn sm primary" id="pts-aaa-cadd">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<table class="ntbl"><thead><tr><th>Client</th><th>IP</th><th>Type</th><th></th></tr></thead><tbody>' + crows + '</tbody></table></div>' +
        '<div class="sec"><h4>Users</h4><div class="row"><label>Account</label><div class="v"><input type="text" id="pts-aaa-un" placeholder="user" size="10"><input type="text" id="pts-aaa-up" placeholder="pass" size="10"><button class="btn sm primary" id="pts-aaa-uadd">' + esc(T('wrAddBtn')) + '</button></div></div>' +
        '<table class="ntbl"><thead><tr><th>Username</th><th></th></tr></thead><tbody>' + urows + '</tbody></table></div>';
    } else if (curSvc === 'ntp') {
      bodyHtml = '<div class="sec"><h4>NTP (UDP 123)</h4>' +
        '<div class="row"><label>NTP</label><div class="v"><label><input type="checkbox" id="pts-ntp-on"' + (ps.ntp.enabled ? ' checked' : '') + '> ' + esc(T('wrEnabled')) + '</label></div></div>' +
        '<div class="row"><label>Date</label><div class="v"><input type="text" id="pts-ntp-d" value="' + esc(ps.ntp.date || '2026-12-13') + '" size="12"></div></div>' +
        '<div class="row"><label>Time</label><div class="v"><input type="text" id="pts-ntp-t" value="' + esc(ps.ntp.time || '12:00:00') + '" size="12"><button class="btn sm primary" id="pts-ntp-save">' + esc(T('cfgApply')) + '</button></div></div>' +
        '</div>';
    }

    const navHtml = SERVICES.map((s) =>
      '<button class="' + (s[0] === curSvc ? 'on' : '') + '" data-svc="' + s[0] + '">' + esc(s[1]) + '</button>'
    ).join('');

    root.innerHTML = '<div class="gui svc-layout" id="ptsgui">' +
      '<div class="svc-nav">' + navHtml + '</div>' +
      '<div class="svc-body">' + bodyHtml + (statusMsg ? '<div class="formmsg ' + statusMsg.cls + '">' + esc(statusMsg.text) + '</div>' : '') + '</div>' +
      '</div>';

    root.querySelectorAll('[data-svc]').forEach((b) => b.addEventListener('click', () => {
      svcOfDev[devId] = b.dataset.svc; statusMsg = null; renderServices(root, state, devId, api);
    }));

    if (curSvc === 'http') {
      root.querySelector('#pts-http-on').addEventListener('change', (e) => { ps.http.enabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-https-on').addEventListener('change', (e) => { ps.http.httpsEnabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-http-new').addEventListener('click', () => {
        const fn = root.querySelector('#pts-http-newname').value.trim();
        if (!fn) return;
        if (!(fn in ps.http.files)) ps.http.files[fn] = '<h2>' + esc(fn) + '</h2><p>Created on Server-PT.</p>';
        editFileOfDev[devId] = fn; statusMsg = null; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-http-edit]').forEach((b) => b.addEventListener('click', () => { editFileOfDev[devId] = b.dataset.httpEdit; renderServices(root, state, devId, api); }));
      root.querySelectorAll('[data-http-del]').forEach((b) => b.addEventListener('click', () => {
        delete ps.http.files[b.dataset.httpDel];
        if (editFileOfDev[devId] === b.dataset.httpDel) delete editFileOfDev[devId];
        api.onMutate(); renderServices(root, state, devId, api);
      }));
      const sf = root.querySelector('#pts-http-savefile');
      if (sf) sf.addEventListener('click', () => {
        ps.http.files[editFileOfDev[devId]] = root.querySelector('#pts-http-editor').value;
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      const cf = root.querySelector('#pts-http-closefile');
      if (cf) cf.addEventListener('click', () => { delete editFileOfDev[devId]; renderServices(root, state, devId, api); });
    } else if (curSvc === 'dhcp') {
      const readPool = () => {
        const name = root.querySelector('#pts-dhcp-pool').value.trim() || 'pool1';
        const gateway = root.querySelector('#pts-dhcp-gw').value.trim();
        const dns = root.querySelector('#pts-dhcp-dns').value.trim();
        const startIp = root.querySelector('#pts-dhcp-start').value.trim();
        const mask = root.querySelector('#pts-dhcp-mask').value.trim();
        const maxUsers = +root.querySelector('#pts-dhcp-max').value || 50;
        if (!U.isValidIp(startIp) || !U.isValidMask(mask) || (gateway && !U.isValidIp(gateway)) || (dns && !U.isValidIp(dns))) return null;
        return { name, gateway, dns, startIp, mask, maxUsers };
      };
      root.querySelector('#pts-dhcp-on').addEventListener('change', (e) => { ps.dhcp.enabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-dhcp-add').addEventListener('click', () => {
        const p = readPool(); if (!p) { statusMsg = { cls: 'err', text: 'Invalid DHCP fields.' }; renderServices(root, state, devId, api); return; }
        const ex = ps.dhcp.pools.find((x) => x.name === p.name);
        if (ex) Object.assign(ex, p); else ps.dhcp.pools.push(p);
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelector('#pts-dhcp-save').addEventListener('click', () => {
        const p = readPool(); if (!p) { statusMsg = { cls: 'err', text: 'Invalid DHCP fields.' }; renderServices(root, state, devId, api); return; }
        if (ps.dhcp.pools.length) Object.assign(ps.dhcp.pools[0], p); else ps.dhcp.pools.push(p);
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-pool-load]').forEach((b) => b.addEventListener('click', () => {
        const p = ps.dhcp.pools[+b.dataset.poolLoad]; if (!p) return;
        root.querySelector('#pts-dhcp-pool').value = p.name;
        root.querySelector('#pts-dhcp-gw').value = p.gateway || '';
        root.querySelector('#pts-dhcp-dns').value = p.dns || '';
        root.querySelector('#pts-dhcp-start').value = p.startIp || '';
        root.querySelector('#pts-dhcp-mask').value = p.mask || '255.255.255.0';
        root.querySelector('#pts-dhcp-max').value = p.maxUsers || 50;
      }));
      root.querySelectorAll('[data-pool-rm]').forEach((b) => b.addEventListener('click', () => {
        ps.dhcp.pools.splice(+b.dataset.poolRm, 1); api.onMutate(); renderServices(root, state, devId, api);
      }));
    } else if (curSvc === 'dns') {
      root.querySelector('#pts-dns-on').addEventListener('change', (e) => { ps.dns.enabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-dns-add').addEventListener('click', () => {
        const tp = root.querySelector('#pts-dns-type').value;
        const name = root.querySelector('#pts-dns-name').value.trim().toLowerCase();
        const val = root.querySelector('#pts-dns-ip').value.trim();
        if (!name || !val || (tp === 'A' && !U.isValidIp(val))) { statusMsg = { cls: 'err', text: 'Invalid DNS record.' }; renderServices(root, state, devId, api); return; }
        const rec = tp === 'A' ? { name, type: 'A', ip: val } : { name, type: 'CNAME', ip: val, target: val };
        const idx = ps.dns.records.findIndex((r) => r.name.toLowerCase() === name);
        if (idx >= 0) ps.dns.records[idx] = rec; else ps.dns.records.push(rec);
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-dns-rm]').forEach((b) => b.addEventListener('click', () => {
        ps.dns.records.splice(+b.dataset.dnsRm, 1); api.onMutate(); renderServices(root, state, devId, api);
      }));
    } else if (curSvc === 'syslog') {
      root.querySelector('#pts-sys-on').addEventListener('change', (e) => { ps.syslog.enabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-sys-clear').addEventListener('click', () => { ps.syslog.logs = []; api.onMutate(); renderServices(root, state, devId, api); });
    } else if (curSvc === 'tftp') {
      root.querySelector('#pts-tftp-on').addEventListener('change', (e) => { ps.tftp.enabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-tftp-add').addEventListener('click', () => {
        const fn = root.querySelector('#pts-tftp-name').value.trim(); if (!fn) return;
        ps.tftp.files[fn] = ps.tftp.files[fn] || ('! ' + fn + '\n');
        tftpPreviewOfDev[devId] = fn; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-tftp-view]').forEach((b) => b.addEventListener('click', () => { tftpPreviewOfDev[devId] = b.dataset.tftpView; renderServices(root, state, devId, api); }));
      root.querySelectorAll('[data-tftp-rm]').forEach((b) => b.addEventListener('click', () => { delete ps.tftp.files[b.dataset.tftpRm]; api.onMutate(); renderServices(root, state, devId, api); }));
    } else if (curSvc === 'ftp') {
      root.querySelector('#pts-ftp-on').addEventListener('change', (e) => { ps.ftp.enabled = e.target.checked; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-ftp-uadd').addEventListener('click', () => {
        const user = root.querySelector('#pts-ftp-u').value.trim(), pass = root.querySelector('#pts-ftp-p').value;
        if (!user || !pass) return;
        const entry = { user, pass, r: root.querySelector('#pts-ftp-r').checked, w: root.querySelector('#pts-ftp-w').checked, d: root.querySelector('#pts-ftp-d').checked };
        ps.ftp.users = ps.ftp.users.filter((x) => x.user !== user).concat(entry);
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-ftpu-rm]').forEach((b) => b.addEventListener('click', () => { ps.ftp.users.splice(+b.dataset.ftpuRm, 1); api.onMutate(); renderServices(root, state, devId, api); }));
      root.querySelectorAll('[data-ftpf-rm]').forEach((b) => b.addEventListener('click', () => { delete ps.ftp.files[b.dataset.ftpfRm]; api.onMutate(); renderServices(root, state, devId, api); }));
    } else if (curSvc === 'email') {
      root.querySelector('#pts-em-smtp').addEventListener('change', (e) => { ps.email.smtpEnabled = e.target.checked; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-em-pop3').addEventListener('change', (e) => { ps.email.pop3Enabled = e.target.checked; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-em-set').addEventListener('click', () => {
        const dom = root.querySelector('#pts-em-dom').value.trim(); if (!dom) return;
        ps.email.domain = dom; statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelector('#pts-em-uadd').addEventListener('click', () => {
        const user = root.querySelector('#pts-em-u').value.trim(), pass = root.querySelector('#pts-em-p').value;
        if (!user || !pass) return;
        ps.email.users = ps.email.users.filter((x) => x.user !== user).concat({ user, pass });
        ps.email.mailboxes[user] = ps.email.mailboxes[user] || [];
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-emu-rm]').forEach((b) => b.addEventListener('click', () => { ps.email.users.splice(+b.dataset.emuRm, 1); api.onMutate(); renderServices(root, state, devId, api); }));
    } else if (curSvc === 'aaa') {
      root.querySelector('#pts-aaa-on').addEventListener('change', (e) => { ps.aaa.enabled = e.target.checked; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-aaa-cadd').addEventListener('click', () => {
        const name = root.querySelector('#pts-aaa-cn').value.trim(), ip = root.querySelector('#pts-aaa-cip').value.trim(), secret = root.querySelector('#pts-aaa-csec').value, type = root.querySelector('#pts-aaa-ct').value;
        if (!name || !U.isValidIp(ip) || !secret) return;
        ps.aaa.clients.push({ name, ip, secret, type }); api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelector('#pts-aaa-uadd').addEventListener('click', () => {
        const user = root.querySelector('#pts-aaa-un').value.trim(), pass = root.querySelector('#pts-aaa-up').value;
        if (!user || !pass) return;
        ps.aaa.users.push({ user, pass }); api.onMutate(); renderServices(root, state, devId, api);
      });
      root.querySelectorAll('[data-aaac-rm]').forEach((b) => b.addEventListener('click', () => { ps.aaa.clients.splice(+b.dataset.aaacRm, 1); api.onMutate(); renderServices(root, state, devId, api); }));
      root.querySelectorAll('[data-aaau-rm]').forEach((b) => b.addEventListener('click', () => { ps.aaa.users.splice(+b.dataset.aaauRm, 1); api.onMutate(); renderServices(root, state, devId, api); }));
    } else if (curSvc === 'ntp') {
      root.querySelector('#pts-ntp-on').addEventListener('change', (e) => { ps.ntp.enabled = e.target.checked; api.onMutate(); renderServices(root, state, devId, api); });
      root.querySelector('#pts-ntp-save').addEventListener('click', () => {
        ps.ntp.date = root.querySelector('#pts-ntp-d').value.trim();
        ps.ntp.time = root.querySelector('#pts-ntp-t').value.trim();
        statusMsg = { cls: 'ok', text: T('ptSavedOk') }; api.onMutate(); renderServices(root, state, devId, api);
      });
    }
  }

  NS.ptServerGui = {
    render: renderServices,
    renderConfig,
    renderServices,
    reset() {
      Object.keys(svcOfDev).forEach((k) => delete svcOfDev[k]);
      Object.keys(editFileOfDev).forEach((k) => delete editFileOfDev[k]);
      Object.keys(tftpPreviewOfDev).forEach((k) => delete tftpPreviewOfDev[k]);
      statusMsg = null;
    }
  };
})(window.NetSim);
