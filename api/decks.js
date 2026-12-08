// Community deck board for the standalone site (Vercel Function + Vercel Blob).
// GET  /api/decks  -> { decks: [...] } newest first
// POST /api/decks  -> { ok: true, id } after validating the deck with the engine
const { put, list } = require('@vercel/blob');
const RB = require('../engine.js');
RB.loadDB(require('../cards.json'));

const DOMS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
const hits = new Map(); // best-effort per-instance rate limit
const MAX_TS = 9999999999999;

function clean(x) {
  return {
    name: String(x.name || 'Deck').replace(/[\u0000-\u001f]/g, '').slice(0, 60),
    code: String(x.code || '').replace(/[^A-Za-z2-7=]/g, '').slice(0, 400),
    text: String(x.text || '').slice(0, 6000),
    author: String(x.author || 'Anonymous').replace(/[\u0000-\u001f]/g, '').slice(0, 40),
    notes: String(x.notes || '').slice(0, 300),
  };
}

module.exports = async (req, res) => {
  if (!process.env.BLOB_READ_WRITE_TOKEN) { res.status(503).json({ error: 'Community board is not configured.' }); return; }
  try {
    if (req.method === 'GET') {
      const { blobs } = await list({ prefix: 'decks/', limit: 120 });
      blobs.sort((a, b) => a.pathname.localeCompare(b.pathname));
      const docs = await Promise.all(blobs.slice(0, 120).map(async b => {
        try { const r = await fetch(b.url); if (!r.ok) return null; const d = await r.json(); d.id = b.pathname.slice(6, -5); return d; } catch (e) { return null; }
      }));
      res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=60');
      res.status(200).json({ decks: docs.filter(Boolean) });
      return;
    }
    if (req.method === 'POST') {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0] || 'x';
      const now = Date.now(), h = (hits.get(ip) || []).filter(t => now - t < 3600000);
      if (h.length >= 10) { res.status(429).json({ error: 'Too many decks shared from here this hour.' }); return; }
      const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const d = clean(body);
      let deck;
      try { deck = RB.importDeck(d.code || d.text, d.name); } catch (e) { res.status(400).json({ error: 'Deck could not be read.' }); return; }
      const v = RB.validateDeck(deck);
      if (!v.ok) { res.status(400).json({ error: v.errs[0] }); return; }
      const L = RB.card(deck.legend);
      const doc = { ...d, code: RB.exportDeckCode(deck) || d.code, text: RB.exportDeckText(deck), legend: L.name, dom: L.dom.filter(x => DOMS.includes(x)), auto: v.autoPct, at: now };
      const id = String(MAX_TS - now).padStart(13, '0') + '-' + Math.random().toString(36).slice(2, 8);
      await put('decks/' + id + '.json', JSON.stringify(doc), { access: 'public', contentType: 'application/json', addRandomSuffix: false });
      h.push(now); hits.set(ip, h);
      res.status(200).json({ ok: true, id });
      return;
    }
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    res.status(500).json({ error: 'Server error' });
  }
};
