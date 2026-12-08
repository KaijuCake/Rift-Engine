/* Rift Engine networking: one interface over three transports.
   - "claude": the Claude artifact `room` capability (named rooms), used when the page runs as a Claude artifact.
   - "peer":   WebRTC data channels through the public PeerJS broker, used on the standalone site.
   - "local":  BroadcastChannel between tabs of one browser (testing).
   Messages are JSON. Large payloads are gzip-compressed (when available) and split into chunks. */
(function (root) {
'use strict';
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 5 }, () => ALPHA[Math.floor(Math.random() * ALPHA.length)]).join('');
const rid = () => Math.random().toString(36).slice(2, 10);

async function pack(obj) {
  const s = JSON.stringify(obj);
  if (typeof CompressionStream === 'undefined' || s.length < 1500) return 'J' + s;
  const buf = await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  let bin = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return 'Z' + btoa(bin);
}
async function unpack(s) {
  if (s[0] === 'J') return JSON.parse(s.slice(1));
  const bin = atob(s.slice(1)); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  const txt = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(txt);
}

/* Base: chunking + addressing on top of a raw broadcast/direct send */
function makeEndpoint(raw, opts) {
  const ep = { me: null, onMsg: null, onPeers: null, onStatus: null, kind: raw.kind };
  const parts = new Map();
  const CH = opts.chunk || 3200;
  ep.send = async (msg, to) => {
    const body = await pack(msg);
    const id = rid(), n = Math.ceil(body.length / CH) || 1;
    for (let i = 0; i < n; i++) await raw.send({ id, i, n, to: to || '*', d: body.slice(i * CH, (i + 1) * CH) }, to);
  };
  raw.onRaw = async (pkt, from) => {
    if (!pkt || typeof pkt !== 'object' || typeof pkt.d !== 'string') return;
    if (pkt.to !== '*' && pkt.to !== ep.me) return;
    let s = pkt.d;
    if (pkt.n > 1) {
      const key = from + ':' + pkt.id;
      const e = parts.get(key) || { got: 0, arr: new Array(pkt.n), t: Date.now() };
      if (!e.arr[pkt.i]) { e.arr[pkt.i] = pkt.d; e.got++; }
      parts.set(key, e);
      if (e.got < pkt.n) { for (const [k, v] of parts) if (Date.now() - v.t > 30000) parts.delete(k); return; }
      parts.delete(key); s = e.arr.join('');
    }
    try { const m = await unpack(s); ep.onMsg && ep.onMsg(m, from); } catch (e) { /* drop malformed */ }
  };
  ep.close = () => raw.close();
  ep.peers = () => raw.peers();
  return ep;
}

/* ---- Claude artifact room ---- */
async function claudeTransport(code) {
  const room = window.claude && window.claude.use ? await window.claude.use('room') : null;
  if (!room) throw new Error('Rooms are not available in this view.');
  const r = await room.join('rift-' + code.toLowerCase());
  const raw = { kind: 'claude', onRaw: null };
  const ep = makeEndpoint(raw, { chunk: 3000 });
  const findMe = () => { const p = r.peers().find(x => x.sameTab); if (p) ep.me = p.peer; };
  findMe();
  raw.send = (pkt) => r.emit('rift', pkt).catch(() => {});
  raw.peers = () => r.peers().filter(p => !p.sameTab && p.kind === 'viewer').map(p => p.peer);
  raw.close = () => r.leave();
  r.on('rift', m => { if (!ep.me && m.sameTab) ep.me = m.peer; if (m.sameTab) return; raw.onRaw(m.data, m.peer); });
  r.onPeers(ch => { findMe(); ep.onPeers && ep.onPeers({ joined: ch.joined.filter(p => !p.sameTab).map(p => p.peer), left: ch.left.map(p => p.peer) }); });
  r.onConnection(c => ep.onStatus && ep.onStatus(c ? 'open' : 'reconnecting'));
  return ep;
}

