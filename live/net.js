/* Rift Engine networking: one interface over three transports.
   - "claude": the Claude artifact `room` capability (named rooms), used when the page runs as a Claude artifact.
   - "relay":  MQTT over secure WebSockets through public brokers, used on the standalone site (works behind NATs and firewalls).
   - "peer":   WebRTC data channels through the public PeerJS broker (optional: add ?net=p2p).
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


/* ---- Relay (MQTT over secure WebSockets through public brokers) ----
   Works on any network that can load a web page: no direct browser-to-browser link is needed.
   Messages go to every reachable broker and are de-duplicated; payloads are AES-GCM encrypted with a key
   derived from the room code, so only people with the code can read them. */
const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
let mqttLoading;
function loadMqtt() {
  if (window.mqtt) return Promise.resolve();
  if (mqttLoading) return mqttLoading;
  return mqttLoading = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/mqtt@5.16.1/dist/mqtt.min.js';
    s.integrity = 'sha384-ilRYg/zm2XqUafLvBoGVk40UfNRnvUkYMy+e/JPo4YgsFR6X9Q3jYEkqFQXquX4r';
    s.crossOrigin = 'anonymous';
    s.onload = res;
    s.onerror = () => { mqttLoading = null; rej(new Error('Could not load the networking library.')); };
    document.head.appendChild(s);
  });
}
// Public presence is separate from private rooms. Only random, short-lived
// browser and tab identifiers cross the wire. No retained messages.
async function watchOnline(report, signal) {
  await loadMqtt();
  if (signal.aborted) return;
  const topic = 'rift-engine/presence/v1/' + location.host;
  const tab = crypto.randomUUID(), storageKey = 'rift.presence';
  const ttl = 75000;
  let browser = crypto.randomUUID();
  function refreshBrowser() {
    const now = Date.now();
    try {
      const recent = JSON.parse(localStorage.getItem(storageKey));
      if (recent?.expires > now && /^[a-f0-9-]{36}$/.test(recent.id)) browser = recent.id;
      localStorage.setItem(storageKey, JSON.stringify({ id: browser, expires: now + ttl }));
    } catch { /* With storage disabled this tab counts independently. */ }
  }
  refreshBrowser();
  const links = [];
  function update() {
    const active = new Set(), cutoff = Date.now() - ttl;
    for (const { peers } of links) {
      for (const [id, peer] of peers) {
        if (peer.last < cutoff) peers.delete(id);
        else active.add(peer.browser);
      }
    }
    // Require our own echo so a broken subscription never reads as one player.
    report(links.some(link => link.peers.has(tab)) ? active.size : null);
  }
  for (const url of BROKERS.slice(0, 2)) {
    const peers = new Map();
    const client = window.mqtt.connect(url, {
      clientId: 're_' + rid() + rid(), clean: true, keepalive: 30,
      reconnectPeriod: 15000, connectTimeout: 9000, resubscribe: false,
      will: { topic, payload: '-' + tab, qos: 0, retain: false }
    });
    const send = kind => { if (client.connected) client.publish(topic, kind + tab + browser); };
    links.push({ client, peers, send });
    client.on('error', () => {});
    client.on('close', () => { peers.clear(); update(); });
    client.on('connect', () => client.subscribe(topic, err => { if (!err) send('?'); }));
    client.on('message', (channel, bytes) => {
      if (channel !== topic || (bytes.length !== 73 && bytes.length !== 37)) return;
      const msg = bytes.toString();
      if (/^-[a-f0-9-]{36}$/.test(msg)) peers.delete(msg.slice(1));
      else if (/^[?+][a-f0-9-]{72}$/.test(msg)) {
        const id = msg.slice(1, 37);
        const previous = peers.get(id);
        peers.set(id, { browser: msg.slice(37), last: Date.now() });
        if (msg[0] === '?' && id !== tab && (!previous || Date.now() - previous.last > 3000)) send('+');
      } else return;
      update();
    });
  }
  function heartbeat() {
    refreshBrowser();
    for (const { send } of links) send('+');
    update();
  }
  const timer = setInterval(heartbeat, 25000);
  document.addEventListener('visibilitychange', heartbeat);
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', heartbeat);
    for (const { client } of links) client.end(true); // Broker sends the tab's last will.
  }, { once: true });
}
async function roomKey(code) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode('rift-engine:' + code.toUpperCase()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: new TextEncoder().encode('rift-engine-room-v1'), iterations: 60000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const b64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = str => { const s = atob(str); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
async function relayTransport(code) {
  await loadMqtt();
  const key = await roomKey(code);
  const me = 'p' + rid() + rid();
  const topic = 'rift-engine/v1/' + code.toLowerCase();
  const raw = { kind: 'relay', onRaw: null };
  const ep = makeEndpoint(raw, { chunk: 24000 }); ep.me = me;
  const seen = new Map(), lastSeen = new Map();
  const clients = [];
  const onMessage = async (t, payload) => {
    let env; try { env = JSON.parse(new TextDecoder().decode(payload)); } catch (e) { return; }
    if (!env || env.f === me || typeof env.c !== 'string') return;
    let pkt;
    try { const all = unb64(env.c); const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12)); pkt = JSON.parse(new TextDecoder().decode(plain)); } catch (e) { return; }
    const id = env.f + ':' + env.m; if (seen.has(id)) return; seen.set(id, Date.now());
    if (seen.size > 2000) { const cut = Date.now() - 60000; for (const [k, v] of seen) if (v < cut) seen.delete(k); }
    const was = lastSeen.has(env.f); lastSeen.set(env.f, Date.now());
    if (!was && ep.onPeers) ep.onPeers({ joined: [env.f], left: [] });
    if (pkt && pkt.hb) return;
    raw.onRaw(pkt, env.f);
  };
  /* Resolve as soon as the first broker connects, so joining takes as long as the fastest broker, not the slowest.
     The others keep trying in the background and join the set the moment they connect (and after any reconnect). */
  let closed = false;
  const all = BROKERS.map(url => {
    const c = window.mqtt.connect(url, { clientId: 'rift_' + rid() + rid(), clean: true, connectTimeout: 8000, reconnectPeriod: 2500, keepalive: 20 });
    c.on('message', onMessage);
    c.on('error', () => {});
    c.on('connect', () => { if (closed) return; c.subscribe(topic, { qos: 0 }); if (!clients.includes(c)) clients.push(c); if (ep.onStatus) ep.onStatus('open'); });
    return c;
  });
  await new Promise((res, rej) => {
    const t = setTimeout(() => clients.length ? res() : rej(new Error('Could not reach the room relay. Check your connection and try again.')), 9000);
    const tick = setInterval(() => { if (clients.length) { clearInterval(tick); clearTimeout(t); res(); } }, 50);
    setTimeout(() => clearInterval(tick), 9100);
  }).catch(e => { closed = true; for (const c of all) { try { c.end(true); } catch (x) {} } throw e; });
  let n = 0;
  const publish = async pkt => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(pkt)));
    const all = new Uint8Array(12 + ct.byteLength); all.set(iv); all.set(new Uint8Array(ct), 12);
    const msg = JSON.stringify({ f: me, m: ++n, c: b64(all) });
    for (const c of clients) if (c.connected) c.publish(topic, msg, { qos: 0 });
  };
  raw.send = pkt => publish(pkt);
  raw.peers = () => [...lastSeen.keys()];
  const hb = setInterval(() => {
    publish({ hb: 1 });
    const now = Date.now();
    for (const [p, t] of lastSeen) if (now - t > 16000) { lastSeen.delete(p); ep.onPeers && ep.onPeers({ joined: [], left: [p] }); }
    const up = clients.some(c => c.connected);
    if (ep.onStatus) ep.onStatus(up ? 'open' : 'reconnecting');
  }, 4000);
  setTimeout(() => publish({ hb: 1 }), 1200);
  publish({ hb: 1 });
  raw.close = () => { closed = true; clearInterval(hb); for (const c of all) { try { c.end(true); } catch (e) {} } };
  ep.relays = clients.length;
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
  if (kind === 'relay') return relayTransport(code);
  const ep = await peerTransport(code, isHost);
  if (!isHost) await ep.connectTo();
  return ep;
}
async function available() {
  if (/[?&]net=local\b/.test(location.search)) return 'local';
  if (/[?&]net=p2p\b/.test(location.search)) return 'peer';
  if (window.claude && window.claude.use) { const r = await window.claude.use('room'); return r ? 'claude' : null; }
  return 'relay';
}
root.RiftNet = { open, available, newCode, pack, unpack, watchOnline };
})(window);
