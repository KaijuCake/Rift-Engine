/* Riftbound engine: card database, effect parser, deck codes, rules, bot.
   Runs in the browser (window.RB) and in Node (module.exports). */
(function (root) {
'use strict';
const DOMAINS = ['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'];
const WIN = 8;
let CARDS = [], CODES = {}, BYNAME = {}, DBV = '', IMG = '', HIDDEN = -1;

/* ------------------------------------------------------------------ DB */
function normName(s) {
  return String(s).toLowerCase().replace(/\s+-\s+/g, ', ').replace(/[’`]/g, "'")
    .replace(/\s*\([^()]*\)\s*$/, '').replace(/[^a-z0-9',!? ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function loadDB(json) {
  DBV = json.v; CODES = json.codes; BYNAME = {}; IMG = json.img || '';
  CARDS = json.cards.map((r, i) => {
    const c = { i, name: r[0], type: r[1], sup: r[2], dom: r[3], e: r[4] || 0, p: r[5] || 0, m: r[6] || 0,
      tags: r[7], text: r[8], kwl: r[9], banned: !!r[10], img: r[11] || '' };
    c.kw = parseKeywords(c.text);
    c.fx = parseCard(c);
    if (c.type === 'B') applyBfx(c);
    const k = normName(c.name);
    if (!(k in BYNAME) || c.sup !== 'Token') BYNAME[k] = i;
    return c;
  });
  HIDDEN = CARDS.length;
  CARDS.push({ i: HIDDEN, name: 'Hidden card', type: 'X', sup: '', dom: [], e: 0, p: 0, m: 0, tags: [], text: '', kwl: [], banned: false, img: '',
    kw: { assault: 0, shield: 0, deflect: 0 }, fx: parseCard({ type: 'X', text: '' }) });
  return CARDS.length - 1;
}
/* Battlefield effects written out by hand: each entry replaces the by-hand note for that text with something the engine runs.
   Keys: bfConquer / bfHold / bfDefend (the defending seat, as combat starts) / bfBegin (the active player, if they have units
   here) / eachBegin (every Beginning Phase) / firstBegin (each player's first Beginning Phase) / bfCombat (as combat starts
   here) / bfAbil (a "use this battlefield" ability) / statics. */
const ONE = { e: 1, p: {}, any: 0 };
const FU = (where, extra) => Object.assign({ side: 'friend', where: where || 'here', kinds: ['U'], all: false, n: 1, upTo: false }, extra || {});
const BFX = {
  'Sunken Temple': { bfConquer: [{ op: 'mayPay', cost: ONE, ops: [{ op: 'draw', n: 1 }], cond: 'mightyHere' }] },
  'Protective Sands': { bfConquer: [{ op: 'mayPay', cost: ONE, ops: [{ op: 'draw', n: 1 }], cond: 'runesLe4' }] },
  'Hall of Legends': { bfConquer: [{ op: 'mayPay', cost: ONE, ops: [{ op: 'readyLegend' }] }] },
  'Monastery of Hirana': { bfConquer: [{ op: 'mayDo', label: 'Spend a buff to draw 1?', yes: 'Spend a buff', ops: [{ op: 'unbuff', t: FU('any', { buffed: true }) }, { op: 'draw', n: 1 }], cond: 'hasBuffed' }] },
  'Sigil of the Storm': { bfConquer: [{ op: 'loseRune', n: 1 }] },
  "Targon's Peak": { bfConquer: [{ op: 'eotReady', n: 2 }] },
  'Minefield': { bfConquer: [{ op: 'mill', n: 2 }] },
  'Seat of Power': { bfConquer: [{ op: 'drawPerBf' }] },
  'The Candlelit Sanctum': { bfConquer: [{ op: 'predict', n: 2 }] },
  "Emperor's Dais": { bfConquer: [{ op: 'mayPay', cost: ONE, ops: [{ op: 'bounce', t: FU('here') }, { op: 'token', name: 'Sand Soldier', n: 1, m: 2, where: 'here' }] }] },
  'Veiled Temple': { bfConquer: [{ op: 'ready', t: { side: 'friend', where: 'any', kinds: ['G'], all: false, n: 1, upTo: true } }], keep: [/detach/] },
  'Shadow Temple': { bfHold: [{ op: 'mill', n: 3 }] },
  'The Papertree': { bfHold: [{ op: 'channelEach', n: 1, exh: true }] },
  'Cosmic Vista': { bfHold: [{ op: 'score', n: 1, cond: 'runeDeckEmpty' }] },
  'The Grand Plaza': { bfHold: [{ op: 'win', cond: 'units7Here' }] },
  'Vaults of Helia': { bfHold: [{ op: 'vaults' }] },
  "Reckoner's Arena": { bfHold: [{ op: 'conquerFx' }] },
  'Hallowed Tomb': { bfHold: [{ op: 'mayDo', label: 'Return your Chosen Champion from your trash to your Champion Zone?', yes: 'Return it', ops: [{ op: 'tombChamp' }], cond: 'champInTrash' }] },
  'Fortified Position': { bfDefend: [{ op: 'grant', k: 'shield', n: 2, t: FU('here') }] },
  'Durand Memorial': { bfDefend: [{ op: 'grant', k: 'tank', n: 1, t: FU('here') }] },
  "Reaver's Row": { bfDefend: [{ op: 'recall', t: FU('here', { upTo: true }) }] },
  'Ravenbloom Conservatory': { bfDefend: [{ op: 'revealSpell' }] },
  'Dusk Rose Lab': { bfBegin: [{ op: 'mayDo', label: 'Kill a unit you control here to draw 1?', yes: 'Kill one', ops: [{ op: 'kill', t: FU('here') }, { op: 'draw', n: 1 }] }] },
  'Frozen Fortress': { eachBegin: [{ op: 'dmg', n: 1, t: { side: 'any', where: 'here', kinds: ['U'], all: true, n: 99, upTo: false } }] },
  'Obelisk of Power': { firstBegin: [{ op: 'channel', n: 1 }] },
  "The Arena's Greatest": { firstBegin: [{ op: 'score', n: 1 }] },
  'Threshold of the Gray': { bfCombat: [{ op: 'energy', n: 1 }] },
  'Black Market': { bfAbil: { cost: { e: 0, p: {}, any: 2 }, ops: [{ op: 'draw', n: 1 }], once: true, anyone: true, text: 'Pay {A}{A}: draw 1. Each player once on their turn.' } },
  'Gardens of Becoming': { bfAbil: { tapUnit: true, ops: [{ op: 'xp', n: 1 }], text: 'Exhaust a unit of yours here: gain 1 XP.' } },
  'Packed Amphitheater': { statics: [{ k: 'bfM', n: 1, f: 'champion' }] },
  "Trifarian War Camp": { statics: [{ k: 'bfM', n: 1 }] },
  'Kinkou Temple': { statics: [{ k: 'bfM', n: 1, f: 'tank' }] },
  'Brush': { statics: [{ k: 'bfM', n: 1, f: 'tags' }], keep: [/replace/] },
  'Windswept Hillock': { statics: [{ k: 'bfKw', kw: 'ganking' }] },
  'Black Flame Altar': { statics: [{ k: 'bfKw', kw: 'shield', f: 'temporary' }] },
  "Aspirant's Climb": { statics: [{ k: 'climb' }] },
  'Rockfall Path': { statics: [{ k: 'noPlayHere' }] },
  "Vilemaw's Lair": { statics: [{ k: 'noBaseMove' }] },
  'Forgotten Monument': { statics: [{ k: 'scoreFrom3' }] },
  'Back-Alley Bar': { statics: [{ k: 'leaveM', n: 1 }] },
  'Valley of Idols': { statics: [{ k: 'playBuff' }] },
  'Black Rose Sanctum': { statics: [{ k: 'dieRecruit' }] },
};
function applyBfx(c) {
  const x = BFX[c.name]; if (!x) return;
  for (const k of ['bfConquer', 'bfHold', 'bfDefend', 'bfBegin', 'eachBegin', 'firstBegin', 'bfCombat']) if (x[k]) c.fx[k] = (c.fx[k] || []).concat(x[k]);
  if (x.bfAbil) c.fx.bfAbil = x.bfAbil;
  if (x.statics) c.fx.statics = c.fx.statics.concat(x.statics);
  c.fx.manual = c.fx.manual.filter(m => x.keep && x.keep.some(r => r.test(m)));
  c.fx.auto = !c.fx.manual.length;
}
function imgUrl(c, w) { return c && c.img ? IMG + c.img + (w ? '?w=' + w + '&auto=format' : '') : ''; }
const card = i => CARDS[i];
function findCard(name) {
  const k = normName(name);
  if (k in BYNAME) return BYNAME[k];
  const alt = k.replace(/, /g, ' ');
  for (const n in BYNAME) if (n.replace(/, /g, ' ') === alt) return BYNAME[n];
  for (const n in BYNAME) if (n.startsWith(k) && CARDS[BYNAME[n]].sup !== 'Token') return BYNAME[n];
  return -1;
}
function findToken(name) {
  const k = normName(name);
  const hit = CARDS.find(c => c.sup === 'Token' && normName(c.name) === k);
  return hit ? hit.i : -1;
}

/* ------------------------------------------------------------ keywords */
function parseKeywords(t) {
  const kw = {};
  const num = (re) => { const m = t.match(re); return m ? (m[1] ? +m[1] : 1) : 0; };
  // only count keywords that describe this card (not "give a unit [Assault]")
  const own = t.replace(/give[^.]*?\]/gi, '').replace(/(?:with|have|has|gains?|get) \[[^\]]+\]/gi, '').replace(/units? (?:here )?have \[[^\]]+\]/gi, '').replace(/\[Level \d+\] \[>\][^.]*\./g, '').replace(/\[Empowered\] \[>\][^.]*\./g, '');
  const has = k => new RegExp('\\[' + k + '(?: \\d+)?\\]', 'i').test(own);
  kw.assault = /\[Assault/.test(own) ? (num(/\[Assault (\d+)\]/) || 1) : 0;
  kw.shield = /\[Shield/.test(own) ? (num(/\[Shield (\d+)\]/) || 1) : 0;
  kw.deflect = /\[Deflect/.test(own) ? (num(/\[Deflect (\d+)\]/) || 1) : 0;
  for (const k of ['Tank', 'Ganking', 'Accelerate', 'Action', 'Reaction', 'Hidden', 'Temporary', 'Backline', 'Ambush', 'Deploy', 'Quick-Draw', 'Vision', 'Legion', 'Equip', 'Unique'])
    if (has(k)) kw[k.toLowerCase().replace('-', '')] = true;
  if (kw.quickdraw) kw.reaction = true;
  const h = t.match(/\[Hunt(?: (\d+))?\]/); if (h) kw.hunt = +(h[1] || 1);
  const eq = t.match(/\[Equip\] ((?:\{[^}]+\})+)/); if (eq) kw.equipCost = parseCost(eq[1]);
  const rp = t.match(/\[Repeat\] ((?:\{[^}]+\})+)/); if (rp) kw.repeat = parseCost(rp[1]);
  return kw;
}

/* ------------------------------------------------------------ cost text */
function parseCost(s) {
  const c = { e: 0, p: {}, any: 0, tap: false, discard: 0, killThis: false, xp: 0 };
  for (const m of s.matchAll(/\{([^}]+)\}/g)) {
    const v = m[1];
    if (/^\d+$/.test(v)) c.e += +v;
    else if (v === 'A') c.any++;
    else if (v === 'T') c.tap = true;
    else if (DOMAINS.includes(v)) c.p[v] = (c.p[v] || 0) + 1;
  }
  const d = s.match(/discard (\d+)/i); if (d) c.discard = +d[1];
  if (/kill this/i.test(s)) c.killThis = true;
  if (/disempower (?:me|this)/i.test(s)) c.disemp = true;
  if (/discard an? spell/i.test(s)) { c.discard = 1; c.discardType = 'S'; }
  const x = s.match(/spend (\d+) xp/i); if (x) c.xp = +x[1];
  return c;
}

/* --------------------------------------------------------- effect parser */
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
function parseTarget(ph) {
  ph = ph.trim().replace(/\.$/, '');
  const f = { side: 'any', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false };
  if (/^(me|this|itself)$/.test(ph)) return { self: true };
  if (/^(it|them|that unit)$/.test(ph)) return { prev: true };
  let m;
  if (/ at each location$/.test(ph)) { f.eachLoc = true; ph = ph.replace(/ at each location$/, ''); }
  if ((m = ph.match(/^(?:each of )?up to (\w+) /))) { f.n = NUMW[m[1]] || +m[1] || 1; f.upTo = true; ph = ph.slice(m[0].length); }
  if (/^(each|all|every)\b/.test(ph) || /^(?:the )?(?:enemy |friendly |other )*units\b/.test(ph)) { f.all = true; }
  if (/enemy|opposing/.test(ph)) f.side = 'enemy';
  else if (/friendly|your|you control/.test(ph)) f.side = 'friend';
  if (/another|other/.test(ph)) f.notSelf = true;
  if (/at a battlefield|at battlefields/.test(ph)) f.where = 'bf';
  else if (/\bhere\b|at this battlefield|there/.test(ph)) f.where = 'here';
  else if (/in (?:a |your |its )?base/.test(ph)) f.where = 'base';
  else if (/in (?:a )?(?:combat|showdown)/.test(ph)) { f.where = 'sd'; ph = ph.replace(/in (?:a )?(?:combat|showdown)/, ''); }
  if (/unit or gear|gear or unit/.test(ph)) f.kinds = ['U', 'G'];
  else if (/\bgear\b/.test(ph) && !/unit/.test(ph)) f.kinds = ['G'];
  else if (!/\bunits?\b/.test(ph)) return null;
  if ((m = ph.match(/with (\d+) \{M\} or less/))) f.maxM = +m[1];
  if ((m = ph.match(/with (\d+) \{M\} or more/))) f.minM = +m[1];
  if ((m = ph.match(/with less than (\d+) \{M\}/))) f.maxM = +m[1] - 1;
  if (/exhausted/.test(ph)) f.exhausted = true;
  if (/\bto (?:move|draw|deal|give|ready|stun|kill|play|return|recall|buff)\b/.test(ph) || /might than/i.test(ph)) return null;
  if (/\battacking\b/.test(ph)) { f.attacking = true; ph = ph.replace(/\battacking\b/, ''); }
  if (/at its location|at the same battlefield|at that battlefield/.test(ph)) { f.prevLoc = true; f.where = 'any'; }
  if (/(?:that|which|who) (?:moved|attacked|is|was|has|have|died)|token|named|with \[|buffed|stunned|damaged|in a showdown|in combat|attacking|defending|\bmight\b(?! or)/.test(ph)) return null;
  return f;
}
/* "Choose X and Y. They deal damage equal to their Mights to each other." and its relatives. A pick op remembers its
   target under a key (A, B); fight and dmgM read the units back by key ('self' = the card itself) */
function parseFight(body) {
  const E = ' They deal damage equal to their Mights to each other.';
  const PT = (ph, key, harm) => { const t = parseTarget(ph); return t && !t.self && !t.prev ? { op: 'pick', t, key, harm } : null; };
  let m;
  if ((m = body.match(/^[Cc]hoose (a friendly unit[^.]*?) and (an enemy unit[^.]*?)\. They deal damage equal to their Mights to each other\.?$/))) {
    const a = PT(m[1], 'A', false), b = PT(m[2], 'B', true); return a && b ? [a, Object.assign(b, { vs: 'A' }), { op: 'fight', a: 'A', b: 'B' }] : null;
  }
  if (/^[Cc]hoose two units\. They deal damage equal to their Mights to each other\.?$/.test(body)) {
    const t = { side: 'any', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false };
    return [{ op: 'pick', t, key: 'A', harm: false }, { op: 'pick', t: Object.assign({}, t, { notKey: 'A' }), key: 'B', harm: true, vs: 'A' }, { op: 'fight', a: 'A', b: 'B' }];
  }
  if ((m = body.match(/^Give (a friendly unit) \+(\d+) \{M\} this turn\. Then choose (an enemy unit[^.]*?)\. They deal damage equal to their Mights to each other\.?$/))) {
    const ta = parseTarget(m[1]), b = PT(m[3], 'B', true); return ta && b ? [{ op: 'might', n: +m[2], t: ta, key: 'A' }, Object.assign(b, { vs: 'A' }), { op: 'fight', a: 'A', b: 'B' }] : null;
  }
  if ((m = body.match(/^Give (an enemy unit) -(\d+) \{M\} this turn and (a friendly unit) \+(\d+) \{M\} this turn\. They deal damage equal to their Mights to each other\.?$/))) {
    const tb = parseTarget(m[1]), ta = parseTarget(m[3]); return ta && tb ? [{ op: 'might', n: -m[2], t: tb, key: 'B' }, { op: 'might', n: +m[4], t: ta, key: 'A' }, { op: 'fight', a: 'A', b: 'B' }] : null;
  }
  if ((m = body.match(/^[Cc]hoose (an enemy unit[^.]*?)\. We deal damage equal to our Mights to each other\.?$/))) {
    const b = PT(m[1], 'B', true); return b ? [Object.assign(b, { vs: 'self' }), { op: 'fight', a: 'self', b: 'B' }] : null;
  }
  if ((m = body.match(/^Ready (a friendly unit)\. It deals damage equal to its Might to (.+?)\.?$/))) {
    const ta = parseTarget(m[1]), tb = parseTarget(m[2]); return ta && tb ? [{ op: 'ready', t: ta, key: 'A' }, { op: 'dmgM', from: 'A', t: tb }] : null;
  }
  if ((m = body.match(/^(?:[Dd]eal damage equal to my Might to (.+?))\.?$/))) { const tb = parseTarget(m[1]); return tb && !tb.self ? [{ op: 'dmgM', from: 'self', t: tb }] : null; }
  return null;
}
/* [Show Off] filters: "a card", "a unit", "a gear", "a Mech", "a card with [Hidden]", "a card with Energy cost {7} or more" */
function soFilter(ph) {
  ph = ph.trim(); let m;
  if (/^(?:a|an(?:other)?) card$/i.test(ph)) return {};
  if (/^a unit$/i.test(ph)) return { kinds: ['U'] };
  if (/^a gear$/i.test(ph)) return { kinds: ['G'] };
  if ((m = ph.match(/^a card with \[(\w+)\]$/i))) return { kw: m[1].toLowerCase() };
  if ((m = ph.match(/^a card with Energy cost \{(\d+)\} or more$/i))) return { minE: +m[1] };
  if ((m = ph.match(/^an? ([A-Z][a-z]+)$/))) return { tag: m[1] };
  return null;
}
function parseClause(c) {
  const may = /^(?:then,? )?(?:you may|may) /i.test(c.trim());
  c = c.trim().replace(/^then,? /, '').replace(/^(?:you may|may) /, '').replace(/[.]$/, '').replace(/^\[(stun|buff)\] /i, (x, k) => k.toLowerCase() + ' ');
  if (!c) return [];
  let m;
  const T = (ph) => parseTarget(ph);
  if ((m = c.match(/^draw (\d+|a card|one)$/))) return [{ op: 'draw', n: +m[1] || 1 }];
  if ((m = c.match(/^discard (\d+)$/))) return [{ op: 'discard', n: +m[1] }];
  if ((m = c.match(/^discard (\d+), then draw (\d+)$/))) return [{ op: 'discard', n: +m[1] }, { op: 'draw', n: +m[2] }];
  if ((m = c.match(/^deal (\d+) to (.+)$/))) { const t = T(m[2]); return t ? [{ op: 'dmg', n: +m[1], t }] : null; }
  if ((m = c.match(/^kill (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'kill', t }] : null; }
  if ((m = c.match(/^give (.+?) ([+-]\d+) \{M\} this turn(?:, to a minimum of 1 \{M\})?$/))) { const t = T(m[1]); return t ? [{ op: 'might', n: +m[2], t }] : null; }
  if ((m = c.match(/^give (.+?) \[(Ganking|Tank|Assault|Shield|Deflect|Backline)(?: (\d+))?\] this turn$/))) { const t = T(m[1]); return t ? [{ op: 'grant', k: m[2].toLowerCase(), n: +(m[3] || 1), t }] : null; }
  if ((m = c.match(/^(?:\[buff\]|buff) (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'buff', t }] : null; }
  if (/^stun a friendly unit and an enemy unit at the same battlefield$/.test(c)) return [{ op: 'stun', t: { side: 'friend', where: 'bf', kinds: ['U'], all: false, n: 1, upTo: false, pairEnemy: true } }, { op: 'stun', t: { side: 'enemy', where: 'bf', kinds: ['U'], all: false, n: 1, upTo: false, prevLoc: true } }];
  if ((m = c.match(/^stun (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'stun', t }] : null; }
  if ((m = c.match(/^ready (?:up to )?(\d+|a|one|two) runes?$/))) return [{ op: 'readyRunes', n: NUMW[m[1]] || +m[1] }];
  if ((m = c.match(/^ready (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'ready', t }] : null; }
  if ((m = c.match(/^exhaust (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'exhaust', t }] : null; }
  if ((m = c.match(/^return (.+?) to (?:its|their) owners?'?s? hands?$/))) { const t = T(m[1]); return t ? [{ op: 'bounce', t }] : null; }
  if ((m = c.match(/^(?:recall|move) (.+?)(?: to (?:its|their) base)?$/)) && /^recall|to (?:its|their) base$/.test(c)) { const fb = / from a battlefield$/.test(m[1]); const t = T(m[1].replace(/ from a battlefield$/, '')); if (t && fb) t.where = 'bf'; return t ? [{ op: 'recall', t }] : null; }
  // moving a unit somewhere other than its base: "Move an enemy unit.", "...to that battlefield", "...to a battlefield where you have units"
  if ((m = c.match(/^move (.+?)(?: to (here|this battlefield|that battlefield|my battlefield|a battlefield where you have units|a location where there's a unit with the same controller))?$/)) && !/ to (?:its|their) base$/.test(c)) {
    const t = T(m[1]); if (!t || t.self || t.prev || t.all) return null;
    const dest = !m[2] ? 'any' : /where you have units/.test(m[2]) ? 'youHave' : /same controller/.test(m[2]) ? 'withCtl' : 'here';
    if (dest === 'here') t.notHere = true;
    if (may) t.upTo = true;
    return [{ op: 'moveU', t, dest }];
  }
  if ((m = c.match(/^heal (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'heal', t }] : null; }
  if ((m = c.match(/^channel (\d+|a|one|two) runes?( exhausted)?$/))) return [{ op: 'channel', n: NUMW[m[1]] || +m[1], exh: !!m[2] }];
  if ((m = c.match(/^play (a|an|one|two|three|four|\d+) (ready )?(gold) gear tokens?( exhausted)?(?: (?:to|in|into) your base)?$/i)))
    return [{ op: 'gearToken', n: NUMW[m[1].toLowerCase()] || +m[1], name: 'Gold', ready: !!m[2] && !m[4] }];
  if ((m = c.match(/^play (a|an|one|two|three|four|\d+) (ready )?\{?(\d+)\}? \{M\} ([A-Za-z' ]+?) unit tokens?(?: with \[(\w+)\])?(?: (to your base|at your base|into your base|in your base|here|there|to (?:a|this|that) battlefield(?: you control)?))?$/)))
    return [{ op: 'token', n: NUMW[m[1]] || +m[1], ready: !!m[2], m: +m[3], name: m[4], kw: m[5] ? m[5].toLowerCase() : null, where: m[6] && /here|there|this|that/.test(m[6]) ? 'here' : 'base' }];
  if ((m = c.match(/^(?:\[add\]|add) ((?:\{[^}]+\})+)$/i))) return [{ op: 'add', cost: parseCost(m[1]) }];
  if ((m = c.match(/^(?:you )?(?:score|gain) (\d+|a) points?$/))) return [{ op: 'score', n: +m[1] || 1 }];
  if (/^counter (?:a|that|an enemy) spell$/.test(c)) return [{ op: 'counter' }];
  if ((m = c.match(/^gain (\d+) xp$/))) return [{ op: 'xp', n: +m[1] }];
  if (/^empower (?:me|this)$/.test(c)) return [{ op: 'empower', t: { self: true } }];
  if (/^disempower (?:me|this)$/.test(c)) return [{ op: 'disempower', t: { self: true } }];
  { const pm = c.match(/^\[?predict(?: (\d+))?\]?$/i); if (pm) return [{ op: 'predict', n: +pm[1] || 1 }]; }
  // Show Off values, read from the card that was shown off: "[Predict] equal to its Power cost", "deal damage equal to that unit's Might to a unit"
  if (/^\[?predict\]? equal to its power cost$/i.test(c)) return [{ op: 'predict', n: 'soP' }];
  if ((m = c.match(/^deal damage equal to that (?:unit|card)'s might to (.+)$/i))) { const t = T(m[1]); return t ? [{ op: 'dmg', n: 'soM', t }] : null; }
  { const pm = c.match(/^\[?predict (\d+)\]?, then draw (\d+)$/i); if (pm) return [{ op: 'predict', n: +pm[1] }, { op: 'draw', n: +pm[2] }]; }
  // equipment moves: "attach a detached/an attached Equipment you control to a unit you control", Angle Shot's attach-or-detach
  if ((m = c.match(/^attach (?:a|an) (?:(detached|attached) )?equipment you control to a unit you control$/i))) return [{ op: 'moveEq', from: m[1] || 'any' }];
  if (/^attach or detach an equipment$/i.test(c)) return [{ op: 'moveEq', from: 'any', side: 'any', detach: true }];
  if (/^you may detach it$/i.test(c)) return null;
  if ((m = c.match(/^reveal the top card of your main deck, drawing it if it's a (spell|unit|gear)$/i))) return [{ op: 'revealDraw', type: { spell: 'S', unit: 'U', gear: 'G' }[m[1]] }];
  if ((m = c.match(/^pay ((?:\{[^}]+\})+) to (.+)$/))) { const sub = parseOps(m[2].charAt(0).toUpperCase() + m[2].slice(1) + '.'); return sub.manual.length || !sub.ops.length ? null : [{ op: 'mayPay', cost: parseCost(m[1]), ops: sub.ops }]; }
  return null;
}
/* "Choose an opponent. They reveal their hand. Choose a ... card from it, and ..." becomes one handPick op; the engine
   shows the caster the revealed hand, lets them pick, then does the rest */
function parseHandPick(body) {
  const b = body.replace(/\s+\./g, '.').replace(/\s+/g, ' ').trim();
  const hm = b.match(/^HANDPICK:(\w+)(?::(\d+):(\d+))?\.?$/i);
  if (hm) return hm[1] === 'discardDraw' ? { op: 'handPick', act: 'discardDraw', xp: +hm[2], n: +hm[3], may: true } : { op: 'handPick', act: hm[1] };
  const opp = '[Cc]hoose an opponent\\. They reveal their hand';
  const R = (src) => new RegExp('^' + src.replace(/OPP/g, opp) + '\\.?$', 'i');
  let m;
  if ((m = b.match(R('OPP\\. Choose an? (non-unit )?card from it, and recycle that card')))) return { op: 'handPick', act: 'recycle', filter: m[1] ? 'nonUnit' : '' };
  if ((m = b.match(R('OPP and you choose an? (\\w+) \\(?\\{?\\w*\\}?\\)? ?card from it\\. They recycle that card')))) return { op: 'handPick', act: 'recycle', filter: 'dom:' + m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() };
  if (b.match(R('OPP\\. Choose a card from it, and they discard that card'))) return { op: 'handPick', act: 'discard' };
  if (b.match(R('OPP\\. Choose a card revealed this way and banish it\\. When they hold, return it to their hand'))) return { op: 'handPick', act: 'banishHold' };
  if ((m = b.match(R('OPP\\. You may pay (\\d+) XP to choose a card from their hand\\. If you do, they discard that card and draw (\\d+)')))) return { op: 'handPick', act: 'discardDraw', xp: +m[1], n: +m[2], may: true };
  if (b.match(/^Choose a battlefield\. An opponent reveals their hand\. You may choose a unit from it\. They play that unit to that battlefield, ignoring any and all costs\. If they do, then do this: stun it\.?$/i)) return { op: 'handPick', act: 'playStun', filter: 'unit', may: true };
  return null;
}
function parseOps(text) {
  let body = text.replace(/\([^()]*\)/g, '').replace(/\[>\]/g, '').replace(/\s+/g, ' ').trim().replace(/\[(Stun|Buff)\]/g, (x, k) => k.toLowerCase());
  const ops = [], manual = [];
  if (!body) return { ops, manual };
  // fights: two units deal damage equal to their Might to each other (Rampage, Challenge, Clash of Giants, ...)
  { const fr = parseFight(body); if (fr) return { ops: fr, manual }; }
  // "Choose a friendly unit. It deals damage equal to its Might split among enemy units at battlefields. Then for each unit this kills, gain 1 XP." (Alpha Strike):
  // pick the striker, then the enemies in the order to hit them; each takes what kills it and the last takes the rest
  if (/^Choose a friendly unit\. It deals damage equal to its Might split among enemy units at battlefields\.(?: Then for each unit this kills, do this: Gain (\d+) XP\.?)?$/i.test(body)) {
    const xm = body.match(/Gain (\d+) XP/i);
    return { ops: [{ op: 'pick', t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false }, key: 'A', harm: false, label: 'Choose the unit that strikes' },
      { op: 'split', from: 'A', xp: xm ? +xm[1] : 0, t: { side: 'enemy', where: 'bf', kinds: ['U'], all: false, n: 8, upTo: true }, label: 'Choose enemy units in the order to strike them: each takes what kills it, the last takes the rest' }], manual };
  }
  // hand reveal and pick: an opponent reveals their hand to you, you choose a card from it (Sabotage, Mindsplitter, ...)
  { const hp = parseHandPick(body); if (hp) return { ops: [hp], manual }; }
  // stun, or something else if it's already stunned (Solari Chief, Existential Dread)
  let sm = body.match(/^(?:[Cc]hoose (.+?)\. If it is stunned, kill it\. Otherwise, stun it|[Ss]tun (.+?)\. If it's already stunned, return it to its owner's hand instead)\.?$/);
  if (sm) { const t = parseTarget(sm[1] || sm[2]); if (t) return { ops: [{ op: 'stun', t, ifStunned: sm[1] ? 'kill' : 'bounce' }], manual }; }
  for (let s of body.split(/(?<=[.!])\s+/)) {
    s = s.trim(); if (!s) continue;
    const low = s.charAt(0).toLowerCase() + s.slice(1);
    const pn = s.match(/^(PREVENTNEXT|SAVENEXT): (.+?)\.?$/);
    if (pn) { const t = parseTarget(pn[2]); if (t) { ops.push({ op: pn[1] === 'PREVENTNEXT' ? 'preventNext' : 'saveNext', t }); continue; } }
    const pv = s.match(/^PREVENTN:(\d+): (.+?)\.?$/);
    if (pv) { const t = parseTarget(pv[2]); if (t) { ops.push({ op: 'preventN', n: +pv[1], t }); continue; } }
    if (/^Prevent all spell and ability damage this turn\.?$/i.test(s)) { ops.push({ op: 'noSA' }); continue; } // Unyielding Spirit
    // Isolate: "Then, if there's an enemy unit alone at that battlefield, draw 1." (the battlefield the unit was moved from)
    const im = low.match(/^then, if there's an enemy unit alone at that battlefield, draw (\d+)[.!]?$/);
    if (im) { ops.push({ op: 'draw', n: +im[1], cond: 'enemyAloneFrom' }); continue; }
    const fhm = low.match(/^if you played this from your hand, (.+?)[.!]?$/);
    if (fhm) { const r = parseOps(fhm[1].charAt(0).toUpperCase() + fhm[1].slice(1) + '.'); if (!r.manual.length && r.ops.length) { ops.push(...r.ops.map(o => Object.assign(o, { cond: 'fromHand' }))); continue; } }
    // "[Level 6] Stun an enemy unit." runs only at that much XP
    const lvm = low.match(/^\[level (\d+)\] (.+)$/i);
    if (lvm) { const r = parseOps(lvm[2].charAt(0).toUpperCase() + lvm[2].slice(1)); if (!r.manual.length && r.ops.length) { ops.push({ op: 'ifLevel', lv: +lvm[1], ops: r.ops }); continue; } }
    // Show Off: "If you showed off (a unit), X." runs X only if a card was shown off as this was played
    let so = low.match(/^if you showed off(?: (?:a|an) [^,]+)?, (.+?)[.!]?$/);
    if (so) {
      const inst = so[1].match(/^play (two|three|four|five|six|\d+)(?: to your base)? instead$/);
      const last = ops[ops.length - 1];
      if (inst && last && last.op === 'token') { ops.pop(); ops.push({ op: 'ifSo', ops: [Object.assign({}, last, { n: NUMW[inst[1]] || +inst[1] })], otherwise: [last] }); continue; }
      const r = parseOps(so[1].charAt(0).toUpperCase() + so[1].slice(1) + '.');
      if (!r.manual.length && r.ops.length) { ops.push({ op: 'ifSo', ops: r.ops }); continue; }
      manual.push(s); continue;
    }
    // Abandon: "Counter a spell. Return it to its owner's hand instead of putting it in their trash."
    if (/^return it to its owner's hand instead of putting it in their trash[.!]?$/.test(low) && ops.length && ops[ops.length - 1].op === 'counter') { ops[ops.length - 1].toHand = true; continue; }
    // "you may pay {1} to [Predict], then reveal ..." — everything after "to" is what the payment buys
    if (/^(?:you may )?pay (?:\{[^}]+\})+ to /.test(low)) { const r = parseClause(low.replace(/[.!]$/, '')); if (r) ops.push(...r); else manual.push(s); continue; }
    const parts = low.replace(/[.!]$/, '').split(/,? then |,? and (?=(?:draw|deal|give|buff|ready|stun|kill|channel|play|gain|exhaust|recall) )| and then /);
    let okAll = true; const got = [];
    for (const p of parts) { const r = parseClause(p); if (!r) { okAll = false; break; } got.push(...r); }
    if (okAll) ops.push(...got); else manual.push(s);
  }
  return { ops, manual };
}
/* Additional costs: "You may pay {Calm} as an additional cost to play me", "As an additional cost to play this, exhaust a
   friendly unit", "As you play me, you may discard 1 as an additional cost. If you do, reduce my cost by {2}." and the
   follow-ups that depend on it ("If you do, X. Otherwise, Y.", "When you play me, if you paid the additional cost, X.").
   Sets fx.addl = { opt, cost, what, reduce, free, ready, paid: ops, unpaid: ops } and returns the remaining sentences. */
const ADDL_WHAT = [
  [/^discard (\d+|one)$/, m => ({ k: 'discard', n: +m[1] || 1 })],
  [/^spend (\d+) xp$/, m => ({ k: 'xp', n: +m[1] })],
  [/^exhaust a friendly unit$/, () => ({ k: 'exhaust', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true } })],
  [/^kill a friendly unit$/, () => ({ k: 'kill', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true } })],
  [/^kill a friendly \[mighty\] unit$/, () => ({ k: 'kill', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true, minM: 5 } })],
  [/^kill a friendly gear$/, () => ({ k: 'kill', t: { side: 'friend', kinds: ['G'], where: 'any', n: 1, notSelf: true } })],
  [/^kill a friendly unit or gear$/, () => ({ k: 'kill', t: { side: 'friend', kinds: ['U', 'G'], where: 'any', n: 1, notSelf: true } })],
  [/^return a friendly unit to its owner's hand$/, () => ({ k: 'bounce', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true } })],
  [/^return a friendly gear to its owner's hand$/, () => ({ k: 'bounce', t: { side: 'friend', kinds: ['G'], where: 'any', n: 1, notSelf: true } })],
  [/^spend a buff$/, () => ({ k: 'unbuff', t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, notSelf: true, buffed: true } })],
  [/^exhaust your legend$/, () => ({ k: 'legend' })],
  // the phrase is lowercased for matching; restore the capital so {calm} parses as Calm power, not nothing
  [/^pay ((?:\{[^}]+\})+)$/, m => ({ k: 'pay', cost: parseCost(m[1].replace(/\{([a-z])([a-z]*)\}/g, (x, a, b) => '{' + a.toUpperCase() + b + '}')) })],
];
function addlWhat(ph) {
  ph = ph.trim().toLowerCase().replace(/\.$/, '');
  for (const [re, f] of ADDL_WHAT) { const m = ph.match(re); if (m) return f(m); }
  return null;
}
function parseAddl(c, fx, sents) {
  const out = []; let A = null;
  const PATS = [
    // You may pay {Calm} / discard 1 / kill a friendly unit ... as an additional cost to play me.
    [/^(?:If [^,]+, )?you may (.+?) as an additional cost to play (?:me|this)\.$/i, m => ({ opt: true, what: m[1], cond: /^If /i.test(m[0]) })],
    // As you play me, you may discard 1 as an additional cost.
    [/^As you play (?:me|this), you may (.+?) as an additional cost\.$/i, m => ({ opt: true, what: m[1] })],
    // As an additional cost to play this, (you may) exhaust a friendly unit.
    [/^As an additional cost to play (?:me|this), (you may )?(.+?)\.$/i, m => ({ opt: !!m[1], what: m[2] })],
  ];
  for (let k = 0; k < sents.length; k++) {
    const s0 = sents[k];
    const pre = (s0.match(/^(?:\[(?:Action|Reaction|Accelerate|Assault(?: \d+)?|Tank|Ambush|Hidden|Ganking|Deflect(?: \d+)?|Weaponmaster)\]\s*)+/) || [''])[0];
    const s = s0.slice(pre.length);
    if (!A) {
      let hit = null;
      for (const [re, f] of PATS) { const m = s.match(re); if (m) { hit = f(m); break; } }
      if (hit && !hit.cond) {
        const w = addlWhat(hit.what);
        if (w) { A = { opt: hit.opt, what: w, paid: [], unpaid: [] }; if (w.k === 'pay') A.cost = w.cost; fx.addl = A; if (pre) out.push(pre.trim()); continue; }
      }
      out.push(s0); continue;
    }
    let m;
    if ((m = s.match(/^If you do, (?:reduce my cost by|I cost) ((?:\{[^}]+\})+)(?: less)?\.$/i))) { A.reduce = parseCost(m[1]); continue; }
    if ((m = s.match(/^If you do, I cost \{(\d+)\} less\.$/i))) { A.reduce = parseCost('{' + m[1] + '}'); continue; }
    if (/^If you do, ignore this spell's cost\.$/i.test(s)) { A.free = true; continue; }
    if (/^If you do, I enter ready\.$/i.test(s)) { A.ready = true; continue; }
    if ((m = s.match(/^If you paid the additional cost, (.+?) instead\.$/i))) {
      // e.g. "Deal 3 to a unit at a battlefield. If you paid the additional cost, deal 5 to it instead."
      const prev = out[out.length - 1] || '', mm = m[1].match(/^deal (\d+) to it$/i), pm = prev.match(/^Deal \d+ to /);
      if (mm && pm) { A.insteadBase = /^Deal \d+/; A.insteadText = 'Deal ' + mm[1]; continue; }
      out.push(s); continue;
    }
    if ((m = s.match(/^(?:When you play me, )?if you (?:do|paid (?:the|my) additional cost), (.+)$/i))) {
      const r = parseOps(m[1]);
      if (r.manual.length) { out.push(s); A.partial = true; } else A.paid.push(...r.ops);
      continue;
    }
    if ((m = s.match(/^Otherwise, (.+)$/i))) { const r = parseOps(m[1]); if (r.manual.length) out.push(s); else A.unpaid.push(...r.ops); continue; }
    out.push(s);
  }
  return out;
}
function parseCard(c) {
  const fx = { move: null, play: null, conquer: null, hold: null, death: null, attack: null, defend: null,
    begin: null, youConquer: null, youHold: null, end: null, bfConquer: null, bfHold: null,
    abilities: [], statics: [], legionCost: 0, manual: [], legion: false, empM: 0, empKw: {}, becomeEmp: null };
  const t = c.text;
  if (!t) { fx.auto = true; return fx; }
  if (/(?:^|[\s(])(?:This enters|I enter) exhausted\./i.test(t)) fx.entersExh = true;
  let body = t.replace(/\([^()]*\)/g, '').replace(/\s+/g, ' ').trim();
  body = body.replace(/(?:^|\s)This enters exhausted\.\s*/gi, ' ').trim();
  // [Empower] COST: an ability that empowers this card, usable only while it isn't Empowered
  body = body.replace(/\[Empower\] (?:— )?((?:\{[^}]+\}|Discard (?:\d+|an? spell)|Kill a friendly unit|, )+?)(?: or ((?:\{[^}]+\})+))?(?:\.? This ability costs \{(\d+)\} less (if you control (\d+) or fewer runes|for each rune you control))?(?:\.|(?=\s)|$)/i, (x, cost, alt, red, how, lim) => {
    const reduce = red ? { n: +red, each: /each rune/.test(how), max: lim ? +lim : null } : null;
    for (const cs of [cost, alt].filter(Boolean)) {
      const pc = parseCost(cs.replace(/,\s*$/, ''));
      const pre = /Kill a friendly unit/i.test(cs) ? [{ op: 'kill', t: parseTarget('a friendly unit') }] : [];
      fx.abilities.push({ cost: pc, ops: pre.concat([{ op: 'empower', t: { self: true } }]), manual: [], text: `[Empower] ${cs.replace(/,\s*$/, '').trim()}: Empower ${c.type === 'G' ? 'this' : 'me'}.`, speed: '', emp: true, reduce, restrict: 'Use only if not Empowered.' });
    }
    fx.empower = true;
    return ' ';
  }).replace(/\s+/g, ' ').trim();
  body = body.replace(/Choose a unit and an Equipment with the same controller\. Attach that Equipment to that unit or detach that Equipment from that unit\./i, 'Attach or detach an Equipment.');
  body = body.replace(/reveal the top card of your Main Deck\. If it's an? (spell|unit|gear), draw it\./gi, "reveal the top card of your Main Deck, drawing it if it's a $1.");
  body = body.replace(/When you play me, choose up to (one|two) (enemy|friendly)? ?units? at each location\. Deal (\d+) to (?:them|it)\./gi, (x, n, side, d) => `When you play me, deal ${d} to up to ${n} ${side ? side + ' ' : ''}unit at each location.`);
  // Counter Strike, Highlander, Tactical Retreat: a one-time shield on a chosen unit for this turn
  body = body.replace(/Choose (an? (?:friendly |enemy )?unit)\. The next time that unit would be dealt damage this turn, prevent it\./i, 'PREVENTNEXT: $1.')
    .replace(/Choose (an? (?:friendly |enemy )?unit)\. The next time it would die this turn, heal it, exhaust it, and recall it instead\./i, 'SAVENEXT: $1.')
    .replace(/Choose (an? (?:friendly |enemy )?unit)\. Prevent the next (\d+) damage that would be dealt to it this turn\./i, 'PREVENTN:$2: $1.'); // Ki Barrier
  // "When you play me, choose an opponent. They reveal their hand. ..." runs over several sentences: fold it into one handPick
  body = body.replace(/When you play me, choose an opponent\. They reveal their hand\. Choose a card from it, and they discard that card\./i, 'When you play me, HANDPICK:discard.')
    .replace(/When you play me, choose an opponent\. They reveal their hand\. Choose a card revealed this way and banish it\. When they hold, return it to their hand(?: \([^()]*\))?\s*\./i, 'When you play me, HANDPICK:banishHold.')
    .replace(/When you play me, choose an opponent\. They reveal their hand\. You may pay (\d+) XP to choose a card from their hand\. If you do, they discard that card and draw (\d+)\./i, 'When you play me, HANDPICK:discardDraw:$1:$2.');
  body = body.replace(/\[Equip\] (?:\{[^}]+\})+\s*/g, '').replace(/\[Repeat\] (?:\{[^}]+\})+\s*/g, '');
  const KW = /\[(?:Accelerate|Assault(?: \d+)?|Shield(?: \d+)?|Tank|Ganking|Hidden|Temporary|Deflect(?: \d+)?|Backline|Ambush|Deploy|Quick-Draw|Vision|Unique|Mighty|Hunt(?: \d+)?|Repeat|Weaponmaster|Action|Reaction)\]/g;
  const KWL = new RegExp('^(?:' + KW.source + '[\\s,]*)+');
  const TRIG = [
    ['play', /^(\[Legion\] — )?When you play (?:me|this)(?: to a battlefield)?, (.+)$/i],
    ['playHold', /^When you play me or when I hold, (.+)$/i], ['exhausted', /^When I become exhausted, (.+)$/i],
    ['conquer', /^When I conquer, (.+)$/i], ['hold', /^When I hold, (.+)$/i],
    ['playAttack', /^When you play me or I attack, (.+)$/i], ['attackTags4', /^When I attack while your units have all 4 tags, (.+)$/i],
    ['attack', /^When I attack, (.+)$/i], ['move', /^When I move(?: to a battlefield)?, (.+)$/i], ['defend', /^When I defend, (.+)$/i],
    ['attackDefend', /^When I attack or defend, (.+)$/i], ['sdBegin', /^When a showdown begins here, (.+)$/i],
    ['death', /^\[Deathknell\] —? ?(.+)$/i],
    ['begin', /^At (?:the )?start of your Beginning Phase, (.+)$/i],
    ['end', /^At (?:the )?end of your turn, (.+)$/i],
    ['bfConquer', /^When you conquer here, (.+)$/i], ['bfHold', /^When you hold here, (.+)$/i],
    ['youConquer', /^When you conquer, (.+)$/i], ['youHold', /^When you hold, (.+)$/i],
  ];
  const STAT = [
    [/^Your units have \+(\d+) \{M\}\.?$/i, m => ({ k: 'allM', n: +m[1] })],
    [/^Other friendly units (?:have \+(\d+) \{M\} here|here have \+(\d+) \{M\})\.?$/i, m => ({ k: 'hereM', n: +(m[1] || m[2]) })],
    [/^Other friendly units have \+(\d+) \{M\}\.?$/i, m => ({ k: 'otherM', n: +m[1] })],
    [/^(?:Other )?friendly units here have \[Assault\]\.?$/i, () => ({ k: 'hereAssault' })],
    [/^(?:Other )?friendly units here have \[Shield\]\.?$/i, () => ({ k: 'hereShield' })],
    [/^(?:Other friendly|Your) units enter ready\.?$/i, () => ({ k: 'enterReady' })],
    [/^Units you play to battlefields you control enter ready\.?$/i, () => ({ k: 'enterReadyBf' })],
    [/^I enter ready\.?$/i, () => ({ k: 'selfReady' })],
    [/^Stunned enemy units here have -(\d+) \{M\}, to a minimum of 1 \{M\}\.?$/i, m => ({ k: 'stunnedEnemyHereM', n: +m[1] })],
    [/^While there's a stunned enemy unit here, I have \+(\d+) \{M\}\.?$/i, m => ({ k: 'stunHereSelfM', n: +m[1] })],
    [/^If an opponent controls a stunned unit, I cost \{(\d+)\} less and enter ready\.?$/i, m => ({ k: 'stunDiscount', n: +m[1] })],
    [/^When you \[?stun\]? an enemy unit at a battlefield, you may move me to that battlefield\.?$/i, () => ({ k: 'onStunMoveMe' })],
    [/^When an opponent plays a unit while I'm at a battlefield, \[?stun\]? it\.?$/i, () => ({ k: 'stunPlayed' })],
    [/^They can't move it this turn\.?$/i, () => ({ k: 'noop' })],
    [/^When you move an enemy unit, you may exhaust this to \[?stun\]? it\.?$/i, () => ({ k: 'moveStun' })],
    [/^When you kill a stunned enemy unit, you may exhaust this to draw (\d+)\.?$/i, m => ({ k: 'killStunnedDraw', n: +m[1] })],
    [/^When a stunned enemy unit here dies, draw (\d+)\.?$/i, m => ({ k: 'stunnedDiesDraw', n: +m[1] })],
    // "alone" means no other friendly units at that battlefield
    [/^While a friendly unit defends alone, it gets \+(\d+) \{M\}\.?$/i, m => ({ k: 'defAloneM', n: +m[1] })],
    [/^While I'm attacking or defending alone, I have \+(\d+) \{M\}\.?$/i, m => ({ k: 'aloneSelfM', n: +m[1] })],
    [/^When a friendly unit attacks or defends alone, give it \+(\d+) \{M\} this turn\.?$/i, m => ({ k: 'aloneTmpM', n: +m[1] })],
    [/^While a unit here is defending alone, it has -(\d+) \{M\}\.?$/i, m => ({ k: 'bfDefAloneM', n: -m[1] })],
    [/^Your \[Deathknell\] effects trigger an additional time\.?$/i, () => ({ k: 'dkExtra' })],
    [/^Friendly \[Deathknell\] effects here trigger an additional time\.?$/i, () => ({ k: 'dkExtraHere' })],
    [/^I must be assigned combat damage last\.?$/i, () => ({ k: 'backline' })],
    [/^I can't be chosen by enemy spells and abilities\.?$/i, () => ({ k: 'untargetable' })],
    [/^Units can move here from anywhere\.?$/i, () => ({ k: 'moveAnywhere' })],
    [/^Any amount of your damage is enough to kill enemy units\.?$/i, () => ({ k: 'anyDmgKills' })],
    [/^I have \[Shield (\d+)\] while I'm at a battlefield with exactly one other unit you control\.?$/i, m => ({ k: 'pairShield', n: +m[1] })], // Disciple of Shen
    [/^While you control (\d+) or more runes, prevent all damage that enemy spells and abilities would deal to me\.?$/i, m => ({ k: 'saWard', n: +m[1] })], // Esteemed Hierophant
    [/^\[Level (\d+)\] \[>\] I have \+(\d+) \{M\}(?: and enter ready)?\.?$/i, m => ({ k: 'level', lv: +m[1], n: +m[2], ready: /enter ready/.test(m[0]) })],
    [/^\[Legion\] — I cost \{(\d+)\} less\.?$/i, m => ({ k: 'legionCost', n: +m[1] })],
  ];
  const ABIL = /^(?:\[(Reaction|Action)\](?:, \[Legion\])? (?:\[>\] )?)?((?:(?:Discard \d+|Kill this|Spend \d+ XP|Exhaust me|Disempower (?:me|this)|\{[^}]+\})(?:, | )?)+): (?:\[(Reaction|Action)\](?:, \[Legion\])? — )?(.+)$/;
  let sents = body.split(/(?<=[.!])\s+(?=[A-Z\[{])/).map(x => x.trim()).filter(Boolean);
  sents = parseAddl(c, fx, sents);
  // "...choose an enemy unit. If it is stunned, kill it. Otherwise, stun it." reads as one effect
  for (let i = sents.length - 1; i > 0; i--) if (/^(?:If it is stunned|Otherwise,|If it's already stunned|(?:We|They) deal damage equal to)/.test(sents[i])) sents.splice(i - 1, 2, sents[i - 1] + ' ' + sents[i]);
  // a [Deathknell] effect can run over several sentences ("Draw 1. If it's your Beginning Phase, draw 2 instead."): join them when that reads
  for (let i = 0; i < sents.length; i++) {
    const dk = sents[i].match(/\[Deathknell\] (?:\[>\] |— )?(.+)$/); if (!dk) continue;
    if (!parseDeath(fx, dk[1]).manual.length && !(sents[i + 1] && / instead\.$/.test(sents[i + 1]))) continue;
    for (let j = i + 1; j < Math.min(sents.length, i + 4) && !/^\[|^When |^At /.test(sents[j]); j++) {
      const joined = dk[1] + ' ' + sents.slice(i + 1, j + 1).join(' ');
      if (!parseDeath(fx, joined).manual.length) { sents.splice(i, j - i + 1, sents.slice(i, j + 1).join(' ')); break; }
    }
  }
  const spellBody = [];
  let lastAbility = null, prevAbil = false;
  let skipNext = null, trigIdx = null;
  for (let s0 of sents) {
    // a by-hand sentence that only continues the trigger or ability before it ("Then recycle it.") keeps that trigger's label
    const prevIdx = trigIdx; trigIdx = null;
    const speed0 = (s0.match(/^\[(Reaction|Action)\]/) || [])[1] || '';
    let s = s0.replace(KWL, '').replace(/^[\s,—]+/, '').replace(/^\[>\] /, '').trim() || s0;
    if (skipNext && skipNext.test(s)) { skipNext = null; continue; }
    if (/^Use only|^Use this ability only|^Spend this/i.test(s)) { if (lastAbility) lastAbility.restrict = s; continue; }
    // Baron Nashor style: "As you play me, add the Baron Pit battlefield token to the board if it's not there already. If you do, I enter there."
    let bm = s.match(/^As you play me, add the (.+?) battlefield token to the board if it's not there already\.$/i);
    if (bm) { fx.addBf = bm[1]; skipNext = /^If you do, I enter there\.$/i; continue; }
    // Kha'Zix: "When I attack or defend, if an enemy unit is alone here, give me +2 {M} this turn and gain 2 XP."
    let ka = s.match(/^When I attack or defend, if an enemy unit is alone here, give me \+(\d+) \{M\} this turn and gain (\d+) XP\.$/i);
    if (ka) { const ops = [{ op: 'might', n: +ka[1], t: { self: true }, cond: 'enemyAlone' }, { op: 'xp', n: +ka[2], cond: 'enemyAlone' }]; fx.attack = (fx.attack || []).concat(ops); fx.defend = (fx.defend || []).concat(ops.map(x => Object.assign({}, x))); continue; }
    let dm = s.match(/^\[Disarm (\d+)\]$/i);
    if (dm) { fx.attack = (fx.attack || []).concat([{ op: 'might', n: -dm[1], t: parseTarget('an enemy unit here') }]); prevAbil = false; continue; }
    if (prevAbil && lastAbility && /^Gain \d+ XP\.$/i.test(s)) { lastAbility.ops.push({ op: 'xp', n: +s.match(/\d+/)[0] }); lastAbility.text += ' ' + s; prevAbil = false; continue; }
    prevAbil = false;
    let bpm = s.match(/^For each player, the first time they play a unit or gear here each turn, they (.+)$/i);
    if (bpm) { const r = parseOps(bpm[1]); if (!r.manual.length) { fx.bfPlayFirst = r.ops; continue; } }
    bpm = s.match(/^While you control this battlefield, when you play a spell, if you spent \{(\d+)\} or more, (.+)$/i);
    if (bpm) { const r = parseOps(bpm[2]); if (!r.manual.length) { fx.bfSpell = { min: +bpm[1], ops: r.ops }; continue; } }
    // [Show Off] a X: an optional "as you play" choice to reveal a matching card from hand or pick another friendly one on the board
    const som = s.match(/^\[Show Off\] (.+?)\.$/i);
    if (som) { const f = soFilter(som[1]); if (f) { fx.showOff = Object.assign(fx.showOff || {}, { f, what: som[1] }); continue; } }
    if (/^I enter ready if you showed off\.$/i.test(s)) { fx.showOff = Object.assign(fx.showOff || {}, { ready: true }); continue; }
    let done = false;
    const em = s0.replace(KWL, '').replace(/^[\s,—]+/, '').match(/^\[Empowered\] \[>\] (?:\[>>\] )?(.+)$/);
    if (em) {
      if (/^If a spell or ability that chooses me would stun me, give me -\{M\}, or return me to hand, give me \+(\d+) \{M\} this turn instead\.$/.test(em[1])) { fx.empNoHarm = +em[1].match(/\+(\d+)/)[1]; continue; }
      const hv = em[1].match(/^I have (.+?)\.?$/);
      if (hv) {
        const parts = hv[1].split(/,? and |, /), left = [];
        for (const pt of parts) {
          let q;
          if ((q = pt.match(/^\+(\d+) \{M\}$/))) fx.empM += +q[1];
          else if ((q = pt.match(/^\[(Assault|Shield|Deflect|Tank|Ganking|Backline)(?: (\d+))?\]$/))) fx.empKw[q[1].toLowerCase()] = +(q[2] || 1);
          else left.push(pt);
        }
        if (left.length) fx.manual.push('While Empowered: ' + left.map(x => /^can/.test(x) ? 'I ' + x : 'I have ' + x).join(' and ') + '.');
      } else if (/^\[Deathknell\]/.test(em[1])) { const r = parseDeath(fx, em[1].replace(/^\[Deathknell\] —? ?/, '')); fx.empDeath = r.ops; if (r.manual.length) { fx.manual.push('While Empowered: Deathknell: ' + r.manual.join(' ')); trigIdx = [fx.manual.length - 1]; } }
      else { fx.manual.push('While Empowered: ' + em[1]); trigIdx = [fx.manual.length - 1]; }
      continue;
    }
    const st = s.replace(/\[Stun\]/g, 'stun').match(/^When you stun (an enemy unit|one or more enemy units), (.+)$/i);
    if (st) { const r = parseOps(st[2]); if (!r.manual.length) { fx[/one or more/.test(st[1]) ? 'onStunAny' : 'onStun'] = r.ops; continue; } }
    // Gangplank: "If a spell or ability that chooses me would stun me, give me -{M}, or return me to hand, give me +3 {M} this turn instead."
    const be = s.match(/^When I become \[?Empowered\]?, (.+)$/i);
    if (be) { const r = parseOps(be[1]); fx.becomeEmp = r.ops; if (r.manual.length) fx.manual.push('When Empowered: ' + r.manual.join(' ')); continue; }
    for (const [re, f] of STAT) { const m = s.match(re); if (m) { const st = f(m); if (st.k === 'legionCost') fx.legionCost = st.n; else fx.statics.push(st); done = true; break; } }
    if (done) continue;
    const am = s.match(ABIL);
    if (am) {
      const cost = parseCost(am[2]);
      if (cost.tap || cost.e || cost.any || Object.keys(cost.p).length || cost.killThis || cost.disemp) {
        const r = parseOps(am[4].replace(KWL, '').trim());
        lastAbility = { cost, ops: r.ops, manual: r.manual, text: s, speed: (am[1] || am[3] || speed0).toLowerCase() };
        fx.abilities.push(lastAbility); if (r.manual.length) { fx.manual.push('Ability: ' + r.manual.join(' ')); trigIdx = [fx.manual.length - 1]; }
        prevAbil = true;
        continue;
      }
    }
    s = s.replace(KWL, '').replace(/^[\s,—]+/, '').trim();
    if (!s || /^[.\s—,]*$/.test(s)) continue;
    for (const [k, re] of TRIG) {
      const m = s.match(re); if (!m) continue;
      const eff = k === 'play' ? m[2] : m[1];
      if (k === 'play' && m[1]) fx.legion = true;
      const r = k === 'death' ? parseDeath(fx, eff) : parseOps(eff);
      if (k === 'attackDefend') { fx.attack = (fx.attack || []).concat(r.ops); fx.defend = (fx.defend || []).concat(r.ops); }
      else if (k === 'playHold') { fx.play = (fx.play || []).concat(r.ops); fx.hold = (fx.hold || []).concat(r.ops); }
      else if (k === 'playAttack') { fx.play = (fx.play || []).concat(r.ops); fx.attack = (fx.attack || []).concat(JSON.parse(JSON.stringify(r.ops))); }
      else if (k === 'attackTags4') { fx.attack = (fx.attack || []).concat(r.ops.map(o => Object.assign(o, { cond: 'tags4' }))); }
      else fx[k] = (fx[k] || []).concat(r.ops);
      if (r.manual.length && k === 'playHold') { fx.manual.push(labelTrig('play') + r.manual.join(' '), labelTrig('hold') + r.manual.join(' ')); trigIdx = [fx.manual.length - 2, fx.manual.length - 1]; }
      else if (r.manual.length) { fx.manual.push(labelTrig(k === 'attackDefend' || k === 'attackTags4' ? 'attack' : k === 'playAttack' ? 'play' : k) + r.manual.join(' ')); trigIdx = [fx.manual.length - 1]; }
      done = true; break;
    }
    if (done) continue;
    if (/^\[Legion\] — /.test(s)) { fx.manual.push(s); continue; }
    if (c.type === 'S') spellBody.push(s);
    else if (prevIdx && !/^\[/.test(s) && !prevIdx.every(i => fx.manual[i].startsWith(labelTrig('play')))) { for (const i of prevIdx) fx.manual[i] += ' ' + s; trigIdx = prevIdx; }
    else fx.manual.push(s);
  }
  if (c.type === 'S') {
    const r = parseOps(spellBody.join(' ')); fx.play = r.ops; fx.manual.push(...r.manual);
    // Rampage: "If you paid the additional cost, give the friendly unit +2 {M} this turn" lands between the picks and the fight
    if (fx.addl && fx.play.some(o => o.op === 'fight') && fx.addl.paid.length === 1 && fx.addl.paid[0].op === 'might' && fx.addl.paid[0].t && fx.addl.paid[0].t.side === 'friend') {
      const fi = fx.play.findIndex(o => o.op === 'fight');
      fx.addl.playPaid = fx.play.slice(0, fi).concat([{ op: 'might', n: fx.addl.paid[0].n, t: { key: 'A' } }], fx.play.slice(fi)); fx.addl.paid = [];
    }
    // "If you paid the additional cost, deal 5 to it instead": the paid version replaces the base effect
    if (fx.addl && fx.addl.insteadText) { const r2 = parseOps(spellBody.join(' ').replace(fx.addl.insteadBase, fx.addl.insteadText)); if (!r2.manual.length && !r.manual.length) fx.addl.playPaid = r2.ops; else fx.manual.push('If you paid the additional cost, ' + fx.addl.insteadText + ' instead.'); }
  }
  fx.auto = fx.manual.length === 0;
  return fx;
}
/* [Deathknell] text: conditions are checked as the unit dies ("if I died alone", "if I was [Mighty]",
   "if it's your Beginning Phase ... instead"), so each op carries an `if` that die() tests */
function parseDeath(fx, eff) {
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1).replace(/[.!]?$/, '.');
  let e = eff.replace(/\([^()]*\)/g, '').replace(/\[>\]/g, '').replace(/\s+/g, ' ').trim().replace(/\bat my battlefield\b/gi, 'here');
  let m;
  for (const [re, k] of [[/^If I died alone, (.+)$/i, 'alone'], [/^If I didn't die alone, (.+)$/i, 'notAlone'], [/^If I was \[Mighty\], (.+)$/i, 'mighty']]) {
    if ((m = e.match(re))) { const r = parseOps(cap(m[1])); r.ops.forEach(o => { o.if = k; }); return r; }
  }
  if ((m = e.match(/^(.+?[.!]) If it's your Beginning Phase, (.+?) instead\.?$/i))) {
    const a = parseOps(m[1]), b = parseOps(cap(m[2]));
    if (!a.manual.length && !b.manual.length) return { ops: a.ops.map(o => Object.assign(o, { if: 'notBegin' })).concat(b.ops.map(o => Object.assign(o, { if: 'begin' }))), manual: [] };
  }
  if (/^Recycle me to ready your runes\.?$/i.test(e)) return { ops: [{ op: 'recycleSelf', ops: [{ op: 'readyRunes', n: 99 }] }], manual: [] };
  if (/^Repeat this gear's play effect\.?$/i.test(e) && fx.play && fx.play.length) return { ops: JSON.parse(JSON.stringify(fx.play)), manual: [] };
  if ((m = e.match(/^You may play a unit with cost no more than \{(\d+)\} and no more than \{A\} from your trash, ignoring its cost\.?$/i))) return { ops: [{ op: 'freePlay', from: 'trash', maxE: +m[1], maxP: 1, free: 'all', may: true }], manual: [] };
  if (/^Play a unit from your hand to your base, ignoring its Energy cost\.?$/i.test(e)) return { ops: [{ op: 'freePlay', from: 'hand', free: 'energy' }], manual: [] };
  if (/^Banish the top card of your Main Deck\. You may play it, ignoring its Energy cost\.?$/i.test(e)) return { ops: [{ op: 'freePlay', from: 'top', free: 'energy', may: true }], manual: [] };
  if (/^Choose an opponent\. They reveal their hand\. You can look at their facedown cards this turn\. Gain (\d+) XP\.?$/i.test(e)) return { ops: [{ op: 'revealHand' }, { op: 'xp', n: +e.match(/Gain (\d+) XP/i)[1] }], manual: [] };
  const r = parseOps(e);
  if (/^You may kill /i.test(e)) r.ops.forEach(o => { if (o.op === 'kill' && o.t) o.t.upTo = true; });
  return r;
}
function labelTrig(k) { return ({ sdBegin: 'Showdown begins: ', play: 'On play: ', conquer: 'On conquer: ', hold: 'On hold: ', death: 'Deathknell: ', attack: 'On attack: ', move: 'On move: ', defend: 'On defend: ', begin: 'Beginning: ', end: 'End of turn: ', becomeEmp: 'When Empowered: ', bfConquer: 'Conquer here: ', bfHold: 'Hold here: ', youConquer: 'When you conquer: ', youHold: 'When you hold: ', exhausted: 'When exhausted: ' })[k] || ''; }

/* ------------------------------------------------------------ deck codes
   Implements the Piltover Archive RiftboundDeckCodes format (v1–v6) from its spec. */
const SETS = { OGN: 0, OGS: 1, ARC: 2, SFD: 3, UNL: 4, VEN: 5, RAD: 6 };
const VARS = { '': 0, a: 1, s: 2, '*': 2, b: 3 };
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32dec(str) {
  const out = []; let buf = 0, bits = 0;
  for (const ch of str.replace(/[\s=]/g, '')) {
    const v = B32.indexOf(ch.toUpperCase()); if (v < 0) throw new Error('Invalid character in deck code');
    buf = (buf << 5) | v; bits += 5;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); }
  }
  return out;
}
function b32enc(bytes) {
  let s = '', buf = 0, bits = 0;
  for (const b of bytes) { buf = (buf << 8) | b; bits += 8; while (bits >= 5) { bits -= 5; s += B32[(buf >> bits) & 31]; } }
  if (bits > 0) s += B32[(buf << (5 - bits)) & 31];
  return s;
}
function varint(n) { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return o; }
function decodeDeckCode(code) {
  const b = b32dec(code.trim()); let i = 0;
  const byte = () => { if (i >= b.length) throw new Error('Deck code ended early'); return b[i++]; };
  const vi = () => { let r = 0, sh = 0; for (;;) { const x = byte(); r |= (x & 127) << sh; if (!(x & 128)) return r; sh += 7; } };
  const fv = byte(), format = fv >> 4, ver = fv & 15;
  if (format !== 1 || ver < 1 || ver > 6) throw new Error('Unsupported deck code version');
  const setName = n => { const s = Object.keys(SETS).find(k => SETS[k] === n); if (!s) throw new Error('Unknown set in deck code'); return s; };
  const varName = n => { if (n === 2) return 's'; const v = Object.keys(VARS).find(k => VARS[k] === n); if (v === undefined) throw new Error('Unknown variant'); return v; };
  let flagged = ver >= 4;
  if (ver >= 5) flagged = byte() === 1;
  const num = () => {
    if (!flagged) return String(vi()).padStart(3, '0');
    const f = byte(), n = vi();
    return f === 2 ? 'SP' + n : f === 1 ? 'R' + String(n).padStart(2, '0') : String(n).padStart(3, '0');
  };
  const group = (count, out) => {
    const nc = vi(), set = setName(byte()), v = varName(byte());
    for (let j = 0; j < nc; j++) out.push({ code: `${set}-${num()}${v}`, count });
  };
  const fixed = (max) => { const out = []; for (let c = max; c >= 1; c--) { const g = vi(); for (let k = 0; k < g; k++) group(c, out); } return out; };
  const sparse = () => { const out = []; const nc = vi(); for (let k = 0; k < nc; k++) { const c = vi(), g = vi(); for (let q = 0; q < g; q++) group(c, out); } return out; };
  const ref = () => { const set = setName(byte()), v = varName(byte()); return `${set}-${num()}${v}`; };
  let main, side = [], champ = null, legends = [];
  if (ver >= 5) { main = sparse(); side = sparse(); }
  else { main = fixed(12); if (ver >= 2) side = fixed(3); }
  if (ver >= 3 && i < b.length && byte() === 1) champ = ref();
  if (ver >= 6) { const n = vi(); for (let k = 0; k < n; k++) legends.push(ref()); }
  return { main, side, champ, legends };
}
function encodeDeckCode(main, side, champ) {
  const parse = code => { const m = code.match(/^([A-Z0-9]+)-((?:R|SP)?\d+)([a-z*]?)$/); return m && { set: m[1], num: m[2], v: m[3] }; };
  const all = [...main, ...side];
  if (all.some(c => !parse(c.code) || !(parse(c.code).set in SETS))) return null;
  const runeOrSp = all.some(c => /^(R|SP)/.test(parse(c.code).num)) || (champ && /^(R|SP)/.test(parse(champ).num));
  const special = all.some(c => /^SP/.test(parse(c.code).num));
  const hi = main.some(c => c.count > 12) || side.some(c => c.count > 3);
  const ver = hi || special ? 5 : runeOrSp ? 4 : 3, flagged = runeOrSp;
  const numBytes = n => { if (ver < 4 && !flagged) return varint(parseInt(n)); if (ver >= 5 && !flagged) return varint(parseInt(n));
    if (n.startsWith('SP')) return [2, ...varint(parseInt(n.slice(2)))]; if (n.startsWith('R')) return [1, ...varint(parseInt(n.slice(1)))]; return [0, ...varint(parseInt(n))]; };
  const groups = cards => { const g = new Map(); for (const c of cards) { const p = parse(c.code), k = SETS[p.set] * 10 + VARS[p.v]; if (!g.has(k)) g.set(k, { set: SETS[p.set], v: VARS[p.v], nums: [] }); g.get(k).nums.push(p.num); }
    return [...g.values()].sort((a, b) => a.set - b.set || a.v - b.v).map(x => (x.nums.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), x)); };
  const out = [(1 << 4) | ver];
  const writeGroups = gs => { for (const g of gs) { out.push(...varint(g.nums.length), g.set, g.v); for (const n of g.nums) out.push(...numBytes(n)); } };
  const section = (cards, max) => {
    if (ver >= 5) { const counts = [...new Set(cards.map(c => c.count))].sort((a, b) => b - a); out.push(...varint(counts.length));
      for (const c of counts) { const gs = groups(cards.filter(x => x.count === c)); out.push(...varint(c), ...varint(gs.length)); writeGroups(gs); } }
    else for (let c = max; c >= 1; c--) { const gs = groups(cards.filter(x => x.count === c)); out.push(...varint(gs.length)); writeGroups(gs); }
  };
  if (ver >= 5) out.push(flagged ? 1 : 0);
  section(main, 12); section(side, 3);
  if (champ) { const p = parse(champ); out.push(1, SETS[p.set], VARS[p.v], ...numBytes(p.num)); } else out.push(0);
  return b32enc(out);
}

/* ------------------------------------------------------------ deck model
   deck = {name, legend, champ, main:[idx...], runes:[idx...], bfs:[idx...], side:[idx...]} */
function deckFromEntries(entries, champCode, name) {
  const d = { name: name || '', legend: -1, champ: -1, main: [], runes: [], bfs: [], side: [], unknown: [] };
  for (const e of entries) {
    const idx = e.idx !== undefined ? e.idx : (e.code ? (CODES[e.code] ?? CODES[e.code.replace(/s$/, '*')] ?? -1) : findCard(e.name));
    if (idx < 0 || idx === undefined) { d.unknown.push(e.name || e.code); continue; }
    const c = CARDS[idx];
    for (let k = 0; k < e.count; k++) {
      if (e.section === 'side') d.side.push(idx);
      else if (c.type === 'L') { if (d.legend < 0) d.legend = idx; }
      else if (c.type === 'R') d.runes.push(idx);
      else if (c.type === 'B') d.bfs.push(idx);
      else if (e.section === 'champ' && d.champ < 0) d.champ = idx;
      else d.main.push(idx);
    }
  }
  if (champCode) { const ci = CODES[champCode] ?? CODES[champCode.replace(/s$/, '*')]; if (ci !== undefined) { const at = d.main.indexOf(ci); if (at >= 0) d.main.splice(at, 1); d.champ = ci; } }
  if (d.champ < 0 && d.legend >= 0) {
    const tag = CARDS[d.legend].tags[0];
    const at = d.main.findIndex(i => CARDS[i].sup === 'Champion' && CARDS[i].tags.includes(tag));
    if (at >= 0) { d.champ = d.main[at]; d.main.splice(at, 1); }
  }
  if (!d.name && d.legend >= 0) d.name = CARDS[d.legend].name.split(',')[0] + ' deck';
  return d;
}
function importDeck(input, name) {
  const s = String(input || '').trim();
  if (!s) throw new Error('Paste a deck code or a card list.');
  if (/^[A-Z2-7]{20,}=*$/i.test(s.replace(/\s/g, '')) && !/\d+\s*x?\s+[a-z]/i.test(s)) {
    const r = decodeDeckCode(s.replace(/\s/g, ''));
    return deckFromEntries([...r.main.map(c => ({ code: c.code, count: c.count })), ...r.side.map(c => ({ code: c.code, count: c.count, section: 'side' }))], r.champ, name);
  }
  // text list
  let section = 'main'; const entries = [];
  for (let line of s.split(/\r?\n/)) {
    line = line.trim(); if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    const hdr = line.match(/^(legend|champion|chosen champion|main ?deck|main|deck|battlefields?|runes?|rune deck|side ?board|sideboard|side)\s*:?\s*(.*)$/i);
    if (hdr && !/^\d/.test(line)) {
      const h = hdr[1].toLowerCase();
      section = /champ/.test(h) ? 'champ' : /side/.test(h) ? 'side' : 'main';
      line = hdr[2].trim(); if (!line) continue;
    }
    let m = line.match(/^(\d+)\s*x?\s+(.+)$/i) || line.match(/^(.+?)\s+x\s*(\d+)$/i);
    let count = 1, nm = line;
    if (m) { if (/^\d+$/.test(m[1])) { count = +m[1]; nm = m[2]; } else { nm = m[1]; count = +m[2]; } }
    nm = nm.replace(/\s*\[[^\]]*\]\s*$/, '').trim();
    const code = nm.match(/^([A-Z]{2,4}-(?:R|SP)?\d+[a-z*]?)$/i);
    entries.push(code ? { code: code[1].toUpperCase().replace(/([0-9])([A-Z*])$/, (x, a, b) => a + b.toLowerCase()), count, section } : { name: nm, count, section });
  }
  return deckFromEntries(entries, null, name);
}
function deckEntries(d) {
  const cnt = (arr) => { const m = new Map(); for (const i of arr) m.set(i, (m.get(i) || 0) + 1); return [...m]; };
  return { legend: d.legend, champ: d.champ, main: cnt(d.main), runes: cnt(d.runes), bfs: cnt(d.bfs), side: cnt(d.side) };
}
function codeFor(idx) { const ok = k => CODES[k] === idx && (k.split('-')[0] in SETS); for (const k in CODES) if (ok(k) && !/[a-z*]$/.test(k)) return k; for (const k in CODES) if (ok(k)) return k; return null; }
function exportDeckCode(d) {
  const E = deckEntries(d), main = [];
  const push = (i, n) => { const c = codeFor(i); if (!c) throw new Error('missing code'); main.push({ code: c, count: n }); };
  try {
    if (d.legend >= 0) push(d.legend, 1);
    for (const [i, n] of E.main) push(i, n + (i === d.champ ? 1 : 0));
    if (d.champ >= 0 && !E.main.some(([i]) => i === d.champ)) push(d.champ, 1);
    for (const [i, n] of E.runes) push(i, n);
    for (const [i, n] of E.bfs) push(i, n);
    const side = E.side.map(([i, n]) => ({ code: codeFor(i), count: n }));
    return encodeDeckCode(main, side, d.champ >= 0 ? codeFor(d.champ) : null);
  } catch (e) { return null; }
}
function exportDeckText(d) {
  const E = deckEntries(d), L = [];
  if (d.legend >= 0) L.push('Legend:', '1 ' + CARDS[d.legend].name);
  if (d.champ >= 0) L.push('Champion:', '1 ' + CARDS[d.champ].name);
  L.push('MainDeck:', ...E.main.map(([i, n]) => n + ' ' + CARDS[i].name));
  if (E.bfs.length) L.push('Battlefields:', ...E.bfs.map(([i, n]) => n + ' ' + CARDS[i].name));
  if (E.runes.length) L.push('Runes:', ...E.runes.map(([i, n]) => n + ' ' + CARDS[i].name));
  if (E.side.length) L.push('Sideboard:', ...E.side.map(([i, n]) => n + ' ' + CARDS[i].name));
  return L.join('\n');
}
function validateDeck(d) {
  const errs = [], warns = [];
  if (d.unknown && d.unknown.length) warns.push('Not found: ' + d.unknown.slice(0, 5).join(', ') + (d.unknown.length > 5 ? '…' : ''));
  if (d.legend < 0) errs.push('No legend.');
  const L = d.legend >= 0 ? CARDS[d.legend] : null;
  if (d.champ < 0) warns.push('No chosen champion; the first matching champion unit will be used if any.');
  const total = d.main.length + (d.champ >= 0 ? 1 : 0);
  if (total < 40) errs.push(`Main deck has ${total} cards (40 needed, counting the champion).`);
  if (d.runes.length !== 12) (d.runes.length ? warns : errs).push(`Rune deck has ${d.runes.length} runes (12 needed).`);
  if (!d.bfs.length) warns.push('No battlefields; a random one will be used.');
  if (L) {
    const off = new Set();
    for (const i of [...d.main, ...(d.champ >= 0 ? [d.champ] : [])]) { const c = CARDS[i]; if (c.dom.some(x => !L.dom.includes(x))) off.add(c.name); }
    if (off.size) warns.push('Outside ' + L.dom.join('/') + ': ' + [...off].slice(0, 4).join(', '));
  }
  const cnt = {}; for (const i of [...d.main, ...(d.champ >= 0 ? [d.champ] : [])]) cnt[CARDS[i].name] = (cnt[CARDS[i].name] || 0) + 1;
  const over = Object.keys(cnt).filter(n => cnt[n] > 3 && !/any number/i.test(CARDS[findCard(n)].text));
  if (over.length) warns.push('More than 3 copies: ' + over.join(', '));
  const banned = [...new Set([...d.main].filter(i => CARDS[i].banned).map(i => CARDS[i].name))];
  if (banned.length) warns.push('Banned: ' + banned.join(', '));
  const auto = d.main.filter(i => CARDS[i].fx.auto).length;
  return { ok: !errs.length, errs, warns, autoPct: d.main.length ? Math.round(100 * auto / d.main.length) : 0 };
}
function buildStarter(legendIdx, seed) {
  const L = CARDS[legendIdx], rng = mkRng(seed || (legendIdx * 7919 + 13));
  const tag = L.tags[0];
  const legal = c => c.dom.length && c.dom.every(x => L.dom.includes(x)) && !c.banned && c.sup !== 'Token' && (c.sup !== 'Signature' || c.tags.includes(tag));
  const champs = CARDS.filter(c => c.type === 'U' && c.sup === 'Champion' && c.tags.includes(tag) && legal(c));
  const champ = champs.sort((a, b) => (b.fx.auto - a.fx.auto) || (a.e - b.e))[0];
  const pool = CARDS.filter(c => ['U', 'S', 'G'].includes(c.type) && legal(c) && c !== champ && !/\[Equip\]/.test(c.text));
  const score = c => (c.fx.auto ? 10 : 0) + (c.type === 'U' ? 3 : c.type === 'S' ? 2 : 0) + (c.type === 'U' ? (c.m - c.e) * 0.8 : 0) + (c.sup === 'Champion' && c.tags.includes(tag) ? 2 : 0) + rng() * 4 - (c.e >= 7 ? 3 : 0);
  const sorted = pool.map(c => [score(c), c]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const main = []; let units = 0;
  const curve = {}; const cap = e => (e <= 2 ? 14 : e <= 4 ? 16 : e <= 6 ? 8 : 3);
  for (const c of sorted) {
    if (main.length >= 39) break;
    const band = c.e <= 2 ? 2 : c.e <= 4 ? 4 : c.e <= 6 ? 6 : 9;
    if ((curve[band] || 0) >= cap(c.e)) continue;
    if (c.type !== 'U' && main.length - units >= 15) continue;
    const n = Math.min(3, 39 - main.length);
    for (let k = 0; k < n; k++) main.push(c.i);
    curve[band] = (curve[band] || 0) + n; if (c.type === 'U') units += n;
  }
  const runeOf = dname => CARDS.find(c => c.type === 'R' && c.dom[0] === dname).i;
  const runes = [...Array(6).fill(runeOf(L.dom[0])), ...Array(6).fill(runeOf(L.dom[1] || L.dom[0]))];
  const bfs = CARDS.filter(c => c.type === 'B' && c.sup !== 'Token' && c.fx.auto);
  const pickB = []; while (pickB.length < 3) { const b = bfs[Math.floor(rng() * bfs.length)].i; if (!pickB.includes(b)) pickB.push(b); }
  return { name: L.name.split(',')[0] + ' starter', legend: legendIdx, champ: champ ? champ.i : -1, main, runes, bfs: pickB, side: [] };
}

/* ------------------------------------------------------------ rng */
function mkRng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function rnd(G) { G.rs = (G.rs + 0x6D2B79F5) >>> 0; let t = G.rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function shuffle(G, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(G) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/*__RULES__*/

const API = { DOMAINS, WIN, loadDB, card, cards: () => CARDS.slice(0, HIDDEN < 0 ? CARDS.length : HIDDEN), hiddenIdx: () => HIDDEN, imgUrl, codes: () => CODES, dbVersion: () => DBV, findCard, normName,
  parseCard, parseOps, decodeDeckCode, encodeDeckCode, importDeck, exportDeckCode, exportDeckText, validateDeck, buildStarter, deckEntries };
/*__EXPORTS__*/
Object.assign(API, { opponents, allies, isEnemy, nextSeat, teamScore });
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RB = API;
})(typeof window !== 'undefined' ? window : globalThis);