/* ---- PeerJS (WebRTC) ---- */
function loadPeerJS() {
  if (window.Peer) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.4/peerjs.min.js';
    s.onload = res; s.onerror = () => rej(new Error('Could not load the networking library.'));
    document.head.appendChild(s);
  });
}
async function peerTransport(code, isHost) {
  await loadPeerJS();
  const hostId = 'rift-engine-' + code.toLowerCase();
  const peer = await new Promise((res, rej) => {
    const p = isHost ? new window.Peer(hostId) : new window.Peer();
    const t = setTimeout(() => rej(new Error('The connection broker did not answer. Check your network and try again.')), 15000);
    p.on('open', () => { clearTimeout(t); res(p); });
    p.on('error', e => { clearTimeout(t); rej(new Error(e.type === 'unavailable-id' ? 'That room code is taken. Try another.' : e.type === 'peer-unavailable' ? 'No room with that code is open.' : 'Network error: ' + (e.type || e.message))); });
  });
  const conns = new Map();
  const raw = { kind: 'peer', onRaw: null };
  const ep = makeEndpoint(raw, { chunk: 60000 });
  ep.me = peer.id;
  const attach = c => {
    c.on('open', () => { conns.set(c.peer, c); ep.onPeers && ep.onPeers({ joined: [c.peer], left: [] }); });
    c.on('data', d => raw.onRaw(d, c.peer));
    c.on('close', () => { conns.delete(c.peer); ep.onPeers && ep.onPeers({ joined: [], left: [c.peer] }); });
    c.on('error', () => {});
  };
  peer.on('connection', attach);
  peer.on('disconnected', () => { ep.onStatus && ep.onStatus('reconnecting'); try { peer.reconnect(); } catch (e) {} });
  peer.on('error', e => { if (e.type === 'peer-unavailable') ep.onStatus && ep.onStatus('nohost'); });
  raw.send = (pkt, to) => { for (const [id, c] of conns) if ((!to || to === '*' || to === id) && c.open) c.send(pkt); };
  raw.peers = () => [...conns.keys()];
  raw.close = () => { try { peer.destroy(); } catch (e) {} };
  ep.connectTo = () => new Promise((res, rej) => {
    const c = peer.connect(hostId, { reliable: true });
    const t = setTimeout(() => rej(new Error('No room with that code answered.')), 15000);
    c.on('open', () => { clearTimeout(t); res(); });
    attach(c);
  });
  return ep;
}

/* ---- BroadcastChannel (same browser, for testing) ---- */
async function localTransport(code) {
  const bc = new BroadcastChannel('rift-' + code);
  const me = rid(); const seen = new Map();
  const raw = { kind: 'local', onRaw: null };
  const ep = makeEndpoint(raw, { chunk: 3000 }); ep.me = me;
  bc.onmessage = e => {
    const { from, pkt, hello } = e.data || {};
    if (from === me) return;
    if (hello) { if (!seen.has(from)) { seen.set(from, 1); ep.onPeers && ep.onPeers({ joined: [from], left: [] }); bc.postMessage({ from: me, hello: 1 }); } return; }
    raw.onRaw(pkt, from);
  };
  raw.send = pkt => bc.postMessage({ from: me, pkt });
  raw.peers = () => [...seen.keys()];
  raw.close = () => bc.close();
  setTimeout(() => bc.postMessage({ from: me, hello: 1 }), 50);
  return ep;
}

async function open(kind, code, isHost) {
  if (kind === 'claude') return claudeTransport(code);
  if (kind === 'local') return localTransport(code);
  const ep = await peerTransport(code, isHost);
  if (!isHost) await ep.connectTo();
  return ep;
}
async function available() {
  if (/[?&]net=local\b/.test(location.search)) return 'local';
  if (window.claude && window.claude.use) { const r = await window.claude.use('room'); return r ? 'claude' : null; }
  return 'peer';
}
root.RiftNet = { open, available, newCode, pack, unpack };
})(window);
