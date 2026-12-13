/* IP / MAC helpers — window.NetSim.ipUtils */
window.NetSim = window.NetSim || {};
(function (NS) {
  function isValidIp(ip) {
    if (typeof ip !== 'string') return false;
    const p = ip.trim().split('.');
    if (p.length !== 4) return false;
    return p.every((x) => /^\d{1,3}$/.test(x) && Number(x) >= 0 && Number(x) <= 255);
  }
  function ipToInt(ip) {
    return ip.split('.').reduce((a, o) => ((a << 8) + Number(o)) >>> 0, 0) >>> 0;
  }
  function intToIp(n) {
    return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  }
  function isValidMask(mask) {
    if (!isValidIp(mask)) return false;
    const n = ipToInt(mask);
    if (n === 0) return false;
    const inv = (~n) >>> 0;
    return ((inv + 1) & inv) === 0; // contiguous ones
  }
  function maskToCidr(mask) {
    if (!isValidMask(mask)) return 0;
    let n = ipToInt(mask), c = 0;
    while (n & 0x80000000) { c++; n = (n << 1) >>> 0; }
    return c;
  }
  function getNetworkAddress(ip, mask) {
    return intToIp((ipToInt(ip) & ipToInt(mask)) >>> 0);
  }
  function sameSubnet(ipA, maskA, ipB) {
    if (!isValidIp(ipA) || !isValidIp(ipB) || !isValidMask(maskA)) return false;
    return getNetworkAddress(ipA, maskA) === getNetworkAddress(ipB, maskA);
  }
  function normalizeMac(mac) {
    const h = String(mac || '').replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    if (h.length !== 12) return null;
    return h.match(/.{2}/g).join(':');
  }
  function isValidMac(mac) { return normalizeMac(mac) !== null; }
  function macWin(mac) { return String(mac).replace(/:/g, '-'); }
  function macCisco(mac) {
    const h = String(mac).replace(/[:\-]/g, '').toLowerCase();
    return h.match(/.{4}/g).join('.');
  }
  NS.ipUtils = { isValidIp, ipToInt, intToIp, isValidMask, maskToCidr, getNetworkAddress, sameSubnet, normalizeMac, isValidMac, macWin, macCisco };
})(window.NetSim);
