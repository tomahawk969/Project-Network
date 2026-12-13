/* Beginner build-from-scratch lessons (5 progressive labs) — window.NetSim.beginnerLessons */
window.NetSim = window.NetSim || {};
(function (NS) {
  const M = NS.networkModel, E = NS.packetEngine, ip = NS.ipUtils;
  const T = (k, v) => NS.i18n.t(k, v);

  function findLinkBetween(st, devA, devB) {
    return (st.links || []).find((l) =>
      (l.a.dev === devA && l.b.dev === devB) || (l.a.dev === devB && l.b.dev === devA)
    ) || null;
  }

  function makeSwitchFlatVlan1(sw) {
    Object.values(sw.interfaces).forEach((f) => {
      if (f.kind === 'switchport') {
        f.adminUp = true;
        f.vlanMode = 'access';
        f.accessVlan = 1;
      }
    });
  }

  const lessons = [
    {
      id: 'b1-cable',
      number: 1,
      layerBadge: 'L1 · Cable',
      nextId: 'b2-ip',
      autoTestOnPass: true,
      title: 'Connect Two PCs with the Right Cable',
      ticketTitle: 'Connect PC-1 and PC-2 directly',
      ticketDescription: 'Both PCs already have IP addresses (192.168.1.10 and 192.168.1.20), but there is no cable between them. Pick the right cable tool on the left rail and connect PC-1 to PC-2.',
      hints: [
        'Layer 1 (Physical): Two devices of the same group (PC to PC) need a Crossover cable rather than a Straight cable.',
        'Click the Cross (Crossover) tool on the left rail, then click PC-1 and PC-2 (or use Auto Cable and watch which cable it chooses).',
        'Use Crossover cable between PC-1 (Ethernet0) and PC-2 (Ethernet0). Straight cable stays red/down because both devices transmit on the same wire pair.'
      ],
      summary: {
        learned: 'Devices in the same group (PC/Server/Router to PC/Server/Router) require a Crossover cable, while different groups (PC to Switch) use a Straight-Through cable.',
        takeaway: 'Check Layer 1 link lights first: green means compatible cable and port up; red means wrong cable or disabled port.'
      },
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.1.20' },
      setup() {
        const st = M.createBlankState();
        const pc1 = M.createDevice(st, 'pc', 280, 250);
        const pc2 = M.createDevice(st, 'pc', 680, 250);
        pc1.interfaces.Ethernet0.ip = '192.168.1.10';
        pc1.interfaces.Ethernet0.mask = '255.255.255.0';
        pc1.interfaces.Ethernet0.gateway = '';
        pc2.interfaces.Ethernet0.ip = '192.168.1.20';
        pc2.interfaces.Ethernet0.mask = '255.255.255.0';
        pc2.interfaces.Ethernet0.gateway = '';
        st.lessonId = 'b1-cable';
        return st;
      },
      verify(st) {
        const link = findLinkBetween(st, 'pc-1', 'pc-2');
        if (!link) return { ok: false, partial: false, message: T('ls1NeedLink') };
        const lst = M.evaluateLinkStatus(st, link);
        if (lst.cableMismatch) return { ok: false, partial: true, message: T('ls1WrongCable') };
        if (lst.status !== 'up') return { ok: false, partial: true, message: lst.reason || T('ls1LinkDown') };
        const tr = E.simulateTraffic(st, { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.1.20' });
        if (!tr.success) return { ok: false, partial: true, message: tr.dropReason || T('ls1LinkDown') };
        return { ok: true, message: T('ls1Pass') };
      }
    },
    {
      id: 'b2-ip',
      number: 2,
      layerBadge: 'L3 · IP',
      nextId: 'b3-ping',
      autoTestOnPass: true,
      title: 'Assign IP Addresses in the Same Subnet',
      ticketTitle: 'Give PC-1 and PC-2 matching subnet IPs',
      ticketDescription: 'The crossover cable is connected and green, but neither PC has an IP address yet. Open each PC and configure unique IPv4 addresses in the same subnet (for example 192.168.1.10 and 192.168.1.20 with mask 255.255.255.0).',
      hints: [
        'Layer 3 (Network): Hosts on the same direct link need unique IP addresses sharing the same network prefix (subnet).',
        'Click PC-1 -> open IPv4 Adapter GUI (or CMD: netsh interface ip set address Ethernet0 static 192.168.1.10 255.255.255.0), then do the same on PC-2 with a different host IP.',
        'Set PC-1 to 192.168.1.10 / 255.255.255.0 and PC-2 to 192.168.1.20 / 255.255.255.0.'
      ],
      summary: {
        learned: 'Every host interface needs a unique IPv4 address and matching Subnet Mask (such as 192.168.1.x / 255.255.255.0) to communicate on a local LAN.',
        takeaway: 'Never assign the exact same IP to two PCs on the same network, and make sure their network portions match.'
      },
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.1.20' },
      setup() {
        const st = M.createBlankState();
        const pc1 = M.createDevice(st, 'pc', 280, 250);
        const pc2 = M.createDevice(st, 'pc', 680, 250);
        pc1.interfaces.Ethernet0.ip = '0.0.0.0';
        pc1.interfaces.Ethernet0.mask = '255.255.255.0';
        pc1.interfaces.Ethernet0.gateway = '';
        pc2.interfaces.Ethernet0.ip = '0.0.0.0';
        pc2.interfaces.Ethernet0.mask = '255.255.255.0';
        pc2.interfaces.Ethernet0.gateway = '';
        M.addLink(st, pc1.id, 'Ethernet0', pc2.id, 'Ethernet0', 'crossover');
        st.lessonId = 'b2-ip';
        return st;
      },
      verify(st) {
        const p1 = st.devices['pc-1'], p2 = st.devices['pc-2'];
        if (!p1 || !p2) return { ok: false, partial: false, message: T('ls2NeedBoth') };
        const f1 = p1.interfaces.Ethernet0, f2 = p2.interfaces.Ethernet0;
        const ok1 = !!(f1 && ip.isValidIp(f1.ip) && f1.ip !== '0.0.0.0' && ip.isValidMask(f1.mask));
        const ok2 = !!(f2 && ip.isValidIp(f2.ip) && f2.ip !== '0.0.0.0' && ip.isValidMask(f2.mask));
        if (!ok1 && !ok2) return { ok: false, partial: false, message: T('ls2NeedBoth') };
        if (!ok1 || !ok2) return { ok: false, partial: true, message: T('ls2NeedOne', { dev: !ok1 ? p1.name : p2.name }) };
        if (f1.ip === f2.ip) return { ok: false, partial: true, message: T('ls2DupIp') };
        if (!ip.sameSubnet(f1.ip, f1.mask, f2.ip) || !ip.sameSubnet(f2.ip, f2.mask, f1.ip)) {
          return { ok: false, partial: true, message: T('ls2DiffSubnet') };
        }
        const tr = E.simulateTraffic(st, { srcId: p1.id, protocol: 'ICMP', dstIp: f2.ip });
        if (!tr.success) return { ok: false, partial: true, message: tr.dropReason || T('ls2DiffSubnet') };
        return {
          ok: true,
          message: T('ls2Pass', { ip1: f1.ip, ip2: f2.ip }),
          testParams: { srcId: p1.id, protocol: 'ICMP', dstIp: f2.ip }
        };
      }
    },
    {
      id: 'b3-ping',
      number: 3,
      layerBadge: 'L3 · Ping',
      nextId: 'b4-switch',
      autoTestOnPass: false,
      title: 'Test Connectivity with Ping',
      ticketTitle: 'Verify PC-1 can reach PC-2 using Ping',
      ticketDescription: 'PC-1 (192.168.10.10) and PC-2 (192.168.10.20) are wired and configured. Verify end-to-end connectivity by sending an ICMP Ping from PC-1 to 192.168.10.20 (via CMD terminal, Simple PDU tool, or the bottom Packet Inspector).',
      hints: [
        'Diagnostics (ICMP Ping): Testing connectivity confirms Layer 1–3 paths work in both forward and return directions.',
        'Open PC-1 CMD Terminal and type: ping 192.168.10.20 — OR click Send Test Traffic at the bottom of the screen.',
        'Send a Ping from PC-1 (192.168.10.10) to PC-2 (192.168.10.20) and inspect the step-by-step packet path.'
      ],
      summary: {
        learned: 'Ping sends an ICMP Echo Request and waits for an Echo Reply, proving the physical cable, MAC/ARP resolution, and IP addressing all work.',
        takeaway: 'Use ping and the step debugger together whenever you want to verify a change you just made.'
      },
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.10.20' },
      setup() {
        const st = M.createBlankState();
        const pc1 = M.createDevice(st, 'pc', 280, 250);
        const pc2 = M.createDevice(st, 'pc', 680, 250);
        pc1.interfaces.Ethernet0.ip = '192.168.10.10';
        pc1.interfaces.Ethernet0.mask = '255.255.255.0';
        pc1.interfaces.Ethernet0.gateway = '';
        pc2.interfaces.Ethernet0.ip = '192.168.10.20';
        pc2.interfaces.Ethernet0.mask = '255.255.255.0';
        pc2.interfaces.Ethernet0.gateway = '';
        M.addLink(st, pc1.id, 'Ethernet0', pc2.id, 'Ethernet0', 'crossover');
        st.lessonId = 'b3-ping';
        return st;
      },
      verify(st, ctx) {
        const r = ctx && ctx.lastResult;
        const p1 = st.devices['pc-1'], p2 = st.devices['pc-2'];
        const ip1 = p1 && p1.interfaces.Ethernet0.ip;
        const ip2 = p2 && p2.interfaces.Ethernet0.ip;
        const matched = !!(r && r.success && r.protocol === 'ICMP' && (
          (r.srcId === 'pc-1' && r.dstIp === ip2) ||
          (r.srcId === 'pc-2' && r.dstIp === ip1)
        ));
        if (!matched) return { ok: false, partial: false, message: T('ls3NeedPing') };
        return { ok: true, message: T('ls3Pass') };
      }
    },
    {
      id: 'b4-switch',
      number: 4,
      layerBadge: 'L2 · Switch',
      nextId: 'b5-gateway',
      autoTestOnPass: true,
      title: 'Build a LAN with a Switch',
      ticketTitle: 'Connect 3 PCs to Switch-1',
      ticketDescription: 'Connect PC-1 (192.168.10.11), PC-2 (192.168.10.12), and PC-3 (192.168.10.13) to Switch-1 using the right cable type so all three computers can communicate on the same LAN.',
      hints: [
        'Layer 1/2 (Switch LAN): Connecting a PC to a Switch connects two different device groups, so you should use a Straight cable.',
        'Select Straight (or Auto) on the left rail, then connect PC-1 -> Switch-1, PC-2 -> Switch-1, and PC-3 -> Switch-1.',
        'Each link between PC and Switch-1 must be a Straight-Through cable so the link LED turns green and Switch-1 forwards frames between all three PCs.'
      ],
      summary: {
        learned: 'A Switch joins multiple end devices into one star-topology LAN using Straight-Through cables and forwards Ethernet frames by MAC address.',
        takeaway: 'PC-to-PC uses Crossover; PC-to-Switch uses Straight-Through.'
      },
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.10.13' },
      setup() {
        const st = M.createBlankState();
        const sw = M.createDevice(st, 'switch', 480, 170);
        makeSwitchFlatVlan1(sw);
        const pc1 = M.createDevice(st, 'pc', 220, 355);
        const pc2 = M.createDevice(st, 'pc', 480, 355);
        const pc3 = M.createDevice(st, 'pc', 740, 355);
        [pc1, pc2, pc3].forEach((p, idx) => {
          p.interfaces.Ethernet0.ip = '192.168.10.' + (11 + idx);
          p.interfaces.Ethernet0.mask = '255.255.255.0';
          p.interfaces.Ethernet0.gateway = '';
        });
        st.lessonId = 'b4-switch';
        return st;
      },
      verify(st) {
        const ids = ['pc-1', 'pc-2', 'pc-3'];
        let upCount = 0, mismatchCount = 0;
        ids.forEach((id) => {
          const link = findLinkBetween(st, id, 'switch-1');
          if (!link) return;
          const lst = M.evaluateLinkStatus(st, link);
          if (lst.cableMismatch) mismatchCount++;
          else if (lst.status === 'up') upCount++;
        });
        if (mismatchCount > 0) return { ok: false, partial: true, message: T('ls4WrongCable', { n: upCount }) };
        if (upCount < 3) return { ok: false, partial: upCount > 0, message: T('ls4Progress', { n: upCount }) };
        const t12 = E.simulateTraffic(st, { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.10.12' });
        const t13 = E.simulateTraffic(st, { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.10.13' });
        if (!t12.success || !t13.success) return { ok: false, partial: true, message: (t12.dropReason || t13.dropReason || T('ls4Progress', { n: upCount })) };
        return { ok: true, message: T('ls4Pass') };
      }
    },
    {
      id: 'b5-gateway',
      number: 5,
      layerBadge: 'L3 · Gateway',
      nextId: null,
      autoTestOnPass: true,
      title: 'Connect Two Subnets via Default Gateway',
      ticketTitle: 'Set Default Gateways to route across Router-1',
      ticketDescription: 'PC-1 (192.168.10.10/24) and PC-2 (192.168.20.20/24) are in two different networks connected by Router-1 (Fa0/0 = 192.168.10.1, Fa0/1 = 192.168.20.1). Neither PC has a Default Gateway configured yet. Set the correct gateway on both PCs so they can ping each other.',
      hints: [
        'Layer 3 (Default Gateway): To reach a different subnet, a PC must send its packet to the router interface IP on its own local subnet.',
        'Open IPv4 Adapter GUI on PC-1 and PC-2 (or use CMD netsh). PC-1 connects toward Router-1 Fa0/0 (192.168.10.1); PC-2 connects to Router-1 Fa0/1 (192.168.20.1).',
        'Set PC-1 Default Gateway = 192.168.10.1 and PC-2 Default Gateway = 192.168.20.1.'
      ],
      summary: {
        learned: 'A Default Gateway is the local router interface IP that forwards packets destined for remote IP subnets.',
        takeaway: 'Every host trying to reach another subnet needs its own local router interface IP configured as its Default Gateway.'
      },
      defaultTest: { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.20.20' },
      setup() {
        const st = M.createBlankState();
        const pc1 = M.createDevice(st, 'pc', 170, 260);
        const sw1 = M.createDevice(st, 'switch', 370, 260);
        makeSwitchFlatVlan1(sw1);
        const r1 = M.createDevice(st, 'router', 590, 260);
        const pc2 = M.createDevice(st, 'pc', 800, 260);
        pc1.interfaces.Ethernet0.ip = '192.168.10.10';
        pc1.interfaces.Ethernet0.mask = '255.255.255.0';
        pc1.interfaces.Ethernet0.gateway = '';
        r1.interfaces['FastEthernet0/0'].ip = '192.168.10.1';
        r1.interfaces['FastEthernet0/0'].mask = '255.255.255.0';
        r1.interfaces['FastEthernet0/0'].adminUp = true;
        r1.interfaces['FastEthernet0/1'].ip = '192.168.20.1';
        r1.interfaces['FastEthernet0/1'].mask = '255.255.255.0';
        r1.interfaces['FastEthernet0/1'].adminUp = true;
        pc2.interfaces.Ethernet0.ip = '192.168.20.20';
        pc2.interfaces.Ethernet0.mask = '255.255.255.0';
        pc2.interfaces.Ethernet0.gateway = '';
        M.addLink(st, pc1.id, 'Ethernet0', sw1.id, 'FastEthernet0/1', 'straight');
        M.addLink(st, sw1.id, 'FastEthernet0/2', r1.id, 'FastEthernet0/0', 'straight');
        M.addLink(st, r1.id, 'FastEthernet0/1', pc2.id, 'Ethernet0', 'crossover');
        st.lessonId = 'b5-gateway';
        return st;
      },
      verify(st) {
        const p1 = st.devices['pc-1'], p2 = st.devices['pc-2'];
        if (!p1 || !p2) return { ok: false, partial: false, message: T('ls5NeedBothGw') };
        const gw1 = p1.interfaces.Ethernet0.gateway;
        const gw2 = p2.interfaces.Ethernet0.gateway;
        const ok1 = gw1 === '192.168.10.1';
        const ok2 = gw2 === '192.168.20.1';
        const tr = E.simulateTraffic(st, { srcId: 'pc-1', protocol: 'ICMP', dstIp: '192.168.20.20' });
        if (tr.success) return { ok: true, message: T('ls5Pass') };
        if (ok1 && !ok2) return { ok: false, partial: true, message: T('ls5NeedPc2Gw') };
        if (!ok1 && ok2) return { ok: false, partial: true, message: T('ls5NeedPc1Gw') };
        return { ok: false, partial: false, message: T('ls5NeedBothGw') };
      }
    }
  ];

  function byId(id) { return lessons.find((l) => l.id === id) || null; }
  function verify(st, ctx) {
    const ls = byId(st.lessonId);
    return ls ? ls.verify(st, ctx) : { ok: false, message: 'No active beginner lesson' };
  }

  NS.beginnerLessons = { lessons, byId, verify };
})(window.NetSim);
