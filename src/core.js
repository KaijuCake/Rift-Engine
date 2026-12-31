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
    if (CFX[c.name] && CFX[c.name].when.test(c.text || '')) CFX[c.name].f(c.fx, c);
    if (c.type === 'G' && EQT[c.name] && !(c.text || '').includes(EQT[c.name])) addEqText(c);
    const k = normName(c.name);
    if (!(k in BYNAME) || c.sup !== 'Token') BYNAME[k] = i;
    return c;
  });
  addTokens();
  HIDDEN = CARDS.length;
  CARDS.push({ i: HIDDEN, name: 'Hidden card', type: 'X', sup: '', dom: [], e: 0, p: 0, m: 0, tags: [], text: '', kwl: [], banned: false, img: '',
    kw: { assault: 0, shield: 0, deflect: 0 }, fx: parseCard({ type: 'X', text: '' }) });
  return CARDS.length - 1;
}
/* Equipment effect text ("I" and "me" are the unit it's attached to). The card data's English text leaves the printed
   effect box out for these Equipment; the text below is the printed card's (riftboundfaq.com card pages). Keywords go to
   c.eqKw, which the equipped unit has; triggers go to fx.eq, which fire for the equipped unit. */
const EQT = {
  'Serrated Dirk': '[Assault 2]', "Doran's Shield": '[Tank]', 'Hexdrinker': '[Deflect]', 'Boots of Swiftness': '[Ganking]',
  'Cloth Armor': '[Shield 2]', "Hunter's Machete": '[Hunt]',
  'Recurve Bow': 'When I attack or defend, deal 2 to an enemy unit here.',
  'Forgefire Cape': 'When I attack or defend, deal 2 to all enemy units here.',
  'World Atlas': 'When I hold, play two Gold gear tokens exhausted.',
  "Warmog's Armor": 'When I conquer, buff me.',
  'Trinity Force': 'When I hold, score 1 point.',
  'Boneshiver': 'When I conquer, channel 1 rune exhausted.',
  "Doran's Ring": 'When I conquer, discard 1, then draw 1.',
  'Cull': 'When I conquer, play a Gold gear token exhausted.',
  'Last Rites': 'When I conquer or hold, you may play a unit from your trash. (You still pay its costs.)',
  'Eye of the Herald': 'When I move, play a 1 {M} Recruit unit token here.',
  'Sacred Shears': '[Deathknell] — Draw 1.',
  'Hextech Gauntlets': 'When I conquer, if you assigned 3 or more excess damage, draw 1.',
  'Pendulum Blade': 'When I move to a battlefield, give me +2 {M} this turn.',
  'Blighted Battleaxe': "At the end of your turn, if I didn't conquer this turn, unattach this and deal 4 to me.",
  'Skyfall of Areion': 'My hold effects are also conquer effects, and vice versa.',
  'Brutalizer': 'If this was attached to me this turn, I have an additional +2 {M}.',
  'Soul Sword': '[Level 3] I have an additional +1 {M}.',
  'Hand Hammer': "I have +2 {M} while I'm at a battlefield with exactly one other unit you control.",
  'Experimental Hexplate': 'I am a Mech.',
  'Jagged Cutlass': "I can't be moved by enemy spells and abilities.",
  "Rabadon's Deathcrown": 'Your spells and abilities deal 3 Bonus Damage.',
  "Shurelya's Requiem": 'Your units here have [Ganking].',
  'Guardian Angel': 'If I would die, kill Guardian Angel instead. Heal me, exhaust me, and recall me.',
};
const EQ_KW = ['tank', 'ganking', 'assault', 'shield', 'deflect', 'backline', 'hunt'];
function addEqText(c) {
  const t = EQT[c.name]; c.eqText = t;
  const k = parseKeywords(t);
  c.eqKw = {}; for (const x of EQ_KW) if (k[x]) c.eqKw[x] = k[x]; // the equipped unit has these; the gear itself doesn't
  const f = parseCard({ type: 'U', name: c.name, text: t }), eq = {};
  for (const h of ['attack', 'defend', 'conquer', 'hold', 'move', 'death']) if (f[h] && f[h].length) eq[h] = f[h];
  // engine-handled by name in rules.js: Skyfall, Brutalizer, Soul Sword, Hand Hammer, Hexplate, Jagged Cutlass, Blighted
  // Battleaxe, Guardian Angel; the rest are set here
  if (c.name === 'Pendulum Blade') { eq.moveBf = eq.move; delete eq.move; } // "When I move to a battlefield"
  if (c.name === 'Last Rites') eq.conquer = eq.hold = [{ op: 'freePlay', from: 'trash', kind: 'U', free: 'full', may: true }];
  if (c.name === 'Hextech Gauntlets') eq.conquer = [{ op: 'draw', n: 1, cond: 'excess3' }];
  if (c.name === "Rabadon's Deathcrown") c.fx.statics.push({ k: 'saBonus', n: 3, eqOnly: true });
  if (c.name === "Shurelya's Requiem") c.fx.statics.push({ k: 'hereKw', kw: 'ganking', n: 1, eqHere: true });
  c.fx.eq = eq;
  c.fx.manual = c.fx.manual.filter(m => !t.includes(m));
  c.text = (c.text ? c.text + ' ' : '') + t;
}
/* Token cards that cards.json doesn't list (it has Recruit, Sprite, Gold, Bird, Reflection, Baron Pit and Brush). */
const EXTRA_TOKENS = [
  ['Bomb', 'G', 0, ['Bomb'], '[Deploy] When this dies, deal 2 to an enemy unit here and kill your other Bombs here.', ['Deploy'], 'https://riftbound.org/storage/cards/rad/rad-t02.webp'],
  ['Mech', 'U', 3, ['Mech'], '', [], 'https://riftbound.org/storage/cards/sfd/sfd-t01.webp'],
  ['Sand Soldier', 'U', 2, ['Sand Soldier'], '', [], 'https://riftbound.org/storage/cards/sfd/sfd-t02.webp'],
  ['Shadow Clone', 'U', 0, [], 'When I attack, you may banish a unit from your trash. If you do, give me [Assault 4] this turn.', [], 'https://riftbound.org/storage/cards/ven/ven-t05.webp'],
  ['Tentacle', 'U', 1, ['Tentacle'], '', [], 'https://riftbound.org/storage/cards/ven/ven-t06.webp'],
];
function addTokens() {
  for (const [name, type, m, tags, text, kwl, img] of EXTRA_TOKENS) {
    if (CARDS.some(c => c.sup === 'Token' && normName(c.name) === normName(name))) continue;
    const c = { i: CARDS.length, name, type, sup: 'Token', dom: [], e: 0, p: 0, m, tags, text, kwl, banned: false, img };
    c.kw = parseKeywords(text); c.fx = parseCard({ type, text: '' });
    // a Bomb's death: 2 damage to an enemy unit where it was, then your other Bombs there die too (each of those goes off in turn)
    if (name === 'Bomb') c.fx.death = [{ op: 'dmg', n: 2, gearAb: true, t: { side: 'enemy', where: 'here', kinds: ['U'], all: false, n: 1, upTo: false } }, { op: 'killBombs' }];
    if (name === 'Shadow Clone') c.fx.attack = [{ op: 'cloneAttack' }];
    CARDS.push(c);
    const k = normName(name); if (!(k in BYNAME)) BYNAME[k] = c.i;
  }
}
/* Battlefield effects written out by hand: each entry replaces the by-hand note for that text with something the engine runs.
   Keys: bfConquer / bfHold / bfDefend (the defending seat, as combat starts) / bfBegin (the active player, if they have units
   here) / eachBegin (every Beginning Phase) / firstBegin (each player's first Beginning Phase) / bfCombat (as combat starts
   here) / bfAbil (a "use this battlefield" ability) / statics. */
const ONE = { e: 1, p: {}, any: 0 };
/* cards whose wording the parser can't follow, written out by hand. Each applies only while the card text still says
   what it was written for (when), so an errata'd card falls back to the parser. */
const TG = (side, kinds, more) => Object.assign({ side, where: 'any', kinds, all: false, n: 1, upTo: false }, more || {});
const GOLD = n => ({ op: 'gearToken', n: n || 1, name: 'Gold', ready: false });
const unman = (fx, re) => { fx.manual = fx.manual.filter(x => !re.test(x)); };
const CFX = {
  'Raucous Anthem': { when: /ready your units and give them/i, f: fx => {
    const units = TG('own', ['U'], { all: true });
    fx.play = [{ op: 'ready', t: units }, { op: 'might', n: 3, t: units }];
  } },
  'Stoic Ferryman': { when: /move another unit you control here to your base/i, f: fx => {
    fx.play = [{ op: 'moveU', dest: 'base', cond: 'selfAtBf',
      t: TG('own', ['U'], { where: 'hereBf', upTo: true, notSelf: true }),
      label: 'Choose another unit you control here to move to your base' }];
  } },
  'Ruined Monastery': { when: /you may discard 1 and channel 1 rune exhausted/i, f: fx => {
    fx.bfConquer = [{ op: 'mayDo', label: 'Discard 1 to channel 1 rune exhausted?', yes: 'Discard 1 and channel', cond: 'handAny', ops: [{ op: 'discard', n: 1 }, { op: 'channel', n: 1, exh: true }] }];
    fx.manual = [];
  } },
  'Bellows Breath': { when: /three units at the same location/i, f: fx => {
    fx.play = [{ op: 'dmg', n: 1, t: TG('any', ['U'], { n: 3, upTo: true, sameLocation: true }), label: 'Choose up to 3 units at one location' }];
  } },
  'Star-Crossed': { when: /a friendly unit and an enemy unit/i, f: fx => {
    fx.play = ['friend', 'enemy'].map(side => ({ op: 'bounce', t: TG(side, ['U']), label: side === 'friend' ? 'Return a friendly unit' : 'Return an enemy unit' }));
  } },
  'Akali, Deadly Weapon': { when: /battlefield I moved to or from/i, f: fx => {
    fx.move = [{ op: 'dmg', n: 1, empN: 2, t: TG('any', ['U'], { where: 'bf', movedThrough: true, upTo: true }), label: 'Choose a unit at the battlefield Akali left or entered' }];
  } },
  'Satchel Charge': { when: /play a Bomb gear token to a battlefield/i, f: fx => {
    fx.play = [{ op: 'moveU', t: TG('friend', ['U']), dest: 'any' },
      { op: 'bfPick', f: 'any', label: 'a battlefield for the Bomb', ops: [{ op: 'gearToken', name: 'Bomb', n: 1, ready: true, where: 'here' }] }];
  } },
  'Pickpocket': { when: /kill a gear with Energy cost no more than \{1\}/i, f: fx => { fx.play = [{ op: 'kill', t: TG('any', ['G'], { upTo: true, maxE: 1 }), meGold: 1 }]; fx.manual = []; } },
  'Blood Money': { when: /If it was an enemy unit/i, f: fx => { fx.play[0].goldEnemy = 1; fx.play[0].goldFriend = 2; fx.manual = []; } },
  "An Offer You Can't Refuse": { when: /Its controller plays a Gold/i, f: fx => { fx.play[0].ctlGold = true; fx.manual = []; } },
  'Deadly Flourish': { when: /When it dies this turn/i, f: fx => { fx.play[0].flourish = true; fx.manual = []; } },
  'Card Sharp': { when: /each opponent may play a Gold/i, f: fx => { fx.play = [{ op: 'cardSharp' }]; fx.manual = []; } },
  'Walking Roost': { when: /They play a 1 \{M\} Bird/i, f: fx => { fx.play = [{ op: 'token', name: 'Bird', n: 1, m: 1, kw: 'deflect', where: 'base', forOpp: 'pick' }]; fx.manual = []; } },
  'Guards!': { when: /pay \{Order\} to ready it/i, f: fx => { fx.play.push({ op: 'mayPay', cost: { e: 0, p: { Order: 1 }, any: 0 }, ops: [{ op: 'readyToks', n: 1 }] }); fx.manual = []; } },
  'Arise!': { when: /for each Equipment you control/i, f: fx => { fx.play = [{ op: 'token', name: 'Sand Soldier', n: 'eq', m: 2, ready: false, where: 'base' }, { op: 'readyToks', n: 2 }]; fx.manual = []; } },
  'Bushwhack': { when: /Friendly units enter ready this turn/i, f: fx => { fx.play.unshift({ op: 'allReady' }); fx.manual = []; } },
  // Dec 31 (Ken: "emperor's divide should be able to pick multiple units"): "any number of" read as one unit on these
  'Tricksy Tentacles': { when: /Move any number of enemy units with the same controller and a total Might of 8 or less to a single location/i, f: fx => { fx.play = [{ op: 'moveU', t: TG('enemy', ['U'], { n: 99, upTo: true, sameCtl: true, maxTotM: 8 }), dest: 'any', together: true, harm: true, label: 'Choose enemy units with one controller, 8 might or less in all, to move to one place' }]; fx.manual = []; } },
  'Bard, Mercurial': { when: /move any number of your units to an open battlefield/i, f: fx => { if (fx.addl) fx.addl.paid = [{ op: 'moveU', t: TG('own', ['U'], { n: 99, upTo: true }), dest: 'open', together: true, label: 'Choose any number of your units to move to an open battlefield' }]; fx.manual = []; } },
  "Emperor's Divide": { when: /Move any number of friendly units at a battlefield to their base/i, f: fx => { fx.play = [{ op: 'recall', t: TG('friend', ['U'], { where: 'bf', n: 99, upTo: true, sameLocation: true }), label: 'Choose any number of your units at one battlefield to send to base' }]; fx.manual = []; } },
  'Fox-Fire': { when: /Kill any number of units at a battlefield with total Might 4 or less/i, f: fx => { fx.play = [{ op: 'kill', harm: true, t: TG('any', ['U'], { where: 'bf', n: 99, upTo: true, sameLocation: true, maxTotM: 4 }), label: 'Choose units at one battlefield to kill, total might 4 or less' }]; fx.manual = []; } },
  'Decree of Discord': { when: /Return any number of enemy Order \(\{Order\}\) units with total Might 5 or less to their owners' hands/i, f: fx => { fx.play = [{ op: 'bounce', harm: true, t: TG('enemy', ['U'], { dom: 'Order', n: 99, upTo: true, maxTotM: 5 }), label: 'Choose enemy Order units to return to hand, total might 5 or less' }]; fx.manual = []; } },
  'Corrupted Dragon': { when: /you may move any number of enemy units here each with 5 \{M\} or less to their base/i, f: fx => { fx.attack = [{ op: 'recall', harm: true, t: TG('enemy', ['U'], { where: 'here', n: 99, upTo: true, maxM: 5 }), label: 'Choose enemy units here with 5 might or less to send to their base' }]; } },
  'Hexplosive Minefield': { when: /Kill any number of friendly Bomb/i, f: fx => { fx.play = [{ op: 'kill', t: TG('friend', ['G'], { tok: true, name: 'Bomb', n: 9, upTo: true }), mfCount: true }]; fx.manual = []; } },
  'Rally for War': { when: /occupied enemy battlefield/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'occEnemy', label: 'an occupied enemy battlefield', ops: [{ op: 'token', name: 'Recruit', n: 3, m: 1, ready: false, where: 'here' }] }]; fx.manual = []; } },
  "The Waters' Wage": { when: /played this from face down/i, f: fx => { fx.play = [Object.assign(GOLD(1), { cond: 'notFdOwnTurn' }), { op: 'gearToken', n: 3, name: 'Gold', ready: true, cond: 'fdOwnTurn' }]; fx.manual = []; } },
  'Mirror Image': { when: /becomes a copy of that unit/i, f: fx => { fx.play = [{ op: 'reflect', t: TG('any', ['U']) }]; fx.manual = []; } },
  'Keeper of Masks': { when: /They become copies of me/i, f: fx => { fx.play = [{ op: 'reflectSelf', n: 2 }]; unman(fx, /Reflection|copies/); } },
  'Bubble Bot': { when: /ready another friendly Mech/i, f: fx => { fx.play = [{ op: 'ready', t: TG('friend', ['U'], { tag: 'Mech', notSelf: true }) }]; fx.manual = []; } },
  'Breakneck Mech': { when: /Your Mechs have \[Deflect\] and \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'tagKw', tag: 'Mech', kw: 'deflect' }, { k: 'tagKw', tag: 'Mech', kw: 'ganking' }, { k: 'readyIfTag', tag: 'Mech' }); fx.manual = []; } },
  'Encore': { when: /^Choose two/i, f: fx => { fx.play = [{ op: 'modal', pick: 2, modes: [
    { label: 'Deal 2 to a unit', ops: [{ op: 'dmg', n: 2, t: TG('any', ['U']) }] },
    { label: 'Play two 1-might Recruits', ops: [{ op: 'token', name: 'Recruit', n: 2, m: 1, ready: false, where: 'base' }] },
    { label: 'Give up to two units +1 might this turn', ops: [{ op: 'might', n: 1, t: TG('any', ['U'], { n: 2, upTo: true }) }] },
    { label: 'Look at the top 2, draw 1, recycle the other', ops: [{ op: 'lookDraw', n: 2 }] }] }]; fx.manual = []; } },
  'Forge of the Future': { when: /Recycle up to 4 cards from trashes/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'trashRec', n: 4 }]; a.manual = []; } unman(fx, /trashes/); } },
  'Reckless Innovator': { when: /When I become exhausted, choose one/i, f: fx => { fx.exhausted = [{ op: 'modal', pick: 1, modes: [{ label: 'Play a Gold token', ops: [GOLD(1)] }, { label: 'Pay {Chaos} to draw 1', ops: [{ op: 'mayPay', cost: { e: 0, p: { Chaos: 1 }, any: 0 }, ops: [{ op: 'draw', n: 1 }] }] }] }]; unman(fx, /choose one/); } },
  'Ziggs, Explosive': { when: /When I defend, you may kill a friendly gear/i, f: fx => { fx.defend = [{ op: 'mayDo', label: 'Kill a friendly gear to give Ziggs +2 might this turn?', yes: 'Kill a gear', cond: 'friendGear', ops: [{ op: 'kill', t: TG('friend', ['G']) }, { op: 'might', n: 2, t: { self: true } }] }]; unman(fx, /defend/); } },
  // Dec 12: "When you hold here, return this to its owner's hand" on a Deploy gear is the gear's own hold trigger (gearHold), not a battlefield's
  'The Good Stuff': { when: /When you hold here, return this to its owner's hand/i, f: fx => { delete fx.bfHold; fx.gearHold = [{ op: 'bounce', t: { self: true } }]; } },
  'Dockside Lock-Up': { when: /banish a unit here/i, f: fx => { fx.play = [{ op: 'banishU', lock: true, t: TG('any', ['U'], { where: 'here' }) }]; fx.gearHold = [{ op: 'lockPlay' }]; fx.manual = []; } },
  'Lillia, Bashful Bloom': { when: /costs \{1\} less for each friendly unit with \[Temporary\]/i, f: fx => { if (fx.abilities[0]) fx.abilities[0].reduce = { perTemp: 1 }; unman(fx, /Temporary/); } },
  'Ivern, Green Father': { when: /replace that battlefield with a Brush/i, f: fx => { const m = { op: 'mayExhaust', what: 'replace that battlefield with Brush', ops: [{ op: 'brush' }] }; fx.youConquer = [m]; fx.youHold = [JSON.parse(JSON.stringify(m))]; fx.manual = []; } },
  'Yeti Brawler': { when: /3 or more excess damage, play two Gold/i, f: fx => { fx.conquer = [Object.assign(GOLD(2), { cond: 'excess3' })]; fx.manual = []; } },
  'Trapping Grounds': { when: /3 or more excess damage, play a 1 \{M\} Bird/i, f: fx => { fx.bfConquer = [{ op: 'token', name: 'Bird', n: 1, m: 1, kw: 'deflect', where: 'base', cond: 'excess3' }]; fx.manual = []; } },
  'Flurry of Feathers': { when: /Choose one —\s*Counter a spell/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [{ label: 'Counter a spell', need: 'spell', ops: [{ op: 'counter' }] }, { label: 'Play four 1-might Birds with Deflect', ops: [{ op: 'token', name: 'Bird', n: 4, m: 1, kw: 'deflect', ready: false, where: 'base' }] }] }]; fx.manual = []; } },
  'LeBlanc, Deceiver': { when: /play a ready Reflection unit token there/i, f: fx => { const m = { op: 'mayDo', label: 'Discard 1 and exhaust LeBlanc to play a Reflection copying a unit here?', yes: 'Do it', cond: 'leblanc', ops: [{ op: 'discard', n: 1 }, { op: 'exhSelf' }, { op: 'reflect', atHere: true, t: TG('any', ['U'], { where: 'here' }) }] }; fx.youConquer = [m]; fx.youHold = [JSON.parse(JSON.stringify(m))]; fx.manual = []; } },
  'Star Spring': { when: /first time a player plays a non-token unit here each turn/i, f: fx => { fx.statics.push({ k: 'starSpring' }); fx.manual = []; } },
  'Swain, Visionary': { when: /a non-token unit, a non-token gear, and a spell this turn/i, f: fx => { fx.conquer = [{ op: 'score', n: 1, cond: 'swain3' }]; unman(fx, /non-token/); } },
  'Jayce, Brilliant Inventor': { when: /first time you play a non-token gear each turn/i, f: fx => { fx.play = [{ op: 'ready', t: TG('friend', ['U', 'G'], { upTo: true, notSelf: true, exhausted: true }) }]; fx.statics.push({ k: 'jayce' }); fx.manual = []; } },
  'Zed, Without a Sound': { when: /Move me and a Shadow Clone you control/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'swapClone', t: TG('friend', ['U'], { tok: true, name: 'Shadow Clone' }) }]; a.manual = []; } unman(fx, /Shadow Clone you control/); } },
  'Brush': { when: /replace this with the battlefield it replaced/i, f: fx => { const m = [{ op: 'mayDo', label: 'Swap Brush back to the battlefield it replaced?', yes: 'Swap back', cond: 'brushOrig', ops: [{ op: 'unbrush' }] }]; fx.bfConquer = m; fx.bfHold = JSON.parse(JSON.stringify(m)); fx.manual = []; } },
  'Command: Attack': { when: /^Choose one —\s*Move a friendly gear with \[Deploy\] to a battlefield/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [
    { label: 'Move a Deploy gear to a battlefield', ops: [{ op: 'pick', t: TG('friend', ['G'], { hasKw: 'deploy' }), key: 'A', harm: false, label: 'Choose a friendly gear with Deploy' }, { op: 'bfPick', label: 'a battlefield for it', ops: [{ op: 'gearTo', a: 'A' }] }] },
    { label: 'Look at the top 5 for a gear', ops: [{ op: 'dig', n: 5, f: { G: true } }] }] }]; fx.manual = []; } },
  'Void Gate': { when: /deal 1 Bonus Damage to units here/i, f: fx => { fx.statics.push({ k: 'voidGate', n: 1 }); fx.manual = []; } },
  'The Dreaming Tree': { when: /chooses a friendly unit here with a spell for the first time/i, f: fx => { fx.statics.push({ k: 'dreamTree' }); fx.manual = []; } },
  // round 3: legends and champions from the auto-built starter decks
  'Rengar, Pridestalker': { when: /When you play a unit, give a unit \+1 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'playUnitOps', ops: [{ op: 'might', n: 1, t: TG('friend', ['U']) }] }); fx.manual = []; } },
  'Garen, Might of Demacia': { when: /4\+ units at that battlefield, draw 2/i, f: fx => { fx.youConquer = [{ op: 'draw', n: 2, cond: 'units4Here' }]; fx.manual = []; } },
  'Lux, Lady of Luminosity': { when: /When you play a spell that costs \{5\} or more, draw 1/i, f: fx => { fx.statics.push({ k: 'spellMin', min: 5, ops: [{ op: 'draw', n: 1 }] }); fx.manual = []; } },
  'Jinx, Loose Cannon': { when: /draw 1 if you have one or fewer cards in your hand/i, f: fx => { fx.begin = [{ op: 'draw', n: 1, cond: 'hand1' }]; fx.manual = []; } },
  'Ahri, Nine-Tailed Fox': { when: /When an enemy unit attacks a battlefield you control, give it -1/i, f: fx => { fx.statics.push({ k: 'ahri', n: 1 }); fx.manual = []; } },
  'Volibear, Relentless Storm': { when: /When you play a \[Mighty\] unit, you may exhaust me to channel 1 rune exhausted/i, f: fx => { fx.statics.push({ k: 'playUnitExh', minM: 5, what: 'channel 1 rune exhausted', ops: [{ op: 'channel', n: 1, exh: true }] }); fx.manual = []; } },
  'Nasus, Curator of the Sands': { when: /Energy cost \{7\} or more, you may exhaust me to ready up to 2 runes/i, f: fx => { fx.statics.push({ k: 'playUnitExh', minE: 7, gear: true, abil: true, what: 'ready up to 2 runes', ops: [{ op: 'readyRunes', n: 2 }] }); fx.manual = []; } },
  'Vi, Piltover Enforcer': { when: /3 or more excess damage, you may exhaust me to ready a unit/i, f: fx => { fx.youConquer = [{ op: 'mayExhaust', what: 'ready a unit', cond: 'excess3', ops: [{ op: 'ready', t: TG('friend', ['U'], { exhausted: true }) }] }]; fx.manual = []; } },
  'Master Yi, Wuju Master': { when: /\[Level 6\] \[>\] Your units have \+1 \{M\}/i, f: fx => { fx.statics.push({ k: 'lvAllM', lv: 6, n: 1 }, { k: 'lvReady', lv: 11 }); fx.manual = []; } },
  'Lucian, Purifier': { when: /Your Equipment each give \[Assault\]/i, f: fx => { fx.statics.push({ k: 'eqAssault' }); fx.manual = []; } },
  'Draven, Showboat': { when: /My Might is increased by your points/i, f: fx => { fx.statics.push({ k: 'ptsM' }); fx.manual = []; } },
  'Sett, Kingpin': { when: /\+1 \{M\} for each buffed friendly unit at my battlefield/i, f: fx => { fx.statics.push({ k: 'buffedHereM', n: 1 }); fx.manual = []; } },
  'Annie, Stubborn': { when: /return a spell from your trash to your hand/i, f: fx => { fx.play = [{ op: 'trashToHand', kind: 'S' }]; fx.manual = []; } },
  'Lucian, Gunslinger': { when: /deal damage equal to my \[Assault\] to an enemy unit here/i, f: fx => { fx.attack = [{ op: 'dmg', n: 0, nKw: 'assault', t: TG('enemy', ['U'], { where: 'here' }) }]; fx.manual = []; } },
  'Riven, Shattered': { when: /Deal 2 to it for each Equipment attached to me/i, f: fx => { fx.attack = [{ op: 'dmg', n: 0, perEq: 2, t: TG('enemy', ['U'], { where: 'here' }) }]; fx.manual = []; } },
  'Volibear, Furious': { when: /deal 5 damage split among any number of enemy units here/i, f: fx => { fx.attack = [{ op: 'split', n: 5, t: TG('enemy', ['U'], { where: 'here', n: 8, upTo: true }), label: 'Choose enemy units here in the order to hit them: each takes what kills it, the last takes the rest' }]; fx.manual = []; } },
  'Fiora, Peerless': { when: /When I attack or defend one on one, double my Might this combat/i, f: fx => { fx.statics.push({ k: 'duelDouble' }); fx.manual = []; } },
  'Jax, Unrelenting': { when: /When you attach an Equipment to me, you may pay \{1\} to draw 1/i, f: fx => { fx.statics.push({ k: 'attachDraw', cost: ONE, ops: [{ op: 'draw', n: 1 }] }); fx.manual = []; } },
  'Sivir, Mercenary': { when: /If you've spent at least \{A\}\{A\} this turn, I have \+2 \{M\} and \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'spentPBoost', n: 2, m: 2, kw: 'ganking' }); fx.manual = []; } },
  'Jayce, Man of Progress': { when: /you may play a gear with Energy cost no more than \{7\} from hand this turn, ignoring its Energy cost/i, f: fx => { fx.play = [{ op: 'mayDo', label: 'Kill a friendly gear to play a gear costing 7 or less from your hand without paying its Energy cost?', yes: 'Kill a gear', cond: 'friendGear', ops: [{ op: 'kill', t: TG('friend', ['G']) }, { op: 'freePlay', from: 'hand', kind: 'G', maxE: 7, free: 'energy', may: true }] }]; fx.manual = []; } },
  "Evelynn, Agony's Embrace": { when: /Once each turn, when you play a card from face down, draw 1/i, f: fx => { fx.statics.push({ k: 'fdPlay', once: true, ops: [{ op: 'draw', n: 1 }, { op: 'discard', n: 1, cond: 'notMyTurn' }] }); fx.manual = []; } },
  "K'Sante, Pride of Nazumah": { when: /I have \[Assault\] equal to my \[Shield\]/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'shieldAssault', t: TG('friend', ['U']) }]; a.manual = []; } fx.manual = []; } },
  // round 4: the rest of the starter legends and champions
  'Akali, Rogue Assassin': { when: /move a friendly unit in a showdown to base and if I'm \[Empowered\], ready it/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'akali', cond: 'myTurn', t: TG('friend', ['U'], { where: 'sd' }) }]; a.manual = []; } fx.manual = []; } },
  'Jarvan IV, Exemplar of Demacia': { when: /When you play a gear with \[Deploy\], you may exhaust me and pay \{A\} to move a friendly unit to that battlefield/i, f: fx => { fx.statics.push({ k: 'deployMove' }); fx.manual = []; } },
  'Sett, The Boss': { when: /If a buffed unit you control would die, you may pay \{Body\}/i, f: fx => { fx.statics.push({ k: 'settSave' }); unman(fx, /buffed unit/); } },
  'Teemo, Swift Scout': { when: /Put a Teemo unit you own into your hand/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'teemoHand' }]; a.manual = []; } fx.statics.push({ k: 'hideE' }); fx.manual = fx.manual.filter(x => !/Teemo unit|to hide a card/.test(x)); } },
  'Ekko, Boy Who Shattered Time': { when: /Reduce the cost of the next unit you play this turn by \{2\}\{A\}/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'ekko' }]; a.manual = []; } fx.manual = []; } },
  'Lee Sin, Ascetic': { when: /I can have any number of buffs/i, f: fx => { fx.statics.push({ k: 'anyBuffs' }); fx.manual = []; } },
  'Fiora, Grand Duelist': { when: /When one of your units becomes \[Mighty\], you may exhaust me to channel 1 rune exhausted/i, f: fx => { fx.statics.push({ k: 'becomeMighty', what: 'channel 1 rune exhausted', ops: [{ op: 'channel', n: 1, exh: true }] }); fx.manual = []; } },
  'Irelia, Blade Dancer': { when: /When you choose a friendly unit, you may exhaust me and pay \{A\} to ready it/i, f: fx => { fx.statics.push({ k: 'chooseReady' }); unman(fx, /choose a friendly unit/); } },
  // round 5: the last starter legends and champions
  'Jhin, Virtuoso': { when: /if you spent \{4\} or more, you may banish it/i, f: fx => { fx.statics.push({ k: 'jhin' }); fx.manual = []; } },
  'Seraphine, Starry-Eyed Songstress': { when: /exhaust me and three friendly units to reduce the cost of that spell by \{2\}/i, f: fx => { fx.statics.push({ k: 'sera', units: 3, n: 2 }); fx.manual = []; } },
  'Mordekaiser, Iron Revenant': { when: /Banish a unit or gear from your trash, \{T\}: \[Add\] \{A\}/i, f: fx => { fx.abilities.push({ cost: Object.assign(parseCost('{T}'), { banTrash: { n: 1, kinds: ['U', 'G'] } }), ops: [{ op: 'add', cost: { e: 0, p: {}, any: 1 }, lim: 'unitgear' }], manual: [], text: 'Banish a unit or gear from your trash, {T}: [Add] {A}. Spend this Power only to play units or gear.', speed: 'reaction' }); fx.manual = []; } },
  "Rek'sai, Void Burrower": { when: /When you conquer, you may exhaust me to reveal the top 2 cards/i, f: fx => { fx.youConquer = [{ op: 'mayExhaust', what: 'reveal the top 2 cards and play one', ops: [{ op: 'reksai' }] }]; fx.manual = []; } },
  "Rek'Sai, Swarm Queen": { when: /When I attack, you may reveal the top 2 cards of your Main Deck/i, f: fx => { fx.attack = [{ op: 'mayDo', label: 'Reveal the top 2 cards of your Main Deck to play one?', yes: 'Reveal', ops: [{ op: 'reksai', atk: true }] }]; fx.manual = []; } },
  "Mordekaiser, Twice Slain": { when: /if I would die, you may kill a friendly unit to heal me, exhaust me, and recall me instead/i, f: fx => { fx.statics.push({ k: 'mordeSave' }); unman(fx, /would die/); } },
  "Rek'Sai, Breacher": { when: /Friendly units played from anywhere other than a player's hand have \[Accelerate\]/i, f: fx => { fx.statics.push({ k: 'breacher' }); unman(fx, /other than a player's hand/); } },
  'Irelia, Graceful': { when: /Your spells that choose me cost \{1\} or \{A\} less/i, f: fx => { fx.statics.push({ k: 'ireliaCut' }); unman(fx, /spells that choose me/); } },
  'Ezreal, Prodigy': { when: /Optional additional costs you pay cost \{1\} or \{A\} less/i, f: fx => { fx.statics.push({ k: 'ezAddl' }); unman(fx, /Optional additional costs/); } },
  // round 6: popular units and spells with simple by-hand text
  'Raging Soul': { when: /If you've discarded a card this turn, I have \[Assault\] and \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'selfKw', kws: ['assault', 'ganking'], when: 'discarded' }); unman(fx, /discarded a card/); } },
  'Wizened Elder': { when: /While I'm buffed, I have an additional \+1 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'buffed' }); unman(fx, /buffed/); } },
  'Bilgewater Bully': { when: /While I'm buffed, I have \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'selfKw', kws: ['ganking'], when: 'buffed' }); unman(fx, /buffed/); } },
  'Master Yi, Meditative': { when: /While you have 8\+ runes, I have \+4 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 4, when: 'runes8' }); unman(fx, /8\+ runes/); } },
  'Fiora, Victorious': { when: /While I'm \[Mighty\], I have \[Deflect\], \[Ganking\], and \[Shield\]/i, f: fx => { fx.statics.push({ k: 'selfKw', kws: ['deflect', 'ganking', 'shield'], when: 'mighty' }); unman(fx, /Mighty/); } },
  'Mosstomper': { when: /\[Level 3\] \[>\] I have \+1 \{M\} and \[Deflect\]/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'lv3' }, { k: 'selfKw', kws: ['deflect'], when: 'lv3' }); unman(fx, /Level 3/); } },
  'Gustwalker': { when: /\[Level 3\] \[>\] I have \+1 \{M\} and \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'lv3' }, { k: 'selfKw', kws: ['ganking'], when: 'lv3' }); unman(fx, /Level 3/); } },
  'Steadfast Outrider': { when: /While there are 2 or more other friendly units and\/or gear at my battlefield, I have \+2 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 2, when: 'others2Here' }); unman(fx, /2 or more other/); } },
  'Overloaded Traveler': { when: /While there's a friendly gear with \[Deploy\] at my battlefield, I have \+1 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'deployHere' }); unman(fx, /Deploy/); } },
  'Lee Sin, Centered': { when: /Other buffed friendly units at my battlefield have \+2 \{M\}/i, f: fx => { fx.statics.push({ k: 'buffedHereOtherM', n: 2 }); unman(fx, /Other buffed/); } },
  'Dr. Mundo, Expert': { when: /My Might is increased by the number of cards in your trash/i, f: fx => { fx.statics.push({ k: 'trashM' }); fx.begin = (fx.begin || []).concat([{ op: 'trashRecAuto', n: 3 }]); unman(fx, /cards in your trash|recycle 3 from your trash/); } },
  'Hunting Blind': { when: /Friendly units here have \[Shield 2\]/i, f: fx => { fx.statics.push({ k: 'hereKw', kw: 'shield', n: 2 }); unman(fx, /Friendly units here/); } },
  'Portable Portal': { when: /Friendly units here have \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'hereKw', kw: 'ganking', n: 1 }); unman(fx, /Friendly units here/); } },
  "Spirit's Refuge": { when: /Friendly buffed units have \[Deflect\]/i, f: fx => { fx.statics.push({ k: 'buffedKw', kw: 'deflect', n: 1 }); unman(fx, /buffed units/); } },
  'Dune Drake': { when: /give me \+2 \{M\} this turn if there is a ready enemy unit here/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'might', n: 2, t: { self: true }, cond: 'readyEnemyHere' }]); unman(fx, /ready enemy unit here/); } },
  'Ravenbloom Student': { when: /When you play a spell, give me \+1 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'spellMin', min: 0, ops: [{ op: 'might', n: 1, t: { self: true } }] }); unman(fx, /play a spell/); } },
  'Lux, Illuminated': { when: /When you play a spell that costs \{5\} or more, give me \+3 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'spellMin', min: 5, ops: [{ op: 'might', n: 3, t: { self: true } }] }); unman(fx, /costs \{5\}/); } },
  'Pit Crew': { when: /When you play a gear, ready me/i, f: fx => { fx.statics.push({ k: 'gearReadyMe' }); unman(fx, /play a gear/); } },
  'Cithria of Cloudfield': { when: /When you play another unit, buff me/i, f: fx => { fx.statics.push({ k: 'playUnitBuffMe' }); unman(fx, /another unit/); } },
  'Kadregrin the Infernal': { when: /draw 1 for each of your \[Mighty\] units/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'drawMighty' }]); unman(fx, /Mighty/); } },
  'Qiyana, Victorious': { when: /When I conquer, draw 1 or channel 1 rune exhausted/i, f: fx => { fx.conquer = [{ op: 'modal', pick: 1, modes: [{ label: 'Draw 1', ops: [{ op: 'draw', n: 1 }] }, { label: 'Channel 1 rune exhausted', ops: [{ op: 'channel', n: 1, exh: true }] }] }]; unman(fx, /draw 1 or channel/); } },
  'Warwick, Hunter': { when: /kill all damaged enemy units here/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'killDamagedHere' }]); unman(fx, /damaged enemy units/); } },
  'Harpoon Squad': { when: /When I move from a battlefield, give me \+2 \{M\} this turn/i, f: fx => { fx.moveFrom = (fx.moveFrom || []).concat([{ op: 'might', n: 2, t: { self: true }, cond: 'hereBf' }]); unman(fx, /move from a battlefield/); } },
  'Sona, Harmonious': { when: /if I'm at a battlefield, ready up to 4 friendly runes/i, f: fx => { fx.end = (fx.end || []).concat([{ op: 'readyRunes', n: 4, cond: 'selfAtBf' }]); unman(fx, /ready up to 4/); } },
  'Wraith of Echoes': { when: /The first time a friendly unit dies each turn, draw 1/i, f: fx => { fx.statics.push({ k: 'firstFriendDies', ops: [{ op: 'draw', n: 1 }] }); unman(fx, /friendly unit dies/); } },
  'Poro Herder': { when: /if you control a Poro, buff me and draw 1/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'buff', t: { self: true }, cond: 'poro' }, { op: 'draw', n: 1, cond: 'poro' }]); unman(fx, /Poro/); } },
  'Cemetery Attendant': { when: /return a unit from your trash to your hand/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'trashToHand', kind: 'U' }]); unman(fx, /from your trash/); } },
  'Morbid Return': { when: /Return a unit from your trash to your hand/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'trashToHand', kind: 'U' }]); unman(fx, /from your trash/); } },
  'Darius, Trifarian': { when: /When you play your second card in a turn, give me \+2 \{M\} this turn and ready me/i, f: fx => { fx.statics.push({ k: 'secondCard', ops: [{ op: 'might', n: 2, t: { self: true } }, { op: 'ready', t: { self: true } }] }); unman(fx, /second card/); } },
  'Disposal Expert': { when: /I enter ready if you control no other units/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'noOtherUnits' }); unman(fx, /enter ready/); } },
  'Lingering Animus': { when: /I enter ready if a friendly unit or gear died this turn/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'friendDied' }); unman(fx, /enter ready/); } },
  'Vayne, Hunter': { when: /If an opponent controls a battlefield, I enter ready/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'oppCtrlBf' }); unman(fx, /enter ready/); fx.conquer = (fx.conquer || []).concat([{ op: 'mayPay', cost: parseCost('{1}'), ops: [{ op: 'bounce', t: { self: true } }] }]); unman(fx, /return me to my owner's hand/); } },
  'Rhasa the Sunderer': { when: /I cost \{1\} less for each card in your trash/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'trash', n: 1 }); unman(fx, /cost \{1\} less/); } },
  'Party Crasher': { when: /I cost \{1\} less for each exhausted unit you control/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'exhUnits', n: 1 }); unman(fx, /cost \{1\} less/); } },
  'Bloodscent Swarm': { when: /I cost \{2\} less for each battlefield you've conquered this turn/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'conqTurn', n: 2 }); unman(fx, /cost \{2\} less/); } },
  'Spoils of War': { when: /If an enemy unit has died this turn, this costs \{2\} less/i, f: fx => { fx.statics.push({ k: 'costIf', when: 'enemyDied', n: 2 }); unman(fx, /costs \{2\} less/); } },
  "Hold 'Em": { when: /This costs \{2\} less if you've played a unit or gear to a battlefield this turn/i, f: fx => { fx.statics.push({ k: 'costIf', when: 'playedToBf', n: 2 }); unman(fx, /costs \{2\} less/); } },
  'Eager Apprentice': { when: /While I'm at a battlefield, the Energy costs for spells you play is reduced by \{1\}, to a minimum of \{1\}/i, f: fx => { fx.statics.push({ k: 'bfSpellCut', n: 1, min: 1 }); unman(fx, /Energy costs for spells/); } },
  // round 7
  'Trusty Ramhound': { when: /While you have another unit here, I have \+1 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'otherHere' }); unman(fx, /another unit here/); } },
  'Prepared Neophyte': { when: /If you've spent \{4\} or more to play a spell this turn, I have \+4 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 4, when: 'spell4' }); unman(fx, /spent \{4\}/); } },
  'Ornn, Forge God': { when: /I have \+1 \{M\} for each friendly gear/i, f: fx => { fx.statics.push({ k: 'perGearM', n: 1 }); unman(fx, /each friendly gear/); } },
  'Wily Newtfish': { when: /If you've gained XP this turn, I have \+1 \{M\} and \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'xpTurn' }, { k: 'selfKw', kws: ['ganking'], when: 'xpTurn' }); unman(fx, /gained XP/); } },
  'Master Yi, Tempered': { when: /\[Level 6\] \[>\] I have \[Deflect\] and \[Ganking\]/i, f: fx => { fx.statics.push({ k: 'selfKw', kws: ['deflect', 'ganking'], when: 'lv6' }); unman(fx, /Level 6/); } },
  'Gemhand Hunter': { when: /\[Level 6\] \[>\] I have \+1 \{M\}/i, f: fx => { fx.statics.push({ k: 'selfM', n: 1, when: 'lv6' }); unman(fx, /Level 6/); } },
  'Ancient Warmonger': { when: /I have \[Assault\] equal to the number of enemy units here/i, f: fx => { fx.statics.push({ k: 'assaultPer', per: 'enemiesHere' }); unman(fx, /Assault\] equal/); } },
  'Repair Specialist': { when: /I have \[Assault\] equal to the number of gear you control/i, f: fx => { fx.statics.push({ k: 'assaultPer', per: 'gear' }); unman(fx, /Assault\] equal/); } },
  'Petal Pixie': { when: /I have \+1 \{M\} for each of your units with \[Temporary\] at my battlefield/i, f: fx => { fx.statics.push({ k: 'tempHereM', n: 1 }); unman(fx, /Temporary/); } },
  'Spiderling': { when: /I have \+1 \{M\} for each other unit you control here with my name/i, f: fx => { fx.statics.push({ k: 'nameHereM', n: 1 }); unman(fx, /with my name|any number of cards named/); } }, // the deck builder already allows any number
  'Petricite Monument': { when: /Friendly units have \[Deflect\]/i, f: fx => { fx.statics.push({ k: 'allKw', kw: 'deflect', n: 1 }); unman(fx, /Friendly units have/); } },
  'Allay, Eager Admirer': { when: /your other units here have \[Deflect\]/i, f: fx => { fx.statics.push({ k: 'hereKw', kw: 'deflect', n: 1, other: true }); unman(fx, /other units here/); } },
  'Direwing': { when: /I enter ready if you control another Dragon/i, f: fx => { fx.statics.push({ k: 'readyIfTag', tag: 'Dragon' }); unman(fx, /enter ready/); } },
  'Dunebreaker': { when: /If you have two or fewer cards in your hand, I enter ready/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'hand2' }); unman(fx, /enter ready/); } },
  'Xin Zhao, Vigilant': { when: /I enter ready if you have two or more other units in your base/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'base2' }); unman(fx, /enter ready/); } },
  'Towering Pairofant': { when: /If a unit died this turn, I enter ready/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'anyDied' }); unman(fx, /enter ready/); } },
  'Shadow Assassin': { when: /I enter ready if you have a card with my name in your trash/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'nameInTrash' }); unman(fx, /enter ready/); } },
  'Shadow': { when: /If you play me to a battlefield, I enter ready/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'atBf' }); unman(fx, /enter ready/); } },
  'Bandle Soldier': { when: /\[Level 3\] \[>\] I enter ready/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'lv3' }); unman(fx, /enter ready/); } },
  'Battering Ram': { when: /I cost \{1\} less for each card you've played this turn, to a minimum of \{1\}/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'played', n: 1, min: 1 }); unman(fx, /cost \{1\} less/); } },
  'Jaull-Fish': { when: /I cost \{2\} less for each of your \[Mighty\] units/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'mighty', n: 2 }); unman(fx, /cost \{2\} less/); } },
  'Plaza Guardian': { when: /I cost \{1\} less for each gear you control/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'gear', n: 1 }); unman(fx, /cost \{1\} less/); } },
  'Shadowblade Lurker': { when: /I cost \{2\} less for each card with my name in your trash/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'nameTrash', n: 2 }); unman(fx, /cost \{2\} less/); } },
  'Daisy!': { when: /Reduce my cost by \{1\} for each of the following tags/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'tags4', n: 1 }); unman(fx, /Reduce my cost/); } },
  'Void Drone': { when: /I cost \{2\} less to play from anywhere other than your hand/i, f: fx => { fx.statics.push({ k: 'costIf', when: 'notHand', n: 2 }); unman(fx, /anywhere other/); } },
  'Drag Under': { when: /I cost \{2\} less to play from anywhere other than your hand/i, f: fx => { fx.statics.push({ k: 'costIf', when: 'notHand', n: 2 }); unman(fx, /anywhere other/); } },
  'Diana, No Longer Human': { when: /When you play a spell, give me \+2 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'spellMin', min: 0, ops: [{ op: 'might', n: 2, t: { self: true } }] }); unman(fx, /play a spell/); } },
  'Revna the Lorekeeper': { when: /When you play a spell, if you spent \{4\} or more, ready me/i, f: fx => { fx.statics.push({ k: 'spellSpent', min: 4, ops: [{ op: 'ready', t: { self: true } }] }); unman(fx, /play a spell/); } },
  'Reluctant Leader': { when: /When you play another unit, give me \+2 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'playUnitOps', other: true, ops: [{ op: 'might', n: 2, t: { self: true } }] }); unman(fx, /another unit/); } },
  'Sanctum Conservator': { when: /When you play a card with Energy cost \{7\} or more, ready me/i, f: fx => { fx.statics.push({ k: 'playCardMin', e: 7, ops: [{ op: 'ready', t: { self: true } }] }); unman(fx, /Energy cost \{7\}/); } },
  'Yordle Explorer': { when: /When you play a card with Power cost \{A\}\{A\} or more, draw 1/i, f: fx => { fx.statics.push({ k: 'playCardMin', p: 2, ops: [{ op: 'draw', n: 1 }] }); unman(fx, /Power cost/); } },
  'Simian Ancestor': { when: /When you buff me, ready me/i, f: fx => { fx.statics.push({ k: 'buffedReady' }); unman(fx, /buff me/); } },
  'Lucian, Merciless': { when: /The first time I conquer each turn, ready me/i, f: fx => { fx.conquer = (fx.conquer || []).concat([{ op: 'ready', t: { self: true }, cond: 'firstConq' }]); unman(fx, /first time I conquer/); } },
  'Show of Strength': { when: /Draw 1 for each of your \[Mighty\] units/i, f: fx => { fx.play = [{ op: 'drawMighty' }]; unman(fx, /Mighty/); } },
  'Kinkou Initiate': { when: /draw 1 if your other units have total Might 5 or more/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'draw', n: 1, cond: 'others5' }]); unman(fx, /total Might/); } },
  'Patched Porobot': { when: /if you control 3 or more other gear, draw 1/i, f: (fx, c) => { c.types = ['U', 'G']; fx.play = (fx.play || []).concat([{ op: 'draw', n: 1, cond: 'gear3' }]); unman(fx, /3 or more other gear/); } },
  'Dropboarder': { when: /if you control two or more gear, ready me/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'ready', t: { self: true }, cond: 'gear2' }]); unman(fx, /two or more gear/); } },
  'Buhru Captain': { when: /you may draw 1 or buff me/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'modal', pick: 1, modes: [{ label: 'Draw 1', ops: [{ op: 'draw', n: 1 }] }, { label: 'Buff me', ops: [{ op: 'buff', t: { self: true } }] }] }]); unman(fx, /draw 1 or buff me/); } },
  'Aspiring Engineer': { when: /return a gear from your trash to your hand/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'trashToHand', kind: 'G' }]); unman(fx, /from your trash/); } },
  'Starhound': { when: /return a Bird, Cat, Dog, or Poro from your trash to your hand/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'trashToHand', kind: 'U', tags: ['Bird', 'Cat', 'Dog', 'Poro'] }]); unman(fx, /from your trash/); } },
  'Suave Negotiator': { when: /choose an opponent\. You and that player each draw 1/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'drawBoth', n: 1 }]); unman(fx, /choose an opponent|each draw 1/); } },
  'Bewitching Spirit': { when: /choose a player\. They discard 1/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'oppDiscard', n: 1 }]); unman(fx, /choose a player|discard 1/); } },
  'Right of Conquest': { when: /Draw 1, then draw 1 for each battlefield you or allies control/i, f: fx => { fx.play = [{ op: 'drawCtrl', n: 1 }]; unman(fx, /each battlefield/); } },
  'Renekton, Rage Fueled': { when: /if you control 4 or fewer runes, deal 2 to all enemy units here/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'dmg', n: 2, t: TG('enemy', ['U'], { where: 'here', all: true }), cond: 'runesLe4' }]); unman(fx, /4 or fewer runes/); } },
  'Eclipse Dragon': { when: /When I move, if you control 4 or fewer runes, draw 1/i, f: fx => { fx.move = (fx.move || []).concat([{ op: 'draw', n: 1, cond: 'runesLe4' }]); unman(fx, /4 or fewer runes/); } },
  'Forsaken Baccai': { when: /fewer runes than an opponent at the start of your Beginning Phase, give me \+1 \{M\}/i, f: fx => { fx.begin = (fx.begin || []).concat([{ op: 'might', n: 1, t: { self: true }, cond: 'fewerRunes' }]); unman(fx, /fewer runes/); } },
  'Oasis Raider': { when: /fewer runes than an opponent at the start of your Beginning Phase, give me \+2 \{M\} and \[Ganking\]/i, f: fx => { fx.begin = (fx.begin || []).concat([{ op: 'might', n: 2, t: { self: true }, cond: 'fewerRunes' }, { op: 'grant', k: 'ganking', n: 1, t: { self: true }, cond: 'fewerRunes' }]); unman(fx, /fewer runes/); } },
  'Azir, Sovereign': { when: /move any number of your token units to this battlefield/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'moveToHere', t: TG('own', ['U'], { tok: true, anyNumber: true, upTo: true, notHere: true }) }]); unman(fx, /token units/); } },
  // round 8
  'Gemcraft Seer': { when: /Other friendly units have \[Vision\]/i, f: fx => { fx.statics.push({ k: 'allKw', kw: 'vision', n: 1, other: true }); unman(fx, /Other friendly units/); } },
  'Forecaster': { when: /Your Mechs have \[Vision\]/i, f: fx => { fx.statics.push({ k: 'tagKw', tag: 'Mech', kw: 'vision' }); unman(fx, /Mechs have/); } },
  'Laurent Bladekeeper': { when: /^Ganking \(I can move from battlefield to battlefield\.\)/i, f: fx => { fx.statics.push({ k: 'selfKw', kws: ['ganking'], when: 'always' }); unman(fx, /Ganking/); } },
  'Danger Zone': { when: /Give your Mechs \+1 \{M\} this turn/i, f: fx => { fx.play = [{ op: 'might', n: 1, t: TG('friend', ['U'], { all: true, tag: 'Mech' }) }]; unman(fx, /Mechs/); } },
  'Confront': { when: /Units you play this turn enter ready/i, f: fx => { fx.play = [{ op: 'allReady' }].concat(fx.play || []); unman(fx, /enter ready/); } },
  'High Note': { when: /equal to the number of exhausted units you control/i, f: fx => { fx.play = [{ op: 'mightX', x: 'exhUnits', t: TG('any', ['U']), label: 'Choose a unit: give it -1 might for each exhausted unit you control' }]; unman(fx, /exhausted units/); } },
  'Against the Odds': { when: /\+2 \{M\} this turn for each enemy unit there/i, f: fx => { fx.play = [{ op: 'mightX', x: 'enemiesThere', t: TG('friend', ['U'], { where: 'bf' }), label: 'Choose a friendly unit at a battlefield: +2 might for each enemy unit there' }]; unman(fx, /each enemy unit there/); } },
  'Friendship': { when: /for each of the following tags among your units/i, f: fx => { fx.play = [{ op: 'mightX', x: 'tags4', t: TG('any', ['U']), label: 'Choose a unit: +1 might for each of Bird, Cat, Dog and Poro among your units' }]; fx.manual = []; } },
  'Brawl': { when: /Give a unit \[Assault\] this turn equal to its Might/i, f: fx => { fx.play = [{ op: 'grantMight', t: TG('any', ['U']), label: 'Choose a unit: give it Assault equal to its Might' }]; unman(fx, /Assault/); } },
  'Last Stand': { when: /Double a friendly unit's Might this turn/i, f: fx => { fx.play = [{ op: 'mightX', x: 'double', t: TG('friend', ['U']), label: "Choose a friendly unit: double its Might" }, { op: 'tempIt', t: { prev: true } }]; fx.manual = []; } },
  'Vi, Hotheaded': { when: /Double my Might this turn/i, f: fx => { const a = fx.abilities.find(x => x.manual.length); if (a) { a.ops = [{ op: 'mightX', x: 'double', t: { self: true } }]; a.manual = []; } fx.manual = []; } },
  'Dragon Form': { when: /Its base Might becomes 5 this turn/i, f: fx => { fx.play = [{ op: 'mightX', x: 'base5', t: TG('any', ['U']), label: 'Choose a unit: its base Might becomes 5 this turn' }]; fx.manual = []; } },
  'Herald of the Emperor': { when: /Its base Might becomes 5 this turn/i, f: fx => { fx.play = [{ op: 'mightX', x: 'base5', t: TG('friend', ['U']), label: 'Choose a friendly unit: its base Might becomes 5 this turn' }]; fx.manual = []; } },
  'Burn Away': { when: /Banish a unit with 3 \{M\} or less or a gear/i, f: fx => { fx.play = [{ op: 'banishU', t: TG('any', ['U', 'G'], { maxM: 3 }), label: 'Choose a unit with 3 might or less, or a gear, to banish' }].concat(fx.play || []); unman(fx, /Banish a unit/); } },
  'Wind and Ghosts': { when: /If it has 3 \{M\} or less, banish it/i, f: fx => { fx.play = [{ op: 'windGhosts', t: TG('any', ['U'], { where: 'bf' }), label: 'Choose a unit at a battlefield (3 might or less: banished; otherwise returned to hand)' }]; fx.manual = []; } },
  'Public Execution': { when: /Kill an enemy unit with less Might than it/i, f: fx => { fx.play = [{ op: 'pick', t: TG('friend', ['U']), key: 'A', harm: false, label: 'Choose a friendly unit' }, { op: 'kill', t: TG('enemy', ['U'], { lessKey: 'A' }), label: 'Kill an enemy unit with less Might than it' }]; fx.manual = []; } },
  'Disintegrate': { when: /Deal 3 to a unit at a battlefield\. If this kills it, do this: draw 1/i, f: fx => { fx.play = [{ op: 'dmg', n: 3, t: TG('any', ['U'], { where: 'bf' }), killDraw: 1 }]; fx.manual = []; } },
  'Momentary Companion': { when: /if it's not your turn, give me \[Temporary\]/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'tempIt', t: { self: true }, cond: 'notMyTurn' }]); unman(fx, /not your turn/); } },
  'Mushroom Pouch': { when: /if you control a facedown card at a battlefield, draw 1/i, f: fx => { fx.begin = (fx.begin || []).concat([{ op: 'draw', n: 1, cond: 'fdAtBf' }]); unman(fx, /facedown card/); } },
  'Scrapheap': { when: /When this is played, discarded, or killed, draw 1/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'draw', n: 1 }]); fx.discard = [{ op: 'draw', n: 1 }]; fx.death = (fx.death || []).concat([{ op: 'draw', n: 1 }]); unman(fx, /played, discarded/); } },
  'Ephemeral Ward': { when: /When you play a unit, kill this/i, f: fx => { fx.statics.push({ k: 'playUnitOps', ops: [{ op: 'kill', t: { self: true } }] }); unman(fx, /kill this/); } },
  'Sumpworks Map': { when: /When an opponent scores, draw 1/i, f: fx => { fx.statics.push({ k: 'oppScores' }); unman(fx, /opponent scores/); } },
  'Raging Firebrand': { when: /the next spell you play this turn costs \{5\} less/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'nextSpellCut', n: 5 }]); unman(fx, /next spell/); } },
  'Brynhir Thundersong': { when: /opponents can't play cards this turn/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'lockOpp', what: 'cards' }]); unman(fx, /can't play cards/); } },
  'Cataclysm': { when: /Opponents can't play spells this turn\. Move a friendly unit to an occupied enemy battlefield/i, f: fx => { fx.play = [{ op: 'lockOpp', what: 'spells' }, { op: 'bfPick', f: 'occEnemy', label: 'an occupied enemy battlefield', ops: [{ op: 'moveU', t: TG('friend', ['U'], { notHere: true }), dest: 'here' }] }]; fx.manual = []; } },
  'Lilting Lullaby': { when: /Its controller can't play spells this turn/i, f: fx => { fx.play = [{ op: 'counter', lockCtl: true }]; fx.manual = []; } },
  'Invert Timelines': { when: /Each player discards their hand, then draws 4/i, f: fx => { fx.play = [{ op: 'invertTl', n: 4 }]; fx.manual = []; } },
  'Royal Entourage': { when: /ready or exhaust a legend/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'modal', pick: 1, modes: [{ label: 'Ready your legend', ops: [{ op: 'readyLegend' }] }, { label: "Exhaust an opponent's legend", ops: [{ op: 'exhLegend' }] }] }]); fx.manual = []; } },
  'Iridescent Avian': { when: /If it's already buffed, give it \+2 \{M\} this turn instead/i, f: fx => { const a = fx.abilities[0]; if (a) { a.ops = [{ op: 'buffOr', t: TG('any', ['U']) }]; a.manual = []; } fx.manual = []; } },
  'Peak Guardian': { when: /if I am at a battlefield, buff all other friendly units there/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'buff', t: TG('friend', ['U'], { where: 'here', all: true, notSelf: true }), cond: 'selfAtBf' }]); unman(fx, /buff all other/); } },
  'Adaptatron': { when: /When I conquer, you may kill a gear\. If you do, buff me/i, f: fx => { fx.conquer = [{ op: 'mayDo', label: 'Kill a gear to buff Adaptatron?', yes: 'Kill a gear', cond: 'hasGear', ops: [{ op: 'kill', t: TG('any', ['G']) }, { op: 'buff', t: { self: true } }] }]; fx.manual = []; } },
  'Mobilize': { when: /If you can't, draw 1/i, f: fx => { fx.play = [{ op: 'channelDraw', n: 1 }]; fx.manual = []; } },
  'Catalyst of Aeons': { when: /If you couldn't channel 2 runes this way, draw 1/i, f: fx => { fx.play = [{ op: 'channelDraw', n: 2 }]; fx.manual = []; } },
  'En Garde': { when: /an additional \+1 \{M\} this turn if it is the only unit you control there/i, f: fx => { fx.play = [{ op: 'mightX', x: 'enGarde', t: TG('friend', ['U']), label: 'Choose a friendly unit: +1 might (+2 if it is your only unit there)' }]; fx.manual = []; } },
  'Fading Memories': { when: /Give a unit at a battlefield or a gear \[Temporary\]/i, f: fx => { fx.play = [{ op: 'tempIt', t: TG('any', ['U', 'G'], { unitBf: true }), label: 'Choose a unit at a battlefield or a gear to give Temporary' }]; fx.manual = []; } },
  'Turn to Dust': { when: /Give a gear \[Temporary\]/i, f: fx => { fx.play = [{ op: 'tempIt', t: TG('any', ['G']), label: 'Choose a gear to give Temporary' }]; fx.manual = []; } },
  "Shadow's Call": { when: /Choose a friendly unit without \[Temporary\]/i, f: fx => { fx.play = [{ op: 'tempIt', t: TG('friend', ['U'], { notTemp: true }), label: 'Choose a friendly unit without Temporary' }].concat(fx.play || []); fx.manual = []; } },
  'Hush': { when: /Counter a spell with Power cost \{A\}\{A\} or more/i, f: fx => { fx.play = [{ op: 'counter', minP: 2 }]; fx.manual = []; } },
  'Shen, Leader of the Kinkou Order': { when: /When I hold, if there is exactly one other unit you control here, you score 1 point/i, f: fx => { fx.hold = (fx.hold || []).concat([{ op: 'score', n: 1, cond: 'oneOtherHere' }]); unman(fx, /hold/); } },
  'Shen, Scourge of Shadows': { when: /When I hold, if there is exactly one other unit you control here, draw 1/i, f: fx => { fx.hold = (fx.hold || []).concat([{ op: 'draw', n: 1, cond: 'oneOtherHere' }]); unman(fx, /hold/); } },
  'Blitzcrank, Impassive': { when: /When I hold, return me to my owner's hand/i, f: fx => { fx.hold = (fx.hold || []).concat([{ op: 'bounce', t: { self: true } }]); unman(fx, /hold/); } },
  'Nasus, Guardian of Knowledge': { when: /Once each turn, when an enemy unit here dies, channel 1 rune exhausted/i, f: fx => { fx.statics.push({ k: 'enemyDiesHereCh' }); unman(fx, /enemy unit here dies/); } },
  "Ol' Poro": { when: /I can't be played on your first, second, or third turns/i, f: fx => { fx.statics.push({ k: 'notEarly' }); unman(fx, /can't be played/); } },
  'Morgana, Vindictive': { when: /deal damage to a unit equal to the damage marked on it/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'dmgMarked', t: TG('any', ['U']), label: 'Choose a unit: deal damage equal to the damage marked on it' }]); unman(fx, /damage marked/); } },
  'Wuju Apprentice': { when: /\[Level 6\] \[>\] When you play me, draw 1/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'draw', n: 1, cond: 'lv6' }]); unman(fx, /Level 6/); } },
  'Combat Experience': { when: /\[Level 6\] \[>\] Give it \+3 \{M\} this turn instead/i, f: fx => { const m = (fx.play || []).find(x => x.op === 'might'); if (m) m.up = { cond: 'lv6', n: 3 }; unman(fx, /Level 6/); } },
  'Concentrate': { when: /\[Level 6\] \[>\] This costs \{2\} less\..*\[Level 11\] \[>\] This costs \{4\} less instead/i, f: fx => { fx.statics.push({ k: 'costLv', n6: 2, n11: 4 }); unman(fx, /Level/); } },
  'Monster Harpoon': { when: /If you control a facedown card, deal 4 to it instead/i, f: fx => { const d = (fx.play || []).find(x => x.op === 'dmg'); if (d) d.up = { cond: 'fdCard', n: 4 }; unman(fx, /facedown card/); } },
  'Siphoning Strike': { when: /If you control 7 or more runes, deal 7 to it instead\. When it dies this turn, channel 1 rune exhausted/i, f: fx => { const d = (fx.play || []).find(x => x.op === 'dmg'); if (d) { d.up = { cond: 'runes7', n: 7 }; d.markDie = true; } fx.manual = []; } },
  'Sudden Storm': { when: /If it's attacking, deal 4 to it instead/i, f: fx => { const d = (fx.play || []).find(x => x.op === 'dmg'); if (d) d.atkN = 4; unman(fx, /attacking/); } },
  'Lost to the Sands': { when: /Choose one —\s*Deal 4 to a unit at a battlefield\. Kill a gear/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [{ label: 'Deal 4 to a unit at a battlefield', ops: [{ op: 'dmg', n: 4, t: TG('any', ['U'], { where: 'bf' }) }] }, { label: 'Kill a gear', ops: [{ op: 'kill', t: TG('any', ['G']) }] }] }]; fx.manual = []; } },
  'Rocket Barrage': { when: /Choose one —\s*Deal 4 to a unit in a base\. Kill a gear/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [{ label: 'Deal 4 to a unit in a base', ops: [{ op: 'dmg', n: 4, t: TG('any', ['U'], { where: 'base' }) }] }, { label: 'Kill a gear', ops: [{ op: 'kill', t: TG('any', ['G']) }] }] }]; fx.manual = []; } },
  'Mesmerize': { when: /Choose one —\s*Return a friendly unit to its owner's hand\. Give an enemy unit -2 \{M\} this turn/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [{ label: "Return a friendly unit to its owner's hand", ops: [{ op: 'bounce', t: TG('friend', ['U']) }] }, { label: 'Give an enemy unit -2 might this turn', ops: [{ op: 'might', n: -2, t: TG('enemy', ['U']) }] }] }]; fx.manual = []; } },
  'For Demacia!': { when: /Choose a battlefield\. Give friendly units there \[Shield 2\] this turn/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'any', ops: [{ op: 'grant', k: 'shield', n: 2, t: TG('friend', ['U'], { where: 'here', all: true }) }] }]; fx.manual = []; } },
  'Siphon Power': { when: /Choose a battlefield\. Give friendly units there \+1 \{M\} this turn and enemy units there -1 \{M\} this turn/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'any', ops: [{ op: 'might', n: 1, t: TG('friend', ['U'], { where: 'here', all: true }) }, { op: 'might', n: -1, t: TG('enemy', ['U'], { where: 'here', all: true }) }] }]; fx.manual = []; } },
  'Moonfall': { when: /Choose a battlefield where you have units\. You may move up to one enemy unit to that battlefield/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'mine', label: 'a battlefield where you have units', ops: (fx.play || []).slice() }]; fx.manual = []; } },
  'Crescent Strike': { when: /Choose a battlefield and an enemy unit there\. Deal 4 to that unit and 1 to each other enemy unit there/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'occEnemy', label: 'a battlefield with an enemy unit', ops: [{ op: 'dmg', n: 4, t: TG('enemy', ['U'], { where: 'here' }), key: 'A' }, { op: 'dmg', n: 1, t: TG('enemy', ['U'], { where: 'here', all: true, notKey: 'A' }) }] }]; fx.manual = []; } },
  'Mask Mother': { when: /When you discard me, you may pay \{1\} to give a friendly unit \+2 \{M\} this turn/i, f: fx => { fx.discard = [{ op: 'mayPay', cost: ONE, ops: [{ op: 'might', n: 2, t: TG('friend', ['U']) }] }]; unman(fx, /discard me/); } },
  'Elnuk Herd': { when: /give a friendly unit \+3 \{M\} this turn, then recycle me if I was played from face down/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'might', n: 3, t: TG('friend', ['U']) }, { op: 'recycleMe', cond: 'wasFd' }]); fx.manual = []; } },
  // round 9
  'Nazuman Ntofo': { when: /^Equip \{1\}/i, f: fx => { unman(fx, /Equip/); } },
  'Jagged Cutlass': { when: /^Equip \{Body\}/i, f: fx => { unman(fx, /Equip/); } },
  'Retreat': { when: /Its owner channels 1 rune exhausted/i, f: fx => { fx.play = [{ op: 'bounce', t: TG('friend', ['U']), label: "Choose a friendly unit to return to its owner's hand" }, { op: 'ownerChannel', n: 1 }]; fx.manual = []; } },
  'Flash': { when: /Move up to 2 friendly units to base/i, f: fx => { fx.play = [{ op: 'moveU', dest: 'base', t: TG('friend', ['U'], { where: 'bf', n: 2, upTo: true }), label: 'Choose up to 2 friendly units at battlefields to move to base' }]; fx.manual = []; } },
  'Ezreal, Dashing': { when: /\{Mind\}: \[Action\] — Move me to your base/i, f: fx => { const a = fx.abilities[0]; if (a) { a.ops = [{ op: 'moveU', dest: 'base', t: { self: true } }]; a.manual = []; } unman(fx, /Move me to your base/); } },
  'Raving Witness': { when: /When I move, reveal the top card of your Main Deck\. If it's \[Mighty\], draw it/i, f: fx => { fx.move = [{ op: 'revealMighty' }]; unman(fx, /reveal the top card/); } },
  'Defy': { when: /Counter a spell that costs no more than \{4\} and no more than \{A\}/i, f: fx => { fx.play = [{ op: 'counter', maxE: 4, maxP: 1 }]; fx.manual = []; } },
  'Acceptable Losses': { when: /Each player kills one of their gear/i, f: fx => { fx.play = [{ op: 'eachKill', kinds: ['G'] }]; fx.manual = []; } },
  'Cull the Weak': { when: /Each player kills one of their units/i, f: fx => { fx.play = [{ op: 'eachKill', kinds: ['U'] }]; fx.manual = []; } },
  'Safety Inspector': { when: /each player must kill one of their units\. If you paid my additional cost, you don't kill a unit this way/i, f: fx => { if (fx.addl) { fx.addl.paid = [{ op: 'eachKill', kinds: ['U'], others: true }]; fx.addl.unpaid = [{ op: 'eachKill', kinds: ['U'] }]; delete fx.addl.partial; fx.play = []; fx.manual = []; } } },
  'Hunker Down': { when: /Ready a friendly unit\. It can't move this turn\. Draw 1/i, f: fx => { fx.play = [{ op: 'ready', t: TG('friend', ['U']) }, { op: 'mark', k: 'noMoveTn', t: { prev: true }, what: "can't move this turn" }, { op: 'draw', n: 1 }]; fx.manual = []; } },
  'Smite': { when: /Deal 3 to a unit at a battlefield\. If it would die this turn, banish it instead/i, f: fx => { fx.play = [{ op: 'mark', k: 'banTn', harm: true, t: TG('any', ['U'], { where: 'bf' }), what: 'will be banished if it dies this turn', label: 'Choose a unit at a battlefield: deal 3 (banished if it dies this turn)' }, { op: 'dmg', n: 3, t: { prev: true } }]; fx.manual = []; } },
  "Siren's Song": { when: /Move an enemy unit that moved this turn/i, f: fx => { fx.play = [{ op: 'moveU', t: TG('enemy', ['U'], { moved: true }), label: 'Choose an enemy unit that moved this turn to move' }]; fx.manual = []; } },
  'Showstopper': { when: /Buff a friendly unit in your base, then move it to a battlefield/i, f: fx => { fx.play = [{ op: 'buff', t: TG('friend', ['U'], { where: 'base' }), label: 'Choose a friendly unit in your base to buff' }, { op: 'moveU', t: { prev: true } }]; fx.manual = []; } },
  'Deathgrip': { when: /Kill a friendly unit\. If you do, give \+\{M\} equal to its Might to another friendly unit this turn/i, f: fx => { fx.play = [{ op: 'killGive', harm: true, t: TG('friend', ['U']), label: 'Choose a friendly unit to kill' }, { op: 'draw', n: 1 }]; fx.manual = []; } },
  'Grim Resolve': { when: /When it wins a combat this turn, gain 2 XP/i, f: fx => { fx.play = [{ op: 'might', n: 3, t: TG('friend', ['U']) }, { op: 'mark', k: 'grimTn', t: { prev: true }, what: 'gains 2 XP for you if it wins a combat this turn' }]; fx.manual = []; } },
  'Lotus Trap': { when: /Double all damage that would be dealt to it this turn/i, f: fx => { fx.play = [{ op: 'mark', k: 'dblTn', harm: true, t: TG('any', ['U']), what: 'takes double damage this turn', label: 'Choose a unit: double all damage dealt to it this turn' }]; fx.manual = []; } },
  'Twilight Shroud': { when: /It can't be chosen by enemy spells and abilities this turn/i, f: fx => { fx.play = [{ op: 'might', n: 1, t: TG('friend', ['U']) }, { op: 'mark', k: 'shroudTn', t: { prev: true }, what: "can't be chosen by enemy spells and abilities this turn" }]; fx.manual = []; } },
  'Imperial Decree': { when: /When any unit takes damage this turn, kill it/i, f: fx => { fx.play = [{ op: 'decree' }]; fx.manual = []; } },
  'Rally the Troops': { when: /When a friendly unit is played this turn, buff it/i, f: fx => { fx.play = [{ op: 'rally' }, { op: 'draw', n: 1 }]; fx.manual = []; } },
  'Fanfare': { when: /The next three times you play a unit this turn, draw 1/i, f: fx => { fx.play = [{ op: 'fanfare' }]; fx.manual = []; } },
  'Yasuo, Windrider': { when: /The third time I move in a turn, you score 1 point/i, f: fx => { fx.statics.push({ k: 'thirdMoveScore' }); unman(fx, /third time/); } },
  'Kayn, Unleashed': { when: /If I have moved twice this turn, I don't take damage/i, f: fx => { fx.statics.push({ k: 'kaynNoDmg' }); unman(fx, /moved twice/); } },
  'Miss Fortune, Captain': { when: /The first time I move each turn, you may ready something else that's exhausted/i, f: fx => { fx.statics.push({ k: 'firstMoveOps', ops: [{ op: 'ready', t: TG('friend', ['U', 'G'], { exhausted: true, notSelf: true, upTo: true }), label: 'You may ready something else that is exhausted' }] }); unman(fx, /first time I move/); } },
  'Blade Twirler': { when: /The first time I move each turn, choose a player\. They \[Burn 1\]/i, f: fx => { fx.statics.push({ k: 'firstMoveOps', ops: [{ op: 'pickPlayer', sub: 'burn' }] }); unman(fx, /first time I move|Burn 1/); } },
  'Draven, Audacious': { when: /The first time I win a combat each turn, you score 1 point\. When I die in combat, choose an opponent/i, f: fx => { fx.winCombat = (fx.winCombat || []).concat([{ op: 'scoreOnce', n: 1 }]); fx.statics.push({ k: 'dravenDie' }); fx.manual = []; } },
  'Katarina, Reckless': { when: /When you hide a card, ready me/i, f: fx => { fx.statics.push({ k: 'hideReady' }); unman(fx, /hide a card/); } },
  'Ember Monk': { when: /When you play a card from \[Hidden\], give me \+2 \{M\} this turn/i, f: (fx, c) => { c.kw.hidden = false; fx.statics.push({ k: 'fdPlay', ops: [{ op: 'might', n: 2, t: { self: true } }] }); unman(fx, /Hidden/); } },
  'Watchful Curator': { when: /Your gear have \[Deflect\]/i, f: fx => { fx.statics.push({ k: 'gearDeflect' }); unman(fx, /gear have/); } },
  'Vanguard Helm': { when: /When a buffed friendly unit dies, buff another friendly unit/i, f: fx => { fx.statics.push({ k: 'buffedDiesBuff' }); unman(fx, /buffed friendly unit dies/); } },
  'Demacian Illuminators': { when: /When one or more friendly units die, \[Buff\] a friendly unit/i, f: fx => { fx.statics.push({ k: 'friendsDieBuff' }); unman(fx, /friendly units die/); } },
  'Volibear, Imposing': { when: /When an opponent moves to a battlefield other than mine, draw 1/i, f: fx => { fx.statics.push({ k: 'oppMoveDraw' }); unman(fx, /opponent moves/); } },
  'Frigid Jewel': { when: /When you draw your second card each turn, give a friendly unit \+2 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'draw2Might' }); unman(fx, /second card/); } },
  'Seraphic Wyvern': { when: /If you would channel runes, channel that many runes plus 1 exhausted rune instead/i, f: fx => { fx.statics.push({ k: 'channelPlus' }); unman(fx, /channel/); } },
  'Blossoming Dreamroot': { when: /When you win a combat here, draw 1/i, f: fx => { fx.statics.push({ k: 'winHereDraw' }); unman(fx, /win a combat here/); } },
  'Determined Sentry': { when: /^I can't move to base\.?$/i, f: fx => { fx.statics.push({ k: 'noBaseSelf' }); unman(fx, /move to base/); } },
  'Minotaur Reckoner': { when: /^Units can't move to base\.?$/i, f: fx => { fx.statics.push({ k: 'noBaseAll' }); unman(fx, /move to base/); } },
  'Crimson Pigeons': { when: /I have \+2 \{M\} while I'm attacking with another unit/i, f: fx => { fx.statics.push({ k: 'selfM', n: 2, when: 'attackPair' }); unman(fx, /attacking with another/); } },
  'Tianna Crownguard': { when: /While I'm at a battlefield, opponents can't gain points/i, f: fx => { fx.statics.push({ k: 'noOppPoints' }); unman(fx, /gain points/); } },
  'Jinx, Rebel': { when: /When you discard one or more cards, ready me and give me \+1 \{M\} this turn/i, f: fx => { fx.statics.push({ k: 'discardReady' }); unman(fx, /discard one or more/); } },
  // round 10
  'Stare Down': { when: /Move all enemy units at that battlefield with less Might than the chosen unit to their base/i, f: fx => { fx.play = [{ op: 'pick', key: 'stare', t: TG('friend', ['U']), label: 'Choose a friendly unit' }, { op: 'bfPick', f: 'occEnemy', label: 'a battlefield', ops: [{ op: 'pushWeak', from: 'stare' }] }, { op: 'xp', n: 1 }]; fx.manual = []; } },
  'Stormbringer': { when: /Deal damage equal to its Might to all enemy units at a battlefield, then move your unit there/i, f: fx => { fx.play = [{ op: 'pick', key: 'storm', t: TG('friend', ['U'], { where: 'base' }), label: 'Choose a friendly unit in your base' }, { op: 'bfPick', f: 'occEnemy', label: 'a battlefield', ops: [{ op: 'dmgM', from: 'storm', t: TG('enemy', ['U'], { where: 'here', all: true }) }, { op: 'moveU', dest: 'here', t: { key: 'storm' } }] }]; fx.manual = []; } },
  'Scorched Earth': { when: /Deal 5 damage split among units at a single battlefield/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'occ', label: 'a battlefield', ops: [{ op: 'split', n: 5, harm: true, t: TG('any', ['U'], { where: 'here', n: 5, upTo: true }), label: 'Choose units there to split 5 damage among (lethal to each in order, the rest on the last)' }] }]; fx.manual = []; } },
  'Shadow Dash': { when: /If you have exactly two units there, they each get \+1 \{M\} this turn/i, f: fx => { fx.play.push({ op: 'pairBoost' }); unman(fx, /exactly two units/); } },
  'Possession': { when: /Choose an enemy unit at a battlefield\. Take control of it and recall it/i, f: fx => { fx.play = [{ op: 'steal', t: TG('enemy', ['U'], { where: 'bf' }), label: 'Choose an enemy unit at a battlefield to take control of' }]; fx.manual = []; } },
  'Switcheroo': { when: /Swap the Might of two units at the same battlefield this turn/i, f: fx => { fx.play = [{ op: 'pick', key: 'sw', t: TG('any', ['U'], { where: 'bf' }), label: 'Choose the first unit' }, { op: 'swapM', from: 'sw', t: TG('any', ['U'], { where: 'bf', prevLoc: true, notKey: 'sw' }), label: 'Choose another unit at the same battlefield to swap Might with' }]; fx.manual = []; } },
  'Sky Splitter': { when: /This spell's Energy cost is reduced by the highest Might among units you control/i, f: fx => { fx.statics.push({ k: 'costPer', per: 'maxMight', n: 1 }); unman(fx, /highest Might/); } },
  'Decree of Rage': { when: /This can't be countered\. Deal 4 to an enemy Calm/i, f: fx => { fx.statics.push({ k: 'noCounter' }); fx.play = [{ op: 'dmg', n: 4, t: TG('enemy', ['U'], { dom: 'Calm' }), label: 'Choose an enemy Calm unit' }]; fx.manual = []; } },
  'Keeper of Law': { when: /I cost \{2\}\{Order\} less if you control a battlefield with exactly two units there/i, f: fx => { fx.statics.push({ k: 'cutBfTwo', e: 2, any: 1 }); unman(fx, /cost/); } },
  'Improvised Projectile': { when: /Choose a friendly gear\. Deal damage equal to its Energy cost to a unit at a battlefield/i, f: fx => { fx.play = [{ op: 'pick', key: 'gear', t: TG('friend', ['G']), label: 'Choose a friendly gear' }, { op: 'dmg', nx: { cost: 'gear' }, t: TG('any', ['U'], { where: 'bf' }), label: 'Choose a unit at a battlefield' }]; fx.manual = []; } },
  'Consuming Curse': { when: /This deals 1 Bonus Damage for each card with this name in your trash/i, f: fx => { fx.play = [{ op: 'dmg', n: 2, nx: { name: true }, t: TG('any', ['U'], { where: 'bf' }) }]; fx.manual = []; } },
  'Get Excited!': { when: /Discard 1\. Deal its Energy cost as damage to a unit at a battlefield/i, f: fx => { fx.play = [{ op: 'discard', n: 1 }, { op: 'dmg', nx: { disc: true }, t: TG('any', ['U'], { where: 'bf' }) }]; fx.manual = []; } },
  'Ntofo Strikes': { when: /Give a friendly unit \[Shield 2\] this turn, then deal damage equal to its \[Shield\] to an enemy unit/i, f: (fx, c) => { c.kw.shield = 0; fx.play = [{ op: 'pick', key: 'ks', t: TG('friend', ['U']), label: 'Choose a friendly unit to give Shield 2' }, { op: 'grant', k: 'shield', n: 2, t: { key: 'ks' } }, { op: 'dmg', nx: { shield: 'ks' }, t: TG('enemy', ['U']), label: 'Choose an enemy unit' }]; fx.manual = []; } },
  'Convergent Mutation': { when: /This turn, increase its Might to the Might of another friendly unit/i, f: fx => { fx.play = [{ op: 'pick', key: 'cm', t: TG('friend', ['U']), label: 'Choose a friendly unit' }, { op: 'mightTo', from: 'cm', t: TG('friend', ['U'], { notKey: 'cm' }), label: 'Choose another friendly unit to match' }]; fx.manual = []; } },
  'Cataclysmic Duel': { when: /Each player chooses a unit they control\. Kill the rest/i, f: fx => { fx.play = [{ op: 'eachKeep' }]; fx.manual = []; } },
  'Wildclaw Shaman': { when: /you may spend a buff to buff me and ready me/i, f: fx => { fx.play = [{ op: 'mayDo', cond: 'hasBuffedFriend', label: 'spend a buff to buff and ready Wildclaw Shaman?', yes: 'Spend a buff', ops: [{ op: 'unbuff', t: TG('friend', ['U'], { buffed: true, notSelf: true }), label: 'Choose a friendly unit whose buff to spend' }, { op: 'buff', t: { self: true } }, { op: 'ready', t: { self: true } }] }]; fx.manual = []; } },
  'Mordekaiser, Dominating': { when: /When you play me or when I attack, you may discard 1 to kill a unit or gear/i, f: fx => { const m = [{ op: 'mayDo', cond: 'handAny', label: 'discard 1 to kill a unit or gear?', yes: 'Discard 1', ops: [{ op: 'discard', n: 1 }, { op: 'kill', t: TG('any', ['U', 'G'], { notSelf: true }), label: 'Choose a unit or gear to kill' }] }]; fx.play = m; fx.attack = JSON.parse(JSON.stringify(m)); fx.manual = []; } },
  'Lulu, Whimsical': { when: /When I move, you may have another unit's base Might become 4 this turn/i, f: fx => { fx.move = [{ op: 'mayDo', label: "set another unit's base Might to 4 this turn?", yes: 'Choose a unit', ops: [{ op: 'mightX', x: 'base4', t: TG('any', ['U'], { notSelf: true }), label: "Choose another unit: its base Might becomes 4 this turn" }] }]; fx.manual = []; } },
  'Armored Tusker': { when: /When I move, you may deal damage equal to my \[Shield\] to a unit at a battlefield/i, f: fx => { fx.move = [{ op: 'mayDo', label: 'deal damage equal to my Shield to a unit at a battlefield?', yes: 'Deal damage', ops: [{ op: 'dmg', nx: { shield: 'self' }, t: TG('any', ['U'], { where: 'bf', notSelf: true }) }] }]; fx.manual = []; } },
  'Shadow Order Disciple': { when: /When I move, you may \[Burn 1\] to give me \+1 \{M\} this turn/i, f: fx => { fx.move = [{ op: 'mayDo', cond: 'deckAny', label: 'Burn 1 for +1 might this turn?', yes: 'Burn 1', ops: [{ op: 'mill', n: 1 }, { op: 'might', n: 1, t: { self: true } }] }]; fx.manual = []; } },
  'Minah Swiftfoot': { when: /When I move to a battlefield, choose one/i, f: fx => { fx.move = [{ op: 'modal', pick: 1, cond: 'selfAtBf', modes: [{ label: 'Each player discards 1', ops: [{ op: 'eachDiscard' }] }, { label: 'Each player draws 1', ops: [{ op: 'eachDraw', n: 1 }] }] }]; fx.manual = []; } },
  'Coalesced Energy': { when: /At the end of your turn, recycle all your runes, then channel 4 runes exhausted/i, f: fx => { fx.end = [{ op: 'recycleRunes', n: 4 }]; fx.manual = []; } },
  "Kha'Zix, Evolving Hunter": { when: /When I attack, you may spend 3 XP to deal damage equal to my Might to an enemy unit here/i, f: fx => { fx.attack = [{ op: 'mayDo', cond: 'xp3', label: 'spend 3 XP to deal damage equal to my Might to an enemy unit here?', yes: 'Spend 3 XP', ops: [{ op: 'spendXp', n: 3 }, { op: 'dmg', nx: { might: true }, t: TG('enemy', ['U'], { where: 'here' }) }] }]; fx.manual = []; } },
  'Overt Operation': { when: /For each friendly unit, you may spend its buff to ready it\. Then buff all friendly units/i, f: fx => { fx.play = [{ op: 'overt' }]; fx.manual = []; } },
  'Portal Rescue': { when: /Banish a friendly unit, then its owner plays it to their base, ignoring its cost/i, f: fx => { fx.play = [{ op: 'blink', dest: 'base', t: TG('friend', ['U']), label: 'Choose a friendly unit to banish and replay' }]; fx.manual = []; } },
  'Arcane Shift': { when: /Banish a friendly unit, then its owner plays it, ignoring its cost\. Deal 3 to an enemy unit at a battlefield\. Banish this/i, f: fx => { fx.play = [{ op: 'blink', dest: 'base', t: TG('friend', ['U']), label: 'Choose a friendly unit to banish and replay' }, { op: 'dmg', n: 3, t: TG('enemy', ['U'], { where: 'bf' }) }, { op: 'banishMe' }]; fx.manual = []; } },
  'Temporal Breach': { when: /Banish a unit, then its owner plays it to the same location, ignoring its cost/i, f: fx => { fx.play = [{ op: 'blink', dest: 'same', t: TG('any', ['U']), label: 'Choose a unit to banish and replay where it was' }]; fx.manual = []; } },
  'Thrill of the Hunt': { when: /Banish a friendly unit, then its owner plays it to any battlefield, ignoring its cost/i, f: fx => { fx.play = [{ op: 'blink', dest: 'anyBf', t: TG('friend', ['U']), label: 'Choose a friendly unit to banish and replay at a battlefield' }]; fx.manual = []; } },
  'Ekko, Revolutionary': { when: /Banish me, then play me to your base, ignoring my cost/i, f: fx => { const a = fx.abilities[0]; if (a) { a.ops = [{ op: 'blink', dest: 'base', t: { self: true } }]; a.manual = []; } unman(fx, /Banish me/); } },
  'Time Warp': { when: /Take a turn after this one\. Banish this/i, f: fx => { fx.play = [{ op: 'extraTurn' }, { op: 'banishMe' }]; fx.manual = []; } },
  'The Harrowing': { when: /Play a unit from your trash, ignoring its Energy cost/i, f: fx => { fx.play = [{ op: 'freePlay', from: 'trash', kind: 'U', free: 'power' }]; fx.manual = []; } },
  'Soulgorger': { when: /you may play a unit from your trash, ignoring its Energy cost/i, f: fx => { fx.play = [{ op: 'freePlay', from: 'trash', kind: 'U', free: 'power', may: true }]; fx.manual = []; } },
  'Spectral Matron': { when: /you may play a unit costing no more than \{3\} and no more than \{A\} from your trash, ignoring its cost/i, f: fx => { fx.play = [{ op: 'freePlay', from: 'trash', kind: 'U', maxE: 3, maxP: 1, free: 'all', may: true }]; fx.manual = []; } },
  // round 11
  'Pakaa Protector': { when: /When I move, reveal the top card of your Main Deck\. If it's a unit, draw it\. Otherwise, put it in your trash and give me \+2/i, f: fx => { fx.move = [{ op: 'revealIf', test: 'unit', miss: 'trash', missOps: [{ op: 'might', n: 2, t: { self: true } }] }]; fx.manual = []; } },
  'Apprentice Smith': { when: /When I move, reveal the top card of your Main Deck\. If it's a gear, draw it\. Otherwise, recycle it/i, f: fx => { fx.move = [{ op: 'revealIf', test: 'gear', miss: 'recycle' }]; fx.manual = []; } },
  "Dragon's Rage": { when: /Move an enemy unit\. Then do this: Choose another enemy unit at its destination\. They deal damage equal to their Mights to each other/i, f: fx => { fx.play = [{ op: 'pick', key: 'dr1', t: TG('enemy', ['U']), label: 'Choose an enemy unit to move' }, { op: 'moveU', t: { key: 'dr1' }, dest: 'any' }, { op: 'pick', key: 'dr2', t: TG('enemy', ['U'], { atKey: 'dr1', notKey: 'dr1' }), label: 'Choose another enemy unit there' }, { op: 'fight', a: 'dr1', b: 'dr2' }]; fx.manual = []; } },
  'Windsinger': { when: /When you play me, you may return another unit at a battlefield with 3 \{M\} or less to its owner's hand/i, f: (fx, c) => { c.kw.hidden = true; fx.play = [{ op: 'mayDo', label: 'Return a unit with 3 Might or less to its owner\'s hand?', yes: 'Return one', ops: [{ op: 'bounce', t: TG('any', ['U'], { where: 'bf', maxM: 3, notSelf: true }), label: 'Choose a unit at a battlefield with 3 Might or less' }] }]; fx.manual = []; } },
  'Sett, Brawler': { when: /When I'm played and when I conquer, buff me\. .*Spend my buff: Give me \+4/i, f: fx => { fx.play = [{ op: 'buff', t: { self: true } }]; fx.conquer = (fx.conquer || []).concat([{ op: 'buff', t: { self: true } }]); fx.abilities = [{ cost: Object.assign(parseCost(''), { unbuffSelf: true }), ops: [{ op: 'might', n: 4, t: { self: true } }], manual: [], text: 'Spend my buff: Give me +4 {M} this turn.', speed: 'reaction' }]; fx.manual = []; } },
  'Guardian of the Passage': { when: /When I hold, you may return a unit or gear from your trash to your hand/i, f: fx => { fx.hold = [{ op: 'mayDo', label: 'Return a unit or gear from your trash to your hand?', yes: 'Return one', ops: [{ op: 'trashToHand', kinds: ['U', 'G'] }] }]; fx.manual = []; } },
  "Keeper's Verdict": { when: /Choose an enemy unit at a battlefield\. Its owner places it on the top or bottom of their Main Deck/i, f: fx => { fx.play = [{ op: 'tuck', t: TG('enemy', ['U'], { where: 'bf' }), label: 'Choose an enemy unit at a battlefield' }]; fx.manual = []; } },
  'Noxian Guillotine': { when: /Choose a unit\. Kill it the next time it takes damage this turn\. \[Legion\] — Kill it now instead/i, f: fx => { fx.play = [{ op: 'guillotine', t: TG('any', ['U']), label: 'Choose a unit' }]; fx.legion = false; fx.manual = []; } },
  'Stand United': { when: /Buff a friendly unit\. Buffs give an additional \+1 \{M\} to friendly units this turn/i, f: fx => { fx.play = [{ op: 'buff', t: TG('friend', ['U']) }, { op: 'buffPlus' }]; fx.manual = []; } },
  'Decree of Insight': { when: /Ignore \[Deflect\] while paying this spell's cost\. Give an enemy Body/i, f: fx => { fx.play = [{ op: 'might', n: -5, t: TG('enemy', ['U'], { dom: 'Body' }), label: 'Choose an enemy Body unit' }]; fx.statics.push({ k: 'ignoreDeflect' }); fx.manual = []; } },
  'Resonating Strike': { when: /Choose a battlefield you control and a unit you control at a different location\. Move that unit to that battlefield and give it \+2/i, f: (fx, c) => { c.kw.hidden = true; fx.play = [{ op: 'bfPick', f: 'ctl', label: 'a battlefield you control', ops: [{ op: 'pick', key: 'rs', t: TG('friend', ['U'], { notHere: true }), label: 'Choose a unit you control somewhere else' }, { op: 'moveU', t: { key: 'rs' }, dest: 'here' }, { op: 'might', n: 2, t: { key: 'rs' } }] }]; fx.manual = []; } },
  'Albus Ferros': { when: /When you play me, spend any number of buffs\. For each buff spent, channel 1 rune exhausted/i, f: fx => { fx.play = [{ op: 'spendBuffsChannel', t: TG('friend', ['U'], { buffed: true, n: 99, upTo: true }), label: 'Spend buffs: choose any number of buffed friendly units (1 rune each)' }]; fx.manual = []; } },
  'Entrenched Boar': { when: /You may have me enter ready\. If you do, I can't move this turn/i, f: fx => { fx.play = [{ op: 'mayDo', label: 'Enter ready? (it can\'t move this turn)', yes: 'Enter ready', ops: [{ op: 'ready', t: { self: true } }, { op: 'mark', k: 'noMoveTn', t: { self: true }, what: "can't move this turn" }] }]; fx.manual = []; } },
  'Shakedown': { when: /Choose an enemy unit\. Deal 6 to it unless its controller has you draw 2/i, f: fx => { fx.play = [{ op: 'shakedown', n: 6, d: 2, t: TG('enemy', ['U']), label: 'Choose an enemy unit' }]; fx.manual = []; } },
  'Party Favors': { when: /Each other player chooses Cards or Runes/i, f: fx => { fx.play = [{ op: 'partyFavors' }]; fx.manual = []; } },
  'Riposte': { when: /Choose a friendly unit and a spell\. Counter that spell and give that unit \+\{M\} equal to that spell's Energy cost/i, f: fx => { fx.play = [{ op: 'pick', key: 'rp', t: TG('friend', ['U']), label: 'Choose a friendly unit' }, { op: 'counter', boost: 'rp' }]; fx.manual = []; } },
  'Malzahar, Fanatic': { when: /Kill a friendly unit or gear, \{T\}: \[Action\] — \[Add\] \{A\}\{A\}/i, f: fx => { fx.abilities = [{ cost: Object.assign(parseCost('{T}'), { killFriend: 'UG' }), ops: [{ op: 'add', cost: parseCost('{A}{A}') }], manual: [], text: 'Kill a friendly unit or gear, {T}: [Add] {A}{A}.', speed: 'action' }]; fx.manual = []; } },
  // channel exhausted: the last by-hand "channel ... exhausted" texts
  'Jarvan IV, Martial Paragon': { when: /When I conquer, if there is a friendly gear with \[Deploy\] here, channel 1 rune exhausted/i, f: fx => { fx.statics.push({ k: 'deployAction' }); fx.conquer = (fx.conquer || []).concat([{ op: 'channel', n: 1, exh: true, cond: 'deployHere' }]); fx.manual = []; } },
  'Aphelios, Exalted': { when: /When you attach an Equipment to me, choose one that hasn't been chosen this turn/i, f: fx => { fx.statics.push({ k: 'attachModal' }); fx.manual = []; } },
  // round 12
  'Tryndamere, Barbarian': { when: /When I conquer after an attack, if you assigned 5 or more excess damage to enemy units, you score 1 point/i, f: fx => { fx.conquer = [{ op: 'score', n: 1, cond: 'excess5' }]; fx.manual = []; } },
  'Sivir, Ambitious': { when: /When I conquer after an attack, if you assigned 5 or more excess damage to enemy units, you may deal that much to an enemy unit/i, f: fx => { fx.conquer = [{ op: 'mayDo', label: 'Deal the excess damage to an enemy unit?', yes: 'Deal it', cond: 'excess5', ops: [{ op: 'dmg', n: 0, nx: { excess: true }, t: TG('enemy', ['U']) }] }]; fx.manual = []; } },
  'Vi, Destructive': { when: /Recycle 1 from your trash: Give me \+1 \{M\} this turn/i, f: fx => { fx.abilities.push({ cost: Object.assign(parseCost(''), { recTrash: { n: 1 } }), ops: [{ op: 'might', n: 1, t: { self: true } }], text: 'Recycle 1 from your trash: Give me +1 {M} this turn.', manual: [] }); fx.manual = []; } },
  'Annie, Fiery': { when: /Your spells and abilities deal 1 Bonus Damage/i, f: fx => { fx.statics.push({ k: 'saBonus', n: 1 }); fx.manual = []; } },
  'Ravenborn Tome': { when: /The next spell you play this turn deals 1 Bonus Damage/i, f: fx => { const a = fx.abilities[0]; if (a) { a.ops = [{ op: 'tome', n: 1 }]; a.manual = []; } fx.manual = []; } },
  'Strike Down': { when: /Choose an equipped friendly unit\. It deals damage equal to its Might to an enemy unit\. Then detach an Equipment from it/i, f: fx => { fx.play = [{ op: 'pick', key: 'sd', t: TG('friend', ['U'], { equipped: true }), label: 'Choose an equipped friendly unit' }, { op: 'dmg', n: 0, nx: { mightKey: 'sd' }, t: TG('enemy', ['U']) }, { op: 'detachOne', t: { key: 'sd' } }]; fx.manual = []; } },
  'Sky Cruiser': { when: /Discard a gear, \{1\}, \{T\}: Deal 4 to a unit at a battlefield/i, f: fx => { fx.abilities.push({ cost: Object.assign(parseCost('{1}{T}'), { discard: 1, discardType: 'G' }), ops: [{ op: 'dmg', n: 4, t: TG('any', ['U'], { where: 'bf' }) }], text: '{1}, {T}, discard a gear: Deal 4 to a unit at a battlefield.', manual: [] }); fx.manual = []; } },
  'Overzealous Fan': { when: /When I defend, you may kill me to move an attacking unit to its base/i, f: fx => { fx.defend = [{ op: 'mayDo', label: 'Kill Overzealous Fan to send an attacker to its base?', yes: 'Kill it', ops: [{ op: 'pick', key: 'oz', t: TG('enemy', ['U'], { attacking: true }), label: 'Choose an attacking unit' }, { op: 'kill', t: { self: true } }, { op: 'moveU', t: { key: 'oz' }, dest: 'base' }] }]; fx.manual = []; } },
  'Hard Bargain': { when: /Counter a spell unless its controller pays \{2\}/i, f: fx => { fx.play = [{ op: 'counter', unless: { e: 2, p: {}, any: 0 } }]; fx.manual = []; } },
  'Crumbling Sands': { when: /Counter a spell if an opponent has played another spell this turn/i, f: fx => { fx.play = [{ op: 'counter', ifOppSpell: true }]; fx.manual = []; } },
  'Mageseeker Warden': { when: /opponents can only play units to their base/i, f: fx => { fx.statics.push({ k: 'wardenBase' }, { k: 'wardenNoReady' }); fx.manual = []; } },
  'Sandstone Chimera': { when: /players only channel 1 rune at the start of their Channel Phase/i, f: fx => { fx.statics.push({ k: 'channelOne' }); fx.manual = []; } },
  'Otterpus': { when: /during their first or second turn, they draw 1 instead/i, f: fx => { fx.statics.push({ k: 'otterpus' }); fx.manual = []; } },
  // round 27: The Zero Drive (printed card: "+2 {M}. [Deathknell] — Banish me." on the equipped unit, missing from cards.json)
  // round 28: Neeko, Blending In ("If Neeko is in your deck, choose up to 3 different legends in addition to your starting
  // legend. When you play me, choose one of those Legends and add it to your Legend Zone while I'm on the board.")
  // The extra legends are registered with the deck (deck.extra). Rulings: riftjudge #13156 (they aren't Champion Legends and
  // don't change Domain Identity; they go when Neeko leaves), #13165 (verified: a replayed Neeko adds a new, ready legend).
  'Neeko, Blending In': { when: /choose one of those Legends and add it to your Legend Zone while I'm on the board/i, f: fx => { fx.play = [{ op: 'neeko' }]; fx.manual = []; } },
  // round 28: Svellsongur ("As this is attached to a unit, copy that unit's text to this Equipment's effect text ...")
  // Ruling (riftjudge #567, #1975): only the unit's printed text is copied. The copy is Equipment effect text, which the unit
  // has, so the unit's printed triggers fire again, its [Shield]/[Assault] add again and its auras count again.
  'Svellsongur': { when: /copy that unit's text to this Equipment's effect text/i, f: fx => { fx.statics.push({ k: 'svCopy' }); fx.manual = []; } },
  'The Zero Drive': { when: /Play all units banished with this, ignoring their costs/i, f: fx => { fx.statics.push({ k: 'zeroDrive' }); fx.abilities.push({ cost: parseCost('{3}{Mind}'), ops: [{ op: 'zdPlay' }], restrict: 'Use only if unattached.', text: '{3}{Mind}, Banish this: Play all units banished with this, ignoring their costs. (Use only if unattached.)', manual: [] }); fx.manual = []; } },
  // round 26: Divine Judgment, Endless Riches, Orianna, Lady of Clockwork
  'Divine Judgment': { when: /Each player chooses 2 units, 2 gear, 2 runes, and 2 cards in their hands/i, f: fx => { fx.play = [{ op: 'divine' }]; fx.manual = []; } },
  'Endless Riches': { when: /banish your hand and trash, then \[Burn 7\]/i, f: fx => { fx.play = [{ op: 'riches' }]; fx.statics.push({ k: 'riches' }); fx.manual = []; } },
  'Orianna, Lady of Clockwork': { when: /you may pay \{1\} to choose a friendly gear\. It becomes a unit gear/i, f: fx => { fx.mainStart = [{ op: 'oriStart' }]; fx.manual = []; } },
  // round 25: reveal hooks, Karma, LeBlanc, Rumble, Azir, Akshan, Sandswept Tomb
  'Undertitan': { when: /As I'm revealed from your deck, \[Add\] \{2\}/i, f: fx => { fx.play = [{ op: 'might', n: 2, t: TG('friend', ['U'], { all: true, notSelf: true }) }]; fx.statics.push({ k: 'undertitan' }); fx.manual = []; } },
  'Nocturne, Horrifying': { when: /As you look at or reveal me from the top of your deck, you may banish me/i, f: fx => { fx.statics.push({ k: 'nocturne' }); fx.manual = []; } },
  'Void Hatchling': { when: /If you would reveal cards from a deck, look at the top card first\. You may recycle it/i, f: fx => { fx.statics.push({ k: 'hatchling' }); fx.manual = []; } },
  'Karma, Channeler': { when: /When you recycle one or more cards to your Main Deck, buff a friendly unit/i, f: fx => { fx.statics.push({ k: 'karma' }); fx.manual = []; } },
  'LeBlanc, Everywhere At Once': { when: /Your \[Temporary\] effects at my battlefield don't trigger/i, f: fx => { fx.statics.push({ k: 'leblanc' }); fx.manual = []; } },
  'Rumble, Hotheaded': { when: /you may recycle another friendly unit to play a Mech from your trash\. Reduce its Energy cost by the Might/i, f: fx => { if (!fx.statics.some(x => x.k === 'tagKw')) fx.statics.push({ k: 'tagKw', tag: 'Mech', kw: 'assault' }); fx.conquer = [{ op: 'mayDo', label: 'recycle another friendly unit to play a Mech from your trash for less?', yes: 'Recycle a unit', botIf: true, ops: [{ op: 'rumbleRec', t: { side: 'friend', kinds: ['U'], where: 'any', all: false, n: 1, upTo: false, notSelf: true } }] }]; fx.manual = []; } },
  'Azir, Ascendant': { when: /Move me to its location and it to my original location\. If it's equipped, you may attach one of its Equipment to me/i, f: fx => { const a = fx.abilities[0]; if (a) { a.ops = [{ op: 'azirSwap', t: { side: 'friend', kinds: ['U'], where: 'any', all: false, n: 1, upTo: false, notSelf: true } }]; a.manual = []; a.restrict = 'Use only once each turn.'; } fx.manual = []; } },
  'Akshan, Mischievous': { when: /move an enemy gear to your base\. You control it until I leave the board\. If it's an Equipment, attach it to me/i, f: fx => { if (fx.addl) fx.addl.paid = [{ op: 'akshan', t: { side: 'enemy', kinds: ['G'], where: 'any', all: false, n: 1, upTo: false } }]; fx.manual = []; } },
  'Sandswept Tomb': { when: /Each spell that chooses one or more units here that are friendly to it costs \{A\} less/i, f: fx => { fx.statics.push({ k: 'sandTomb' }); fx.manual = []; } },
  // round 24: spell control, Dancing Grenade, Curtain Call
  'Mystic Reversal': { when: /Gain control of a spell\. You may make new choices for it/i, f: fx => { fx.play = [{ op: 'stealSp' }]; fx.manual = []; } },
  'Rebuttal': { when: /Choose a spell with Energy cost no more than \{4\}\. You may pay \{A\}\. If you do, gain control of it/i, f: fx => { fx.play = [{ op: 'rebuttal', maxE: 4 }]; fx.manual = []; } },
  'Not So Fast': { when: /Counter an enemy spell or ability that chooses a friendly unit or gear/i, f: fx => { fx.play = [{ op: 'guard', mode: 'any' }]; fx.manual = []; } },
  'Repulse': { when: /Choose a friendly unit at a battlefield\. Counter an enemy spell or ability that chooses it and no other friendly unit/i, f: fx => { fx.play = [{ op: 'guard', mode: 'only', t: { side: 'friend', where: 'bf', kinds: ['U'], all: false, n: 1, upTo: false } }]; fx.manual = []; } },
  'Dancing Grenade': { when: /Its controller may play this spell again for \{A\}/i, f: fx => { fx.play = (fx.play || []).concat([{ op: 'grenade' }]); fx.manual = []; } },
  'Curtain Call': { when: /Choose one you haven't already chosen —\s*Draw 1\. Deal 2 to a unit at a battlefield\. Deal 3 to a unit at a base/i, f: fx => { const U = w => ({ side: 'any', where: w, kinds: ['U'], all: false, n: 1, upTo: false }); fx.vc = { kind: 'repN', costs: [{ e: 1, p: {}, any: 0 }, { e: 0, p: {}, any: 1 }, { e: 1, p: {}, any: 1 }] }; fx.play = [{ op: 'modal', pick: 1, pickX: true, modes: [{ label: 'Draw 1', ops: [{ op: 'draw', n: 1 }] }, { label: 'Deal 2 to a unit at a battlefield', ops: [{ op: 'dmg', n: 2, t: U('bf') }] }, { label: 'Deal 3 to a unit at a base', ops: [{ op: 'dmg', n: 3, t: U('base') }] }, { label: 'Give a unit at a battlefield -4 Might this turn', ops: [{ op: 'might', n: -4, t: U('bf') }] }] }]; fx.manual = []; } },
  // round 23: Equip alternative costs and Shady Spectacles
  'Blade of the Exile': { when: /\[Equip\] — \{A\} or exhaust a friendly unit/i, f: (fx, c) => { c.kw.equipCost = { e: 0, p: {}, any: 1, tap: false, discard: 0, killThis: false, xp: 0 }; c.kw.equipAlt = { e: 0, p: {}, any: 0, tap: false, discard: 0, killThis: false, xp: 0, exhFriend: {} }; fx.manual = []; } },
  'Last Rites': { when: /\[Equip\] — \{Chaos\}, Recycle 2 cards from your trash/i, f: (fx, c) => { c.kw.equipCost = { e: 0, p: { Chaos: 1 }, any: 0, tap: false, discard: 0, killThis: false, xp: 0, recTrash: { n: 2 } }; fx.manual = []; } },
  'Blade of the Ruined King': { when: /\[Equip\] — \{Order\}, Kill a friendly unit/i, f: (fx, c) => { c.kw.equipCost = { e: 0, p: { Order: 1 }, any: 0, tap: false, discard: 0, killThis: false, xp: 0, killFriend: 'U' }; fx.manual = []; } },
  'Hextech Gauntlets': { when: /This ability's Energy cost is reduced by the Might of the unit you choose/i, f: (fx, c) => { c.kw.eqMightCut = true; fx.manual = []; } },
  "Shepherd's Heirloom": { when: /\[Equip\] — Spend 1 XP/i, f: (fx, c) => { c.kw.equipCost = { e: 0, p: {}, any: 0, tap: false, discard: 0, killThis: false, xp: 1 }; fx.manual = []; } },
  'Shady Spectacles': { when: /The equipped unit becomes a copy of that unit for as long as this is attached to it/i, f: fx => { fx.statics.push({ k: 'spectacles' }); fx.manual = []; } },
  // round 22: variable extra costs and Kayle
  'Commander Ledros': { when: /you may kill any number of friendly units as an additional cost\. Reduce my cost by \{Order\} for each/i, f: fx => { fx.vc = { kind: 'killN', max: 4 }; fx.manual = []; } },
  'Kraken Hunter': { when: /you may spend any number of buffs as an additional cost\. Reduce my cost by \{Body\} for each buff/i, f: fx => { fx.vc = { kind: 'buffN', max: 2 }; fx.manual = []; } },
  'Stalking Wolf': { when: /As an additional cost to play me, kill a Bird, Cat, Dog, or Poro you control/i, f: fx => { fx.vc = { kind: 'killOne', must: true, noCut: true, tags: ['Bird', 'Cat', 'Dog', 'Poro'], ambushTo: true }; fx.manual = []; } },
  'Chronobreak': { when: /As an additional cost to play this, pay any amount of Power\. Banish that many units you control/i, f: fx => { fx.vc = { kind: 'powerX' }; fx.play = [{ op: 'chrono' }]; fx.manual = []; } },
  'Kayle, Justified': { when: /I can be \[Empowered\] up to three times/i, f: (fx, c) => { c.kw.ganking = false; fx.statics.push({ k: 'kayle' }); fx.manual = []; } },
  // round 21
  'Void Rush': { when: /Reveal the top 2 cards of your Main Deck\. You may banish one, then play it, reducing its cost by \{2\}\. Draw any you didn't banish/i, f: fx => { fx.play = [{ op: 'revealPlay', n: 2, free: 'cut2', restDraw: true }]; fx.manual = []; } },
  'Wild Claw': { when: /Look at the top 5 cards of your Main Deck\. You may banish a unit or gear from among them and play it, reducing its Energy cost by \{5\}/i, f: fx => { fx.play = [{ op: 'revealPlay', n: 5, look: true, kind: 'UG', free: 'cut5', empAfter: true }]; fx.manual = []; } },
  'Conscription': { when: /Choose an enemy unit at a battlefield with 3 \{M\} or less\. If you paid the additional cost, choose any enemy unit/i, f: fx => { fx.play = [{ op: 'conscript', t: { side: 'enemy', kinds: ['U'], where: 'bf', n: 1, maxM: 3 } }]; if (fx.addl) fx.addl.playPaid = [{ op: 'conscript', t: { side: 'enemy', kinds: ['U'], where: 'bf', n: 1 } }]; fx.manual = []; } },
  'Heedless Resurrection': { when: /Play a unit from your trash that costs no more Energy and no more Power than the killed unit/i, f: fx => { fx.play = [{ op: 'heedless' }]; fx.manual = []; } },
  'Square Up': { when: /\[Repeat\] — Discard 1.*Give a unit \[Assault 4\] this turn/i, f: (fx, c) => { c.kw.repeat = { e: 0, p: {}, any: 0, discard: 1 }; fx.play = [{ op: 'grant', k: 'assault', n: 4, t: { side: 'any', kinds: ['U'], where: 'any', n: 1 } }]; fx.manual = []; } },
  'Cursed Sarcophagus': { when: /When you play this, banish all units from your trash\. \{T\}: Play a unit banished with this/i, f: fx => { fx.play = [{ op: 'sarcBan' }]; if (fx.abilities[0]) { fx.abilities[0].ops = [{ op: 'sarcPlay' }]; fx.abilities[0].manual = []; } fx.manual = []; } },
  // round 20
  'Undying Legion': { when: /You may play me from your trash for \{3\}\{Fury\}/i, f: fx => { fx.statics.push({ k: 'trashLegion', cost: { e: 3, p: { Fury: 1 }, any: 0 } }); fx.manual = []; } },
  'Forgotten Relic': { when: /When you play this or at the start of your Beginning Phase, \[Burn 1\]\. When you burn a unit this way/i, f: fx => { fx.play = [{ op: 'relic' }]; fx.begin = [{ op: 'relic' }]; fx.manual = []; } },
  'Veiled Temple': { when: /When you conquer here, you may ready a friendly gear\. If it's an Equipment, you may detach it/i, f: fx => { fx.conquer = [{ op: 'veiled' }]; fx.manual = []; } },
  'Piltovan Forge': { when: /the first friendly gear activated ability played each turn costs \{1\} less/i, f: fx => { fx.statics.push({ k: 'pForge' }); fx.manual = []; } },
  'Risen Altar': { when: /\[Empower\] costs of your units here cost \{1\} or \{A\} less/i, f: fx => { fx.statics.push({ k: 'risenAltar' }); fx.manual = []; } },
  'Dragon Roost': { when: /Any player may pay \{A\}\{A\} as an additional cost to play a Dragon/i, f: fx => { fx.statics.push({ k: 'roost' }); fx.manual = []; } },
  'Tail-Cloaked Matriarch': { when: /When I become \[Empowered\], you may choose a unit in your trash with Energy cost no more than \{3\}/i, f: fx => { fx.becomeEmp = [{ op: 'freePlay', from: 'trash', kind: 'U', maxE: 3, maxP: 1, free: 'all', may: true, dest: 'base' }]; fx.manual = []; } },
  'Kharox': { when: /When I become \[Empowered\], choose an opponent\. They \[Burn 3\]/i, f: fx => { fx.becomeEmp = [{ op: 'kharox' }]; fx.manual = []; } },
  'Dame the Despoiler': { when: /When I attack or defend, choose a unit here\. Increase my Might to its Might this turn/i, f: fx => { fx.empTrig = { attack: [{ op: 'dame' }], defend: [{ op: 'dame' }] }; fx.manual = []; } },
  'Relentless Pursuit': { when: /Move a friendly unit\. You may attach up to one Equipment with the same controller to it/i, f: fx => { fx.play.push({ op: 'pursuit', t: { prev: true } }); fx.manual = []; } },
  'Akali, Brash': { when: /The first time I move each turn, \[Add\] \{1\}\{A\}\. The second time I move each turn, banish the top card/i, f: fx => { fx.statics.push({ k: 'akaliBrash' }); fx.manual = []; } },
  'Runeblade Anvil': { when: /When you play this or when this leaves the board, banish the top card of your Main Deck/i, f: fx => { fx.play = [{ op: 'banTop' }]; fx.death = [{ op: 'banTop' }]; fx.manual = []; } },
  // round 19
  'Heartening Soul': { when: /Friendly legends have "\{T\}: Give a unit \+3 \{M\} this turn\."/i, f: fx => { fx.play = [{ op: 'readyLegend' }]; fx.statics.push({ k: 'soulLegend' }); fx.manual = []; } },
  'Forge of the Fluft': { when: /friendly legends have "\{T\}: Attach an Equipment you control to a unit you control\."/i, f: fx => { fx.statics.push({ k: 'fluft' }); fx.manual = []; } },
  'Heimerdinger, Inventor': { when: /I have all \{T\} abilities of all friendly legends, units, and gear/i, f: fx => { fx.statics.push({ k: 'heimer' }); fx.manual = []; } },
  'Dominus': { when: /This turn, double a unit's Might and give it "\{A\}\{A\}: Ready me\."/i, f: fx => { fx.play = [{ op: 'dominus', t: { side: 'any', kinds: ['U'], where: 'any', n: 1 } }]; fx.manual = []; } },
  'Temporal Portal': { when: /Give the next spell you play this turn \[Repeat\] equal to its cost/i, f: fx => { fx.abilities = [{ cost: parseCost('{A}{T}'), ops: [{ op: 'repNext' }], manual: [], text: '{A}, {T}: Give the next spell you play this turn [Repeat] equal to its cost.' }]; fx.manual = []; } },
  'The Academy': { when: /When you hold here, give your next spell this turn \[Repeat\] equal to its base cost/i, f: fx => { fx.hold = [{ op: 'repNext' }]; fx.manual = []; } },
  'Syndra, Transcendent': { when: /While I'm in a showdown, your spells have \[Repeat\] \{2\}\{Chaos\}/i, f: (fx, c) => { c.kw.repeat = undefined; fx.statics.push({ k: 'syndraRep', cost: parseCost('{2}{Chaos}') }); fx.manual = []; } },
  'Bandle Tree': { when: /You may hide an additional card here/i, f: fx => { fx.statics.push({ k: 'hideExtra' }); fx.manual = []; } },
  'Bushwhack Trap': { when: /that player may hide an additional card here/i, f: fx => { fx.statics.push({ k: 'hideExtraGear' }); fx.manual = []; } },
  'Master Yi, Unstoppable': { when: /\[Level 3\] \[>\] I cost \{2\}\{Calm\} less/i, f: fx => { fx.statics.push({ k: 'yiLv' }); fx.manual = []; } },
  'Last Caress': { when: /The next unit you play this turn, even from face down, can be played to any battlefield/i, f: fx => { fx.play = [{ op: 'caress' }]; fx.manual = []; } },
  'Arachnoid Horror': { when: /Friendly units can be played to an occupied battlefield if an enemy unit is alone there/i, f: fx => { fx.statics.push({ k: 'arachAll' }); fx.manual = []; } },
  'Gravity Field': { when: /Opponents must pay \{1\}\{A\} to move one or more units to this battlefield/i, f: fx => { fx.statics.push({ k: 'gravity' }); fx.manual = fx.manual.filter(m => !/Opponents must pay/.test(m)); } },
  'Mageseeker Investigator': { when: /Opponents must pay \{A\} for each unit beyond the first to move multiple units to my battlefield/i, f: fx => { fx.statics.push({ k: 'investigator' }); fx.manual = []; } },
  'Seraphine, Inspiring': { when: /when you exhaust three or more friendly units at the same time, you may draw 1/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'might', n: -2, t: { side: 'enemy', kinds: ['U'], where: 'here', n: 1 } }]); fx.statics.push({ k: 'seraThree' }); fx.manual = []; } },
  "Hunters' Circle": { when: /the first unit or gear they play here on their turn costs \{1\} less/i, f: fx => { fx.statics.push({ k: 'huntCircle' }); fx.manual = []; } },
  'Decree of Focus': { when: /in combat with an enemy Fury.*being chosen by an enemy Fury spell/i, f: fx => { fx.play = [{ op: 'might', n: 4, t: { side: 'friend', kinds: ['U'], where: 'any', n: 1, decree: true } }]; fx.manual = []; } },
  'Astral Heron': { when: /When you play your first card each turn, if I'm at a battlefield, the next card you play this turn costs/i, f: fx => { fx.statics.push({ k: 'heron' }); fx.manual = []; } },
  'Fallen Feline': { when: /When you play me, name a spell\. While I'm at a battlefield, opponents can't play spells with that name/i, f: fx => { fx.play = [{ op: 'felineName' }]; fx.statics.push({ k: 'feline' }); fx.manual = []; } },
  'Mel, Newly Awakened': { when: /Your spells and abilities can't be countered\. If a spell or ability you control would give -\{M\}/i, f: fx => { fx.statics.push({ k: 'melEmp' }); fx.manual = []; } },
  'Kennen, Storm of Shuriken': { when: /When I conquer, give a spell in your trash \[Flow\] equal to its cost this turn/i, f: fx => { fx.conquer = [{ op: 'kennenFlow' }]; fx.manual = []; } },
  'Scrutinizing Scope': { when: /They guess a card type\. Reveal the top card of your Main Deck/i, f: fx => { fx.abilities = [{ cost: parseCost('{1}{T}'), ops: [{ op: 'scope' }], manual: [], text: '{1}, {T}: Choose an opponent. They guess a card type. Reveal the top card of your Main Deck. If it has that type, recycle it. Otherwise, draw it.' }]; fx.manual = []; } },
  // round 18
  'Udyr, Wildman': { when: /Spend my buff: Choose one you've not chosen this turn/i, f: fx => { fx.abilities = [{ cost: Object.assign(parseCost(''), { unbuffSelf: true }), ops: [{ op: 'udyr' }], manual: [], text: "Spend my buff: Choose one you've not chosen this turn." }]; fx.manual = []; } },
  'Crescent Guardian': { when: /If you've played a spell this turn, you may pay \{Chaos\} as an additional cost to play me/i, f: fx => { fx.addl = { opt: true, what: { k: 'pay', cost: parseCost('{Chaos}') }, cost: parseCost('{Chaos}'), ready: true, paid: [], unpaid: [], cond: 'spell' }; fx.manual = []; } },
  'Gust Monk': { when: /banish a card from any trash to give a unit \[Assault 2\] this turn/i, f: fx => { if (!fx.addl) fx.addl = { opt: true, what: { k: 'pay', cost: parseCost('{1}') }, cost: parseCost('{1}'), paid: [], unpaid: [] }; fx.addl.paid = [{ op: 'gustMonk' }]; fx.addl.partial = false; fx.manual = []; } },
  'Spirit of the Forge': { when: /give me \+\{M\} this turn equal to the Energy cost of the gear you returned/i, f: fx => { if (!fx.addl) fx.addl = { opt: true, what: { k: 'bounce', t: { side: 'friend', kinds: ['G'], where: 'any', n: 1, notSelf: true } }, paid: [], unpaid: [] }; fx.addl.paid = [{ op: 'ready', t: { self: true } }, { op: 'forgeSpirit' }]; fx.addl.partial = false; fx.manual = []; } },
  'Jayce, Hammer in Hand': { when: /When I become ready, choose one to give me this turn/i, f: (fx, c) => { c.kw.deflect = 0; c.kw.ganking = false; c.kw.assault = 0; fx.statics.push({ k: 'jayceReady' }); fx.manual = []; } },
  'Ravenbloom Prefect': { when: /When an opponent plays a gear, you may banish me to banish it/i, f: fx => { fx.statics.push({ k: 'prefect' }); fx.manual = []; } },
  'Altar of Blood': { when: /If a unit here would die during combat, its controller may pay \{A\}\{A\}\{A\}/i, f: fx => { fx.statics.push({ k: 'altarBlood' }); fx.manual = []; } },
  'Maduli the Gatekeeper': { when: /I can't be readied\. \{Chaos\}: Move me to an occupied enemy battlefield/i, f: fx => { fx.statics.push({ k: 'noReady' }); fx.abilities = [{ cost: parseCost('{Chaos}'), ops: [{ op: 'maduli' }], manual: [], text: '{Chaos}: Move me to an occupied enemy battlefield if my Might is greater than the total Might of enemy units there.' }]; fx.manual = []; } },
  'The List': { when: /As you play this, name a tag[\s\S]*named tag -2/i, f: fx => { fx.play = [{ op: 'listTag' }]; fx.abilities = [{ cost: parseCost('{T}'), ops: [{ op: 'listHit' }], manual: [], text: '{T}: Give a unit with the named tag -2 {M} this turn.' }]; fx.manual = []; } },
  'Ivern, Friend to All': { when: /As you play me, choose Bird, Cat, Dog, or Poro/i, f: fx => { fx.play = [{ op: 'ivernTag' }]; fx.conquer = (fx.conquer || []).concat([{ op: 'ivernScore' }]); fx.hold = (fx.hold || []).concat([{ op: 'ivernScore' }]); fx.manual = []; } },
  'Disposal Order': { when: /Choose up to 3 cards from opponents' trashes\. Their owners recycle them\. Draw 1/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [{ label: "Recycle up to 3 cards from opponents' trashes", ops: [{ op: 'disposal', left: 3 }] }, { label: 'Draw 1', ops: [{ op: 'draw', n: 1 }] }] }]; fx.manual = []; } },
  'Orianna, Mechanical Marvel': { when: /while I'm at a battlefield, you may pay \{1\}\{A\} less to play a gear/i, f: fx => { fx.statics.push({ k: 'oriMM' }); fx.manual = []; } },
  'Mystic Vortex': { when: /During showdowns here, cards with \[Reaction\] cost \{A\} more to play/i, f: fx => { fx.statics.push({ k: 'vortex' }); fx.manual = []; } },
  'Vex, Cheerless': { when: /While I'm in combat, friendly spells cost \{1\}\{A\} less/i, f: fx => { fx.statics.push({ k: 'vex' }); fx.manual = []; } },
  'Smoke and Mirrors': { when: /If at least one of them has \[Temporary\], move each to the other's location/i, f: fx => { fx.play = [{ op: 'smoke', t: { side: 'friend', kinds: ['U'], where: 'any', n: 2 } }, { op: 'draw', n: 1 }]; fx.manual = []; } },
  'Stealthy Pursuer': { when: /When a friendly unit moves from my location, I may be moved with it/i, f: fx => { fx.statics.push({ k: 'pursuer' }); fx.manual = []; } },
  'Hextech Anomaly': { when: /Pay any amount of \{A\} to \[Add\] that much Energy/i, f: fx => { fx.abilities = [{ cost: parseCost('{T}'), ops: [{ op: 'convert', to: 'e' }], manual: [], speed: 'reaction', text: '{T}: Pay any amount of {A} to [Add] that much Energy.' }]; fx.manual = []; } },
  'Ancient Henge': { when: /Pay any amount of Energy to \[Add\] that much \{A\}/i, f: fx => { fx.abilities = [{ cost: parseCost('{T}'), ops: [{ op: 'convert', to: 'any' }], manual: [], speed: 'reaction', text: '{T}: Pay any amount of Energy to [Add] that much {A}.' }]; fx.manual = []; } },
  'Sanction': { when: /Empower a unit\. Disempower it at end of turn\. Disempower a unit that's \[Empowered\]/i, f: fx => { fx.play = [{ op: 'modal', pick: 1, modes: [{ label: 'Empower a unit until end of turn', ops: [{ op: 'empTmp', t: { side: 'any', kinds: ['U'], where: 'any', n: 1, notEmp: true } }] }, { label: 'Disempower an Empowered unit until end of turn', ops: [{ op: 'disempTmp', t: { side: 'any', kinds: ['U'], where: 'any', n: 1, emp: true } }] }] }]; fx.manual = []; } },
  'Tornado Warrior': { when: /When you play me from face down, you may empower something here\. Disempower it at end of turn/i, f: fx => { fx.play = [{ op: 'mayDo', cond: 'wasFd', label: 'empower something here until end of turn?', yes: 'Empower', ops: [{ op: 'empTmp', t: { side: 'friend', kinds: ['U', 'G'], where: 'here', n: 1, notEmp: true } }] }]; fx.manual = []; } },
  'Evelynn, Entrancing': { when: /When you play me from face down on your turn, you may move an enemy unit at a different location to my battlefield/i, f: fx => { fx.play = [{ op: 'mayDo', cond: 'fdOwnTurn', label: 'move an enemy unit at a different location here?', yes: 'Move it', ops: [{ op: 'moveToHere', t: { side: 'enemy', kinds: ['U'], where: 'any', n: 1, notHere: true } }] }]; fx.manual = []; } },
  'Profiteer': { when: /you may disempower something you control to empower a legend, unit, or gear/i, f: fx => { fx.play = [{ op: 'profiteer' }]; fx.manual = []; } },
  'Jhin, Meticulous Killer': { when: /If you've spent \{4\} or more to play a spell this turn, you may play me for \{Mind\}/i, f: fx => { fx.statics.push({ k: 'jhinAlt' }); fx.manual = []; } },
  "Firelights' Hideout": { when: /When you conquer here, the next unit you play this turn has \[Accelerate\]/i, f: fx => { fx.conquer = [{ op: 'hideoutAcc' }]; fx.manual = []; } },
  // round 17
  'Twisted Fate, Gambler': { when: /reveal the top rune of your rune deck, then recycle it/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'tfRune' }]); fx.manual = []; } },
  'Red Brambleback': { when: /Your conquer effects for conquering here trigger an additional time/i, f: fx => { fx.statics.push({ k: 'cqExtraHere' }); fx.manual = []; } },
  'Blue Sentinel': { when: /Your hold effects for holding here trigger an additional time/i, f: fx => { fx.statics.push({ k: 'holdExtraHere' }); fx.hold = (fx.hold || []).concat([{ op: 'mainAdd', n: 1 }]); fx.manual = []; } },
  'Iascylla': { when: /at the start of your next Main Phase, you may move an enemy unit to this battlefield/i, f: fx => { fx.hold = (fx.hold || []).concat([{ op: 'mainLater', ops: [{ op: 'mayDo', label: 'move an enemy unit to this battlefield?', yes: 'Move one', ops: [{ op: 'moveToHere', t: { side: 'enemy', where: 'any', kinds: ['U'], n: 1, notHere: true } }] }] }]); fx.manual = []; } },
  'Bottled Constellation': { when: /kill 3 other friendly units and\/or gear to score 1 point/i, f: fx => { fx.mainStart = [{ op: 'bottled' }]; fx.manual = []; } },
  'Riven, Broken Blade': { when: /When I become exhausted, choose one that hasn't been chosen this turn/i, f: fx => { fx.exhausted = [{ op: 'rivenB' }]; fx.manual = []; } },
  "K'Sante, Dauntless": { when: /double the \[Shield\] of a unit you control here this turn/i, f: fx => { const o = [{ op: 'dblShield', t: { side: 'friend', where: 'here', kinds: ['U'], n: 1 } }]; fx.attack = (fx.attack || []).concat(o); fx.defend = (fx.defend || []).concat(JSON.parse(JSON.stringify(o))); fx.manual = []; } },
  'The Ball': { when: /When you play or move this, choose one/i, f: fx => { const m = [{ op: 'modal', pick: 1, modes: [{ label: 'Draw 1', ops: [{ op: 'draw', n: 1 }] }, { label: 'Deal 2 to enemy units here', ops: [{ op: 'dmg', n: 2, t: { side: 'enemy', where: 'here', kinds: ['U'], all: true, n: 99 } }] }] }]; fx.play = m; fx.move = JSON.parse(JSON.stringify(m)); fx.manual = []; } },
  'Kato the Arm': { when: /give another friendly unit my keywords and \+\{M\} equal to my Might/i, f: fx => { fx.move = (fx.move || []).concat([{ op: 'kato', t: { side: 'friend', where: 'any', kinds: ['U'], n: 1, notSelf: true } }]); fx.manual = []; } },
  'Hwei, Brooding Painter': { when: /based on the discarded card's type/i, f: fx => { fx.move = [{ op: 'draw', n: 1 }, { op: 'discard', n: 1 }, { op: 'hweiAfter' }]; fx.manual = []; } },
  'Atakhan': { when: /the defender must kill one of their units here/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'defKill' }]); fx.manual = fx.manual.filter(x => !/defender must kill|If you do, I cost/i.test(x)); fx.addl = null; fx.vc = { kind: 'killOne' }; } }, // round 22: kill discount
  'Glowstone': { when: /They gain control of this and recall it/i, f: fx => { const a = fx.abilities.find(x => x.cost.disemp); if (a) { a.ops = [{ op: 'giveAway' }]; a.manual = []; } fx.manual = fx.manual.filter(x => !/gain control of this/i.test(x)); } },
  'Death from Below': { when: /if it had 3 \{M\} or less, do this: You may play this from your trash for \{A\}/i, f: fx => { fx.play = [{ op: 'killDfb', t: { side: 'any', where: 'bf', kinds: ['U'], all: false, n: 1, upTo: false } }]; fx.manual = []; } },
  'Nami, Headstrong': { when: /the next time you play a unit this turn, ready it and \[Buff\] it/i, f: fx => { fx.hold = (fx.hold || []).concat([{ op: 'namiNext' }]); fx.manual = []; } },
  'Shadow Watcher': { when: /If a friendly unit died during your Beginning Phase this turn, I enter ready/i, f: fx => { fx.statics.push({ k: 'readyIf', when: 'begDied' }); fx.manual = []; } },
  'Shard of Undoing': { when: /each opponent must kill one of their units/i, f: fx => { fx.statics.push({ k: 'shard' }); fx.manual = []; } },
  'Imposing Challenger': { when: /move an enemy unit here with less Might than me to a different battlefield/i, f: fx => { fx.move = (fx.move || []).concat([{ op: 'challenge' }]); fx.manual = []; } },
  'Call to Battle': { when: /They move a unit they control to the same battlefield/i, f: fx => { fx.play = [{ op: 'moveU', t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false }, dest: 'mine' }, { op: 'callBattle' }]; fx.manual = []; } },
  'Alpha Wildclaw': { when: /Your units here with less Might than me can't be chosen by enemy spells and abilities/i, f: fx => { fx.statics.push({ k: 'wildclaw' }); fx.manual = []; } },
  'Akali, Silent': { when: /I can't be chosen by enemy spells and abilities unless I'm in combat/i, f: fx => { fx.statics.push({ k: 'untargetNoCombat' }); fx.manual = []; } },
  'Zero Point Inflection': { when: /When you play a card, draw 2/i, f: fx => { fx.statics.push({ k: 'zpi' }); fx.manual = []; } },
  'Fiora, Worthy': { when: /When a unit you control becomes \[Mighty\], you may pay \{Order\} to ready it/i, f: fx => { fx.statics.push({ k: 'fioraW' }); fx.manual = []; } },
  'Rell, Magnetic': { when: /you may play an Equipment with Energy cost no more than \{2\}, ignoring its cost/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'freePlay', from: 'hand', kind: 'G', equip: true, maxE: 2, free: 'all', may: true, attachSrc: true }]); fx.manual = []; } },
  'Transpositionist': { when: /You may play a unit with less Might than that unit had, ignoring its cost/i, f: fx => { if (fx.abilities[0]) fx.abilities[0].ops = fx.abilities[0].ops.concat([{ op: 'freePlay', from: 'hand', kind: 'U', lessM: true, free: 'all', may: true }]); fx.manual = []; } },
  // round 16
  "Zhonya's Hourglass": { when: /If a friendly unit would die, kill this instead/i, f: fx => { fx.manual = []; } },
  'Unlicensed Armory': { when: /The next time it would die this turn/i, f: fx => { if (fx.abilities[0]) { fx.abilities[0].ops = [{ op: 'armory', t: { side: 'friend', where: 'any', kinds: ['U'], n: 1 } }]; fx.abilities[0].manual = []; } fx.manual = []; } },
  'Soraka, Wanderer': { when: /instead heal it, exhaust it, and recall it/i, f: fx => { fx.statics.push({ k: 'backline' }, { k: 'sorakaSave' }); fx.manual = []; } },
  'Renata Glasc, Mastermind': { when: /Use my abilities only while I'm at a battlefield/i, f: fx => { for (const a of fx.abilities) a.restrict = "Use only while I'm at a battlefield."; fx.manual = []; } },
  'Evelynn, In Control': { when: /When I hold, if you control a facedown card here, score 1 point/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'might', n: -1, t: { side: 'enemy', where: 'here', kinds: ['U'], n: 1 } }]); fx.hold = (fx.hold || []).concat([{ op: 'score', n: 1, cond: 'fdHere' }]); fx.manual = []; } },
  'Ahri, Confident': { when: /When you reduce the Might of an enemy unit here/i, f: fx => { fx.attack = (fx.attack || []).concat([{ op: 'might', n: -1, t: { side: 'enemy', where: 'here', kinds: ['U'], n: 1 } }]); fx.statics.push({ k: 'ahriGrow' }); fx.manual = []; } },
  'Angler Wyrm': { when: /They must move a unit they control to my battlefield/i, f: fx => { if (fx.abilities[0]) { fx.abilities[0].ops = [{ op: 'angler' }]; fx.abilities[0].manual = []; } fx.manual = []; } },
  'Firebrand Raider': { when: /Units don't ready during the Awaken Phase/i, f: fx => { fx.statics.push({ k: 'noAwaken' }); fx.manual = []; } },
  'Whirlwind': { when: /each player may return a unit to its owner's hand/i, f: fx => { fx.play = [{ op: 'seatPick', sub: 'whirl' }]; fx.manual = []; } },
  "King's Edict": { when: /each other player chooses a unit you don't control/i, f: fx => { fx.play = [{ op: 'seatPick', sub: 'edict' }]; fx.manual = []; } },
  'Piltovan Guidebot': { when: /have my base Might become equal to that card's Energy cost/i, f: fx => { fx.statics.push({ k: 'guidebot' }); fx.manual = []; } },
  'Jae Medarda': { when: /When you choose me with a spell, draw 1/i, f: fx => { fx.statics.push({ k: 'jaeDraw' }); fx.manual = []; } },
  'Spirit Wheel': { when: /When you choose a friendly unit, you may pay \{1\} and exhaust this to draw 1/i, f: fx => { fx.statics.push({ k: 'spiritWheel' }); fx.manual = []; } },
  'Irelia, Fervent': { when: /When you choose or ready me, give me \+1/i, f: fx => { fx.statics.push({ k: 'ireliaF', n: 1 }); fx.manual = []; } },
  'Bedeviling Stranger': { when: /If there are 4 or more units there, you may return an enemy unit/i, f: fx => { fx.play = [{ op: 'bfPick', f: 'units4', label: 'a battlefield with 4 or more units', ops: [{ op: 'mayDo', label: 'return an enemy unit there to its owner\'s hand?', yes: 'Return one', ops: [{ op: 'bounce', t: { side: 'enemy', where: 'here', kinds: ['U'], n: 1 } }] }] }]; fx.manual = []; } },
  'Tideturner': { when: /Move me to its location and it to my original location/i, f: fx => { fx.play = [{ op: 'tideSwap' }]; fx.manual = []; } },
  'Demon Shade': { when: /Move it to an open battlefield/i, f: fx => { fx.play = [{ op: 'demonShade', t: { side: 'friend', where: 'any', kinds: ['U'], n: 1 } }]; fx.manual = []; } },
  'Hostile Takeover': { when: /Take control of an enemy unit at a battlefield/i, f: fx => { fx.play = [{ op: 'stealTurn', t: { side: 'enemy', where: 'bf', kinds: ['U'], n: 1 } }]; fx.manual = []; } },
  'Battlefield Armorer': { when: /When a friendly gear at a battlefield dies, you may pay \{1\} to return it/i, f: fx => { fx.statics.push({ k: 'armorer' }); fx.manual = []; } },
  'Altar of Memories': { when: /When a friendly unit dies, you may exhaust me to draw 1/i, f: fx => { fx.statics.push({ k: 'altar' }); fx.manual = []; } },
  'Riven, Deserter': { when: /When another friendly unit becomes exhausted, give me \+1/i, f: fx => { fx.statics.push({ k: 'rivenD' }); fx.abilities.push({ cost: { e: 0, p: {}, any: 0, tap: false, discard: 0, killThis: false, xp: 0, exhFriend: {} }, ops: [{ op: 'ready', t: { side: 'any', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false } }], manual: [], text: 'Exhaust a friendly unit: Ready a unit.', speed: '', restrict: 'Use this ability only once each turn.' }); fx.manual = []; } },
  // round 15
  'Fizz, Trickster': { when: /play a spell from your trash with Energy cost no more than \{3\}/i, f: fx => { fx.play = [{ op: 'trashCast', maxE: 3 }]; fx.manual = []; } },
  'Remember the Fallen': { when: /Play up to 3 units and\/or gear from your trash/i, f: fx => { const one = { op: 'freePlay', from: 'trash', kind: 'UG', maxE: 3, maxP: 1, free: 'all', may: true }; fx.play = [one, one, one]; fx.manual = []; } },
  'Meticulous Restorationist': { when: /play me from your trash for \{Order\}/i, f: fx => { fx.statics.push({ k: 'big7', cost: { e: 0, p: { Order: 1 }, any: 0 } }); fx.manual = []; } },
  'Forbidden Technique': { when: /play this from your trash for \{1\}\{Fury\}\{Fury\}/i, f: fx => { fx.statics.push({ k: 'big7', cost: { e: 1, p: { Fury: 2 }, any: 0 }, after: 'banish' }); fx.manual = []; } },
  "Pirate's Haven": { when: /When you ready a friendly unit, give it \+1/i, f: fx => { fx.statics.push({ k: 'havenM' }); fx.manual = []; } },
  'Symbol of the Solari': { when: /ends in a tie, recall ALL units/i, f: fx => { fx.statics.push({ k: 'solari' }); fx.manual = []; } },
  'Yone, Blademaster': { when: /conquer a battlefield that was uncontrolled/i, f: fx => { fx.conquer = (fx.conquer || []).concat([{ op: 'dmg', n: 0, nx: { might: true }, t: { side: 'enemy', where: 'base', kinds: ['U'], n: 1 }, cond: 'wasOpen' }]); fx.manual = []; } },
  'Demacian Standard': { when: /When one or more friendly units attack here/i, f: fx => { fx.statics.push({ k: 'standard' }); fx.manual = [];
    delete fx.bfHold; fx.gearHold = [{ op: 'mayDo', label: "Return Demacian Standard to its owner's hand?", yes: 'Return it', ops: [{ op: 'bounce', t: { self: true } }] }]; } }, // Dec 12: its hold trigger is the gear's own
  'Detonation Amplifier': { when: /kill another friendly unit or gear to draw 1/i, f: fx => { fx.play = [{ op: 'mayDo', label: 'kill another friendly unit or gear to draw 1?', yes: 'Kill and draw', ops: [{ op: 'kill', t: { side: 'friend', where: 'any', kinds: ['U', 'G'], n: 1, notSelf: true } }, { op: 'draw', n: 1 }] }]; fx.manual = []; } },
  'Noxus Saboteur': { when: /Hidden\] cards can't be revealed here/i, f: fx => { fx.statics.push({ k: 'noReveal' }); fx.manual = []; } },
  'Rengar, Pouncing': { when: /played to a battlefield you're attacking/i, f: fx => { fx.statics.push({ k: 'pounce' }); fx.manual = []; } },
  'Rengar, Trophy Hunter': { when: /Ambush\] to a battlefield where there are enemy units/i, f: fx => { fx.statics.push({ k: 'ambushEnemy' }); fx.manual = []; } },
  'Edge of Night': { when: /When you play this from face down, attach it/i, f: fx => { fx.statics.push({ k: 'fdAttach' }); fx.manual = []; } },
  'Jax, Unmatched': { when: /Your Equipment everywhere have \[Quick-Draw\]/i, f: fx => { fx.statics.push({ k: 'jaxQD' }); fx.manual = []; } },
  'Here to Help': { when: /play a unit from hand to a battlefield you control, reducing its cost by \{3\}/i, f: fx => { fx.play = [{ op: 'handPlayCut', cut: 3 }]; fx.manual = []; } },
  'Mechanical Bandit': { when: /each player reveals the top card of their Main Deck/i, f: fx => { fx.begin = [{ op: 'bandit' }]; fx.manual = []; } },
  'Teemo, Strategist': { when: /Deal 1 to that unit for each card with \[Hidden\] revealed/i, f: fx => { fx.defend = [{ op: 'teemoS' }]; fx.manual = []; } },
  'Needlessly Large Yordle': { when: /for each point you scored from holding this turn/i, f: fx => { fx.statics.push({ k: 'holdCut', dom: 'Calm' }); fx.manual = []; } },
  'Clanging Sentry': { when: /Your Mechs have \[Disarm\]/i, f: fx => { fx.statics.push({ k: 'mechDisarm' }); fx.manual = []; } },
  'Loyal Pup': { when: /When you defend at a battlefield, you may move me there/i, f: fx => { fx.statics.push({ k: 'pupMove' }); fx.manual = []; } },
  // round 14: cards that banish and play something, or play from the trash
  'Blind Fury': { when: /Each opponent reveals the top card/i, f: fx => { fx.play = [{ op: 'revealPlay', from: 'oppTop', free: 'all' }]; fx.manual = []; } },
  'Drakehound Packmaster': { when: /reveal the top card of each opponent's Main Deck/i, f: fx => { fx.play = [{ op: 'revealPlay', from: 'oppTop', free: 'all' }]; fx.manual = []; } },
  'Reinforce': { when: /reducing its cost by \{5\}/i, f: fx => { fx.play = [{ op: 'revealPlay', n: 5, look: true, kind: 'U', free: 'cut5' }]; fx.manual = []; } },
  'Promising Future': { when: /Each player looks at the top 5 cards/i, f: fx => { fx.play = [{ op: 'promising' }]; fx.manual = []; } },
  'Dazzling Aurora': { when: /until you reveal a unit and banish it/i, f: fx => { fx.end = [{ op: 'revealPlay', until: true, kind: 'U', must: true, free: 'all' }]; fx.manual = []; } },
  'Baited Hook': { when: /Might up to 1 more than the killed unit/i, f: fx => { const a = fx.abilities[0]; if (a) { a.ops.push({ op: 'revealPlay', n: 5, look: true, kind: 'U', maxKill: true, free: 'all' }); a.manual = []; } fx.manual = []; } },
  "Kai'Sa, Evolutionary": { when: /play a spell from your trash with Energy cost less than your points/i, f: fx => { fx.conquer = [{ op: 'trashCast' }]; fx.manual = []; } },
  'Undying Loyalty': { when: /Play a unit with cost no more than \{2\}/i, f: fx => { fx.play = [{ op: 'freePlay', from: 'trash', kind: 'U', maxE: 2, maxP: 1, free: 'all' }]; fx.manual = []; } },
  'Flame Chompers': { when: /When you discard me, you may pay/i, f: fx => { fx.discard = [{ op: 'mayPay', cost: { e: 0, p: { Fury: 1 }, any: 0 }, ops: [{ op: 'playThis' }] }]; fx.manual = []; } },
  'Ava Achiever': { when: /play a card with \[Hidden\] from your hand, ignoring its cost/i, f: fx => { fx.attack = [{ op: 'mayPay', cost: { e: 0, p: { Mind: 1 }, any: 0 }, ops: [{ op: 'freePlay', from: 'hand', kind: 'any', hidden: true, free: 'all', dest: 'here', may: true }] }]; fx.manual = []; } },
  'Guerilla Warfare': { when: /Return up to two cards with \[Hidden\]/i, f: fx => { fx.play = [{ op: 'trashToHand', kinds: ['U', 'G', 'S'], hidden: true }, { op: 'trashToHand', kinds: ['U', 'G', 'S'], hidden: true }, { op: 'hideFree' }]; fx.manual = []; } },
  'Super Mega Death Rocket!': { when: /return this from your trash to your hand/i, f: fx => { fx.statics.push({ k: 'rocketBack' }); fx.manual = []; } },
  'Bullet Time': { when: /Pay any amount of \{A\}/i, f: fx => { fx.play = [{ op: 'bulletTime' }]; fx.manual = []; } },
  'Immortal Phoenix': { when: /When you kill a unit with a spell, you may pay/i, f: fx => { fx.statics.push({ k: 'phoenix' }); fx.manual = []; } },
  'Gearhead': { when: /double its base Might bonus/i, f: fx => { fx.statics.push({ k: 'eqDouble' }); fx.manual = []; } },
  'Affectionate Poro': { when: /if I haven't been dealt damage this turn, draw 1/i, f: fx => { fx.statics.push({ k: 'poroDraw' }); fx.manual = []; } },
  'Prize of Progress': { when: /activated ability of a gear, give me \+1/i, f: fx => { fx.statics.push({ k: 'gearAbilM', n: 1 }); fx.manual = []; } },
  'Fretful Feline': { when: /When I become ready, give me \+2/i, f: fx => { fx.statics.push({ k: 'readyM', n: 2 }); fx.manual = []; } },
  'Dune Surfer': { when: /You ignore \[Tank\] while assigning combat damage here/i, f: fx => { fx.statics.push({ k: 'ignoreTank' }); fx.manual = []; } },
  "Kai'Sa, Rebel": { when: /While I'm in a showdown, your spells have \[Reaction\]/i, f: fx => { fx.statics.push({ k: 'sdReaction' }); unman(fx, /in a showdown/); } },
  'Perched Grimwyrm': { when: /Play me only to a battlefield you conquered this turn/i, f: fx => { fx.statics.push({ k: 'onlyConq' }); fx.manual = []; } },
};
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
  'The Papertree': { bfHold: [{ op: 'channelEach', n: 1, exh: true }] },
  'Cosmic Vista': { bfHold: [{ op: 'score', n: 1, cond: 'runeDeckEmpty' }] },
  'The Grand Plaza': { bfHold: [{ op: 'win', cond: 'units7Here' }] },
  'Vaults of Helia': { bfHold: [{ op: 'vaults' }] },
  "Reckoner's Arena": { bfHold: [{ op: 'conquerFx' }] },
  'Hallowed Tomb': { bfHold: [{ op: 'mayDo', label: 'Return your Chosen Champion from your trash to your Champion Zone?', yes: 'Return it', ops: [{ op: 'tombChamp' }], cond: 'champInTrash' }] },
  'Fortified Position': { bfDefend: [{ op: 'grant', k: 'shield', n: 2, t: FU('here') }] },
  'Durand Memorial': { bfDefend: [{ op: 'grant', k: 'tank', n: 1, cmb: true, t: FU('here'), label: 'Durand Memorial: choose a unit you control here to give Tank this combat' }] },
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
  "Ripper's Bay": { statics: [{ k: 'ripperBay' }] },
  'Marai Spire': { statics: [{ k: 'repeatCut', n: 1 }] },
  'Heisho, Shell of the World': { statics: [{ k: 'noDeflectHere' }] },
  'Abandoned Hall': { statics: [{ k: 'hallSpell' }] }, // When a player plays a spell, they may give a unit they control here +1 might this turn // "When a unit here is returned to a player's hand, that player may pay {1} to channel 1 rune exhausted."
};
function applyBfx(c) {
  const x = BFX[c.name]; if (!x) return;
  for (const k of ['bfConquer', 'bfHold', 'bfDefend', 'bfBegin', 'eachBegin', 'firstBegin', 'bfCombat']) if (x[k]) c.fx[k] = (c.fx[k] || []).concat(x[k]);
  if (x.bfAbil) c.fx.bfAbil = x.bfAbil;
  if (x.statics) c.fx.statics = c.fx.statics.concat(x.statics);
  c.fx.manual = c.fx.manual.filter(m => x.keep && x.keep.some(r => r.test(m)));
  c.fx.auto = !c.fx.manual.length;
}
function imgUrl(c, w) { return c && c.img ? /^(\/|https:\/\/)/.test(c.img) ? c.img : IMG + c.img + (w ? '?w=' + w + '&auto=format' : '') : ''; }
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
  else { const eq2 = t.match(/(?:^|[.)] )Equip ((?:\{[^}]+\})+)/); if (eq2) { kw.equip = true; kw.equipCost = parseCost(eq2[1]); } } // round 9: Nazuman Ntofo, Jagged Cutlass ("Equip {1}" without brackets)
  const rp = t.match(/\[Repeat\] ((?:\{[^}]+\})+)/); if (rp) kw.repeat = parseCost(rp[1]);
  const fl = t.match(/\[Flow\] ((?:\{[^}]+\})+)/); if (fl) kw.flow = parseCost(fl[1]);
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
  // gear costs: Garbage Grabber, Assembly Rig, Whirling Twirligig, Invigorating Bloom, Forgotten Signpost
  const rt = s.match(/recycle (\d+|a unit) from your trash/i); if (rt) c.recTrash = /a unit/i.test(rt[1]) ? { n: 1, kind: 'U' } : { n: +rt[1] };
  const kf = s.match(/kill a friendly (unit|gear)/i); if (kf) c.killFriend = kf[1].toLowerCase() === 'unit' ? 'U' : 'G';
  if (/exhaust a friendly \[Mighty\] unit/i.test(s)) c.exhFriend = { mighty: true };
  else if (/exhaust a unit you control/i.test(s)) c.exhFriend = {};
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
  else if ((m = ph.match(/^(two|three|four|[2-9]) (?=(?:enemy |friendly |other )*(?:units|gear)\b)/))) { f.n = NUMW[m[1]] || +m[1]; f.counted = true; ph = ph.slice(m[0].length); }
  if (/^(each|all|every)\b/.test(ph) || /^(?:the )?(?:enemy |friendly |other )*units\b/.test(ph)) { f.all = !f.counted; }
  delete f.counted;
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
  if ((m = c.match(/^gain (\d+) xp for each friendly unit$/i))) return [{ op: 'xp', n: +m[1], per: 'friendUnits' }];
  // "look at the top N cards ... reveal X from among them and draw it ... recycle the rest", folded into one token before parsing
  if ((m = c.match(/^dig (\d+) (\S+)$/))) { const f = {}; for (const part of m[2].split('/')) { const k = part.match(/^([a-z]+)(\d*)$/i); if (k) f[k[1]] = k[2] === '' ? true : +k[2]; } return [{ op: 'dig', n: +m[1], f }]; }
  if ((m = c.match(/^discard (\d+)$/))) return [{ op: 'discard', n: +m[1] }];
  if ((m = c.match(/^discard (\d+), then draw (\d+)$/))) return [{ op: 'discard', n: +m[1] }, { op: 'draw', n: +m[2] }];
  if ((m = c.match(/^deal (\d+) to (.+)$/))) { const t = T(m[2]); return t ? [{ op: 'dmg', n: +m[1], t }] : null; }
  if ((m = c.match(/^kill (.+)$/))) { const t = T(m[1]); return t ? [{ op: 'kill', t }] : null; }
  // "Give a unit [Shield 3] and [Tank] this turn", "give one of your other units here +3 {M} and [Tank] this turn" (Block, Yuumi, Vault Breaker):
  // every part goes to the same unit, so a chosen unit is picked once and each part then uses that pick
  { const PART = '(?:[+-]\\d+ \\{M\\}|\\[(?:Ganking|Tank|Assault|Shield|Deflect|Backline)(?: \\d+)?\\])';
    const mm = c.match(new RegExp('^give (.+?) (' + PART + '(?:(?:,? and |, )' + PART + ')+) this turn$'));
    if (mm) { const t = T(mm[1]); if (!t) return null;
      const parts = mm[2].split(/,? and |, /), tt = t.self ? t : { key: 'gv' };
      const ops = parts.map(x => { const k = x.match(/^([+-]\d+) \{M\}$/); if (k) return { op: 'might', n: +k[1], t: tt }; const g = x.match(/^\[(\w+)(?: (\d+))?\]$/); return { op: 'grant', k: g[1].toLowerCase(), n: +(g[2] || 1), t: tt }; });
      const say = parts.map(x => x.replace(/ \{M\}/, ' Might').replace(/[\[\]]/g, '')).join(' and ');
      return t.self ? ops : [{ op: 'pick', key: 'gv', t, label: 'Choose a unit to give ' + say }].concat(ops); } }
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
  // Bombs: "play a Bomb gear token to a battlefield", "play three Bomb gear tokens to a single battlefield"
  if ((m = c.match(/^play (a|an|one|two|three|four|\d+) bomb gear tokens? to a (?:single )?battlefield$/i)))
    return [{ op: 'bfPick', f: 'deploy', label: 'a battlefield for the Bomb', ops: [{ op: 'gearToken', name: 'Bomb', n: NUMW[m[1].toLowerCase()] || +m[1], ready: true, where: 'here' }] }];
  if ((m = c.match(/^\[?burn (\d+)\]?$/i))) return [{ op: 'mill', n: +m[1] }];
  if ((m = c.match(/^play (a|an|one|two|three|four|\d+) (ready )?\{?(\d+)\}? \{M\} ([A-Za-z' ]+?) unit tokens?(?: with \[(\w+)\])?(?: from [A-Z][a-z]+)?(?: (to your base|at your base|into your base|in your base|here|there|to (?:a|this|that) battlefield(?: you control)?))?$/)))
    return [{ op: 'token', n: NUMW[m[1]] || +m[1], ready: !!m[2], m: +m[3], name: m[4], kw: m[5] ? m[5].toLowerCase() : null, where: m[6] && /here|there|this|that/.test(m[6]) ? 'here' : 'base' }];
  if ((m = c.match(/^(?:\[add\]|add) ((?:\{[^}]+\})+)$/i))) return [{ op: 'add', cost: parseCost(m[1]) }];
  if ((m = c.match(/^(?:you )?(?:score|gain) (\d+|a) points?$/))) return [{ op: 'score', n: +m[1] || 1 }];
  if (/^counter (?:a|that|an enemy) spell$/.test(c)) return [{ op: 'counter' }];
  if ((m = c.match(/^gain (\d+) xp$/i))) return [{ op: 'xp', n: +m[1] }];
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
/* what a dig may draw: "a gear", "a unit", "a spell with Energy cost {4} or more", "a unit or gear with Energy cost no more than {3} and with Power cost no more than {A}" */
function digFilter(w) {
  let m;
  const kinds = { 'a unit': 'U', 'a gear': 'G', 'a spell': 'S', 'a unit or gear': 'UG', 'a card': 'any' };
  if (kinds[w]) return kinds[w];
  if ((m = w.match(/^a spell with Energy cost \{(\d+)\} or more$/))) return 'S/minE' + m[1];
  if ((m = w.match(/^a (unit|gear|unit or gear) with Energy cost no more than \{(\d+)\}(?: and with Power cost no more than \{A\})?$/))) return kinds['a ' + m[1]] + '/maxE' + m[2] + (/Power cost/.test(w) ? '/maxP1' : '');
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
    // Detonate, An Offer You Can't Refuse: "Kill a gear. Its controller draws 2 / plays a Gold gear token exhausted."
    const icm = low.match(/^its controller (?:draws (\d+)|plays a gold gear token exhausted)[.!]?$/);
    if (icm && ops.length && ops[ops.length - 1].op === 'kill') { if (icm[1]) ops[ops.length - 1].ctlDraw = +icm[1]; else ops[ops.length - 1].ctlGold = 1; continue; }
    // Poppy, Paragon: "if an opponent's score is within 3 points of the Victory Score, X"
    const onr = low.match(/^if an opponent's score is within (\d+) points of the victory score, (.+?)[.!]?$/i);
    if (onr) { const r = parseOps(onr[2].charAt(0).toUpperCase() + onr[2].slice(1) + '.'); if (!r.manual.length && r.ops.length) { ops.push(...r.ops.map(o => Object.assign(o, { cond: 'oppNear' + onr[1] }))); continue; } }
    // Resource Extractor: "if you control this battlefield, X"
    const ych = low.match(/^if you control this battlefield, (.+?)[.!]?$/);
    if (ych) { const r = parseOps(ych[1].charAt(0).toUpperCase() + ych[1].slice(1) + '.'); if (!r.manual.length && r.ops.length) { ops.push(...r.ops.map(o => Object.assign(o, { cond: 'ctrlHere' }))); continue; } }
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
  // "Look at the top N cards of your Main Deck. You may reveal a gear from among them and draw it. Recycle the rest." -> one effect
  body = body.replace(/\b([Ll])ook at the top (\d+) cards of your Main Deck\. You may reveal (?:from among them )?(.+?) (?:from among them )?and draw it\. (?:Then )?[Rr]ecycle the rest\.(?: Then if you revealed a Bird, Cat, Dog, or Poro, do this: \[Buff\] a friendly unit\.(?: \([^()]*\))?)?/g, (x, L, n, what) => {
    const f = digFilter(what); if (!f) return x;
    return `${L === 'L' ? 'Dig' : 'dig'} ${n} ${f}${/Bird, Cat, Dog, or Poro/.test(x) ? '/pet' : ''}.`;
  }).replace(/\b([Ll])ook at the top (\d+) cards of your Main Deck\. (?:Put 1 into your hand and recycle the rest|Draw one and recycle the other)\./g, (x, L, n) => `${L === 'L' ? 'Dig' : 'dig'} ${n} any/must.`)
    .replace(/\b([Ll])ook at the top (\d+) cards of your Main Deck\. You may choose a card from among them and draw it\. Put the rest into your trash\./g, (x, L, n) => `${L === 'L' ? 'Dig' : 'dig'} ${n} any/trash.`);
  // Counter Strike, Highlander, Tactical Retreat: a one-time shield on a chosen unit for this turn
  body = body.replace(/Choose (an? (?:friendly |enemy )?unit)\. The next time that unit would be dealt damage this turn, prevent it\./i, 'PREVENTNEXT: $1.')
    .replace(/Choose (an? (?:friendly |enemy )?unit)\. The next time it would die this turn, heal it, exhaust it, and recall it instead\./i, 'SAVENEXT: $1.')
    .replace(/Choose (an? (?:friendly |enemy )?unit)\. Prevent the next (\d+) damage that would be dealt to it this turn\./i, 'PREVENTN:$2: $1.'); // Ki Barrier
  // "When you play me, choose an opponent. They reveal their hand. ..." runs over several sentences: fold it into one handPick
  body = body.replace(/When you play me, choose an opponent\. They reveal their hand\. Choose a card from it, and they discard that card\./i, 'When you play me, HANDPICK:discard.')
    .replace(/When you play me, choose an opponent\. They reveal their hand\. Choose a card revealed this way and banish it\. When they hold, return it to their hand(?: \([^()]*\))?\s*\./i, 'When you play me, HANDPICK:banishHold.')
    .replace(/When you play me, choose an opponent\. They reveal their hand\. You may pay (\d+) XP to choose a card from their hand\. If you do, they discard that card and draw (\d+)\./i, 'When you play me, HANDPICK:discardDraw:$1:$2.');
  body = body.replace(/\[Equip\] (?:\{[^}]+\})+\s*/g, '').replace(/\[Repeat\] (?:\{[^}]+\})+\s*/g, '').replace(/\[Flow\] (?:\{[^}]+\})+\s*/g, '').trim();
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
    ['death', /^When this leaves the board, (.+)$/i],
    ['begin', /^At (?:the )?start of your Beginning Phase, (.+)$/i],
    ['end', /^At (?:the )?end of your turn, (.+)$/i],
    ['playBegin', /^When you play me or at the start of your Beginning Phase, (.+)$/i], ['playExh', /^When you play me or when I become exhausted, (.+)$/i],
    ['playScore', /^When you play me or when I score, (.+)$/i], ['moveFrom', /^When I move from a location, (.+)$/i],
    ['winCombat', /^When I win a combat, (.+)$/i], ['playConquerHere', /^When you play this or when you conquer here, (.+)$/i],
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
    [/^If an opponent's score is within (\d+) points of the Victory Score, I enter ready\.?$/i, m => ({ k: 'readyIfNear', who: 'opp', n: +m[1] })], // Leona, Zealot
    [/^If your score is not within (\d+) points of the Victory Score, I enter ready\.?$/i, m => ({ k: 'readyIfNear', who: 'meNot', n: +m[1] })], // Corrupted Dragon
    [/^If an opponent's score is within (\d+) points of the Victory Score, this costs \{(\d+)\} less\.?$/i, m => ({ k: 'cutIfNear', n: +m[1], e: +m[2] })], // Find Your Center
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
    [/^I don't deal combat damage\.?$/i, () => ({ k: 'noCombat' })],
    [/^I don't deal combat damage unless there's a friendly gear here\.?$/i, () => ({ k: 'noCombat', unless: 'gearHere' })],
    [/^I don't deal combat damage unless I'm at a battlefield with exactly one other unit you control\.?$/i, () => ({ k: 'noCombat', unless: 'oneOther' })],
    [/^Enemy units here with less Might than me don't deal combat damage\.?$/i, () => ({ k: 'smallNoCombat' })],
    [/^I can't be chosen by enemy spells and abilities\.?$/i, () => ({ k: 'untargetable' })],
    [/^Units can move here from anywhere\.?$/i, () => ({ k: 'moveAnywhere' })],
    [/^Any amount of your damage is enough to kill enemy units\.?$/i, () => ({ k: 'anyDmgKills' })],
    [/^I have \[Shield (\d+)\] while I'm at a battlefield with exactly one other unit you control\.?$/i, m => ({ k: 'pairShield', n: +m[1] })], // Disciple of Shen
    [/^While you control (\d+) or more runes, prevent all damage that enemy spells and abilities would deal to me\.?$/i, m => ({ k: 'saWard', n: +m[1] })], // Esteemed Hierophant
    [/^\[Level (\d+)\] \[>\] I have \+(\d+) \{M\}(?: and enter ready)?\.?$/i, m => ({ k: 'level', lv: +m[1], n: +m[2], ready: /enter ready/.test(m[0]) })],
    [/^\[Legion\] — I cost \{(\d+)\} less\.?$/i, m => ({ k: 'legionCost', n: +m[1] })],
    [/^Your ([A-Z][a-z]+)s' Energy costs are reduced by \{(\d+)\}, to a minimum of \{(\d+)\}\.?$/, m => ({ k: 'tagDiscount', tag: m[1], n: +m[2], min: +m[3] })], // Herald of Scales
    [/^Your token units have \+(\d+) \{M\}\.?$/i, m => ({ k: 'tokM', n: +m[1] })], // Soul Shepherd
    [/^Your token units have \[Tank\]\.?$/i, () => ({ k: 'tokTank' })], // Lillia, Protector of Dreams
    [/^When you play a token unit, give me \+(\d+) \{M\} this turn\.?$/i, m => ({ k: 'tokPlayM', n: +m[1] })],
    [/^Your tokens enter ready\.?$/i, () => ({ k: 'tokReady' })], // Renata Glasc, Industrialist
    [/^Your ([A-Z][a-z]+(?: [A-Z][a-z]+)?)s have \+(\d+) \{M\}(?: \(including me\))? ?\.?$/, m => ({ k: 'tagM', tag: m[1], n: +m[2] })], // Rumble
    [/^Your ([A-Z][a-z]+(?: [A-Z][a-z]+)?)s have \[(Weaponmaster|Tank|Assault|Shield|Deflect|Ganking)\]\.?$/, m => ({ k: 'tagKw', tag: m[1], kw: m[2].toLowerCase() })], // Azir
    [/^I have \+(\d+) \{M\} for each token unit you control\.?$/i, m => ({ k: 'perTokM', n: +m[1] })], // Illaoi
    [/^I have \+(\d+) \{M\} for each other exhausted unit you control\.?$/i, m => ({ k: 'perExhM', n: +m[1] })], // Seraphine
    [/^Once each turn, if you would play a token unit while I'm at a battlefield, you may play that token and an additional copy of it instead\.?$/i, () => ({ k: 'tokDouble' })], // Zilean
    [/^If you would play a unit token to a location while I'm at a battlefield, you may play a 3 \{M\} Mech unit token to that same location instead\.?$/i, () => ({ k: 'tokMech' })], // Heimerdinger
    [/^This costs \{(\d+)\} less if you control a ([A-Z][a-z]+)\.?$/, m => ({ k: 'selfCutTag', n: +m[1], tag: m[2] })], // Production Surge
    [/^While you control this battlefield, the first friendly non-token gear played each turn costs \{(\d+)\} less\.?$/i, m => ({ k: 'firstGearCut', n: +m[1] })], // Ornn's Forge
    [/^Abilities of friendly gear deal (\d+) Bonus Damage\.?$/i, m => ({ k: 'gearBonus', n: +m[1] })], // Ziggs, Short-Fused
    [/^While your score is within (\d+) points of the Victory Score, your Gold \[ADD\] an additional \{(\d+)\}\.?$/i, m => ({ k: 'goldExtra', within: +m[1], n: +m[2] })], // Renata Glasc
    [/^At the start of your Beginning Phase, if you have exactly 4 cards in hand and exactly 4 units at battlefields, you win the game\.?$/i, () => ({ k: 'win44' })], // Gutter Palace
    [/^You may play me to an open battlefield\.?$/i, () => ({ k: 'playOpen' })], [/^You may play me to an occupied enemy battlefield\.?$/i, () => ({ k: 'playOccEnemy' })],
    [/^Friendly units may be played to open battlefields\.?$/i, () => ({ k: 'allPlayOpen' })],
    [/^Spells with \[Flow\] you play from your trash cost \{(\d+)\} less, to a minimum of \{(\d+)\}\.?$/i, m => ({ k: 'flowDiscount', n: +m[1], min: +m[2] })], // Stargazer
  ];
  const ABIL = /^(?:\[(Reaction|Action)\](?:, \[Legion\])? (?:\[>\] )?)?((?:(?:Discard \d+|Kill this|Spend \d+ XP|Exhaust me|Disempower (?:me|this)|Recycle (?:\d+|a unit) from your trash|Kill a friendly (?:unit|gear)|Exhaust a friendly \[Mighty\] unit|Exhaust a unit you control|\{[^}]+\})(?:, | )?)+): (?:\[(Reaction|Action)\](?:, \[Legion\])? — )?(.+)$/;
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
  let skipNext = null, trigIdx = null, lastTrig = null;
  for (let s0 of sents) {
    // a by-hand sentence that only continues the trigger or ability before it ("Then recycle it.") keeps that trigger's label
    const prevIdx = trigIdx; trigIdx = null;
    const pTrig = lastTrig; lastTrig = null;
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
    let dm = s.match(/^\[Disarm(?: (\d+))?\](?: \[Ganking\])?\s*\.?$/i);
    if (dm) { fx.attack = (fx.attack || []).concat([{ op: 'might', n: -(dm[1] || 1), t: parseTarget('an enemy unit here') }]); prevAbil = false; continue; }
    // Platewyrm Egg, Tools of Empire: "If this is [Empowered], [Add] {2} / give that unit +4 {M} this turn instead."
    let ie = prevAbil && lastAbility && s.match(/^If this is \[Empowered\], (.+) instead\.$/i);
    if (ie) {
      const a0 = lastAbility.ops[0], am2 = ie[1].match(/^\[Add\] ((?:\{[^}]+\})+)$/i), mm = ie[1].match(/^give that unit \+(\d+) \{M\} this turn$/i);
      if (a0 && a0.op === 'add' && am2) { a0.empCost = parseCost(am2[1]); lastAbility.text += ' ' + s; prevAbil = false; continue; }
      if (a0 && a0.op === 'might' && mm) { a0.empN = +mm[1]; lastAbility.text += ' ' + s; prevAbil = false; continue; }
    }
    if (prevAbil && lastAbility && /^Gain \d+ XP\.$/i.test(s)) { lastAbility.ops.push({ op: 'xp', n: +s.match(/\d+/)[0] }); lastAbility.text += ' ' + s; prevAbil = false; continue; }
    // a second sentence of an ability's effect ("{1}, {T}: Return a friendly unit ... to its owner's hand. Play a Gold gear token exhausted.")
    if (prevAbil && lastAbility && !lastAbility.manual.length && !/^(?:When|At |While|If|Once|Use|\[)/.test(s)) { const r = parseOps(s); if (!r.manual.length && r.ops.length) { lastAbility.ops.push(...r.ops); lastAbility.text += ' ' + s; prevAbil = false; continue; } }
    prevAbil = false;
    // gear that may exhaust (and pay) when something happens: Titanic Shrine, Fresh Beans, Chemtech Cask, Mistfall
    const mx = s.match(/^When (you play a unit with Might greater than each other unit on the board|you play a unit during a showdown|you play a spell on an opponent's turn|you buff a friendly unit), (?:you may )?(?:pay ((?:\{[^}]+\})+) and )?exhaust (?:me|this) to (.+)$/i);
    if (mx) {
      const when = { 'you play a unit with might greater than each other unit on the board': 'playBiggest', 'you play a unit during a showdown': 'playSd', "you play a spell on an opponent's turn": 'spellOppTurn', 'you buff a friendly unit': 'buff' }[mx[1].toLowerCase()];
      const r = /^ready it\.?$/i.test(mx[3]) ? { ops: [{ op: 'readyIt' }], manual: [] } : parseOps(mx[3].charAt(0).toUpperCase() + mx[3].slice(1));
      if (when && !r.manual.length) { fx.statics.push({ k: 'mayExh', when, ops: r.ops, cost: mx[2] ? parseCost(mx[2]) : null, what: mx[3].replace(/\.$/, '') }); continue; }
    }
    // Blood Rose: "When you play a unit, you may pay {1} to gain 1 XP."
    const bp = s.match(/^When you play a unit, you may pay ((?:\{[^}]+\})+) to (.+)$/i);
    if (bp) { const gx = bp[2].match(/^gain (\d+) XP\.?$/i); const r = gx ? { ops: [{ op: 'xp', n: +gx[1] }], manual: [] } : parseOps(bp[2].charAt(0).toUpperCase() + bp[2].slice(1)); if (!r.manual.length) { fx.statics.push({ k: 'playUnitPay', cost: parseCost(bp[1]), ops: r.ops }); continue; } }
    // Sun Disc: "{T}: [Legion] — The next unit you play this turn enters ready."
    if (/^\{T\}: \[Legion\] — The next unit you play this turn enters ready\.$/.test(s)) { lastAbility = { cost: parseCost('{T}'), ops: [{ op: 'nextReady' }], manual: [], text: s, speed: '', legion: true }; fx.abilities.push(lastAbility); continue; }
    // Hextech Formula: "{T}: Empower another gear."
    if (/^\{T\}: Empower another gear\.$/.test(s)) { lastAbility = { cost: parseCost('{T}'), ops: [{ op: 'empower', t: { side: 'friend', where: 'any', kinds: ['G'], all: false, n: 1, upTo: false, notSelf: true } }], manual: [], text: s, speed: '' }; fx.abilities.push(lastAbility); continue; }
    // Honeyfruit: "[Level 6] [>] [>>] [Reaction] [>] {T}: [Add] {1}{A}." becomes the bigger tap ability while you have 6+ XP
    const hl = s0.match(/^\[Level (\d+)\] \[>\] (?:\[>>\] )?(?:\[Reaction\] \[>\] )?\{T\}: \[Add\] ((?:\{[^}]+\})+)\.$/);
    if (hl) { lastAbility = { cost: parseCost('{T}'), ops: [{ op: 'add', cost: parseCost(hl[2]) }], manual: [], text: `[Level ${hl[1]}] {T}: [Add] ${hl[2]}.`, speed: 'reaction', minXp: +hl[1] }; fx.abilities.push(lastAbility); continue; }
    // Gentle Gemdragon: "When you play me or another Dragon, ready up to 2 runes."
    const pt = s.match(/^When you play me or another ([A-Z][a-z]+), (.+)$/);
    if (pt) { const r = parseOps(pt[2]); if (!r.manual.length) { fx.play = (fx.play || []).concat(r.ops); fx.statics.push({ k: 'playTag', tag: pt[1], ops: JSON.parse(JSON.stringify(r.ops)) }); continue; } }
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
      else {
        let ok = false;
        // Jayce, Defender of Tomorrow: "[Empowered] [>] {1}, {T}: Ready 2 gear." is an ability usable only while Empowered
        const eam = em[1].match(ABIL);
        if (eam) {
          const cost = parseCost(eam[2]);
          if (cost.tap || cost.e || cost.any || Object.keys(cost.p).length) {
            const r = parseOps(eam[4].replace(KWL, '').trim());
            if (!r.manual.length) { fx.abilities.push({ cost, ops: r.ops, manual: [], text: '[Empowered] ' + em[1], speed: (eam[1] || eam[3] || speed0).toLowerCase(), empOnly: true }); ok = true; }
          }
        }
        // Nasus, Covert Informant: "[Empowered] [>] When I conquer / move ..., X."
        const et = !ok && em[1].match(/^When I (conquer|move|attack|defend|hold), (.+)$/i);
        if (et) { const r = parseOps(et[2]); if (!r.manual.length) { fx.empTrig = fx.empTrig || {}; fx.empTrig[et[1].toLowerCase()] = r.ops; ok = true; } }
        if (!ok) { fx.manual.push('While Empowered: ' + em[1]); trigIdx = [fx.manual.length - 1]; }
      }
      continue;
    }
    const st = s.replace(/\[Stun\]/g, 'stun').match(/^When you stun (an enemy unit|one or more enemy units), (.+)$/i);
    if (st) { const r = parseOps(st[2]); if (!r.manual.length) { fx[/one or more/.test(st[1]) ? 'onStunAny' : 'onStun'] = r.ops; continue; } }
    // Gangplank: "If a spell or ability that chooses me would stun me, give me -{M}, or return me to hand, give me +3 {M} this turn instead."
    const be = s.match(/^When I become \[?Empowered\]?, (.+)$/i);
    if (be) { const r = parseOps(be[1]); fx.becomeEmp = r.ops; if (r.manual.length) fx.manual.push('When Empowered: ' + r.manual.join(' ')); continue; }
    // things that happen elsewhere on the board and make something here act (tokens, Gold, readying)
    {
      const W = [
        [/^When you play a card on an opponent's turn, (.+)$/i, 'oppTurnPlay'], [/^When another non-Recruit unit you control dies, (.+)$/i, 'otherDies'],
        [/^When you spend a buff, (.+)$/i, 'spendBuff'], [/^When you play a card from face down, (.+)$/i, 'fdPlay'],
        [/^Once each turn, when an enemy unit dies while I'm at a battlefield, (.+)$/i, 'enemyDiesOnce'], [/^When you hide a card here, (.+)$/i, 'bfHide'],
        [/^When one or more enemy units die, (.+)$/i, 'enemiesDie'],
        [/^When another friendly unit dies, (.+)$/i, 'otherDiesAll'], [/^When you win a combat, (.+)$/i, 'youWin'],
      ];
      let wk = null;
      for (const [re, k] of W) { const m = s.match(re); if (!m) continue; const r = /^ready me\.?$/i.test(m[1]) ? { ops: [{ op: 'ready', t: { self: true } }], manual: [] } : parseOps(m[1].charAt(0).toUpperCase() + m[1].slice(1)); if (!r.manual.length && r.ops.length) { fx.statics.push({ k, ops: r.ops }); wk = k; } break; }
      if (wk) continue;
      // Renata Glasc, Sivir: "When you (or an ally) hold / recycle a rune, you may exhaust me to X"
      const ex = s.match(/^When you (?:or an ally )?(hold|recycle a rune), you may exhaust me to (.+)$/i);
      if (ex) { const r = parseOps(ex[2].charAt(0).toUpperCase() + ex[2].slice(1)); if (!r.manual.length && r.ops.length) { const mo = { op: 'mayExhaust', what: ex[2].replace(/\.$/, ''), ops: r.ops }; if (/hold/i.test(ex[1])) fx.youHold = (fx.youHold || []).concat([mo]); else fx.statics.push({ k: 'recycleRuneExh', ops: [mo] }); continue; } }
    }
    for (const [re, f] of STAT) { const m = s.match(re); if (m) { const st = f(m); if (st.k === 'legionCost') fx.legionCost = st.n; else fx.statics.push(st); done = true; break; } }
    if (done) continue;
    const am = s.match(ABIL);
    if (am) {
      const cost = parseCost(am[2]);
      if (cost.tap || cost.e || cost.any || Object.keys(cost.p).length || cost.killThis || cost.disemp || cost.xp) {
        const r = parseOps(am[4].replace(KWL, '').trim());
        lastAbility = { cost, ops: r.ops, manual: r.manual, text: s, speed: (am[1] || am[3] || speed0).toLowerCase() };
        fx.abilities.push(lastAbility); if (r.manual.length) { fx.manual.push('Ability: ' + r.manual.join(' ')); trigIdx = [fx.manual.length - 1]; }
        prevAbil = true;
        continue;
      }
    }
    s = s.replace(KWL, '').replace(/^[\s,—]+/, '').trim();
    if (!s || /^[.\s—,]*$/.test(s)) continue;
    // a trigger's effect that runs on into the next sentence ("When I conquer, draw 1. Play a Gold gear token exhausted.")
    if (pTrig && fx[pTrig] && !/^(?:When|At |While|If|Once|Use|\[)/.test(s)) { const r = parseOps(s); if (!r.manual.length && r.ops.length) { fx[pTrig] = fx[pTrig].concat(r.ops); lastTrig = pTrig; continue; } }
    for (const [k, re] of TRIG) {
      const m = s.match(re); if (!m) continue;
      const eff = k === 'play' ? m[2] : m[1];
      if (k === 'play' && m[1]) fx.legion = true;
      const r = k === 'death' ? parseDeath(fx, eff) : parseOps(eff);
      if (k === 'attackDefend') { fx.attack = (fx.attack || []).concat(r.ops); fx.defend = (fx.defend || []).concat(r.ops); }
      else if (k === 'playHold') { fx.play = (fx.play || []).concat(r.ops); fx.hold = (fx.hold || []).concat(r.ops); }
      else if (k === 'playAttack') { fx.play = (fx.play || []).concat(r.ops); fx.attack = (fx.attack || []).concat(JSON.parse(JSON.stringify(r.ops))); }
      else if (k === 'attackTags4') { fx.attack = (fx.attack || []).concat(r.ops.map(o => Object.assign(o, { cond: 'tags4' }))); }
      else if (k === 'playBegin') { fx.play = (fx.play || []).concat(r.ops); fx.begin = (fx.begin || []).concat(JSON.parse(JSON.stringify(r.ops))); }
      else if (k === 'playExh') { fx.play = (fx.play || []).concat(r.ops); fx.exhausted = (fx.exhausted || []).concat(JSON.parse(JSON.stringify(r.ops))); }
      else if (k === 'playScore') { fx.play = (fx.play || []).concat(r.ops); fx.conquer = (fx.conquer || []).concat(JSON.parse(JSON.stringify(r.ops))); fx.hold = (fx.hold || []).concat(JSON.parse(JSON.stringify(r.ops))); }
      else if (k === 'playConquerHere') { fx.play = (fx.play || []).concat(r.ops); fx.gearConquer = (fx.gearConquer || []).concat(JSON.parse(JSON.stringify(r.ops))); }
      else { fx[k] = (fx[k] || []).concat(r.ops); if (!r.manual.length && k !== 'death') lastTrig = k; }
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
  // Forgotten Signpost: "Move a different unit you control to the location of the unit you exhausted to pay for this ability."
  for (const a of fx.abilities) if (/to the location of the unit you exhausted/i.test(a.text)) { a.ops = [{ op: 'moveU', t: { side: 'friend', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false, notPaid: true }, dest: 'paid' }]; a.manual = []; }
  // Empower family: lines that only make sense with the card's other text, matched exactly so errata can't half-match
  const takeMan = re => { const i = fx.manual.findIndex(x => re.test(x)); if (i < 0) return false; fx.manual.splice(i, 1); return true; };
  if (takeMan(/^If I'm \[Empowered\], they have \+(\d+) \{M\} instead\.$/)) { const st = fx.statics.find(x => x.k === 'allM'); if (st) st.empN = +c.text.match(/they have \+(\d+) \{M\} instead/)[1]; } // Rage Amplifier
  if (takeMan(/^Opponents' spells cost \{1\} more\.$/)) { takeMan(/^If this is \[Empowered\], they cost \{1\}\{A\} more instead\.$/); fx.statics.push({ k: 'oppSpellTax', e: 1, empAny: 1 }); } // Helm of Suppression
  if (takeMan(/^While Empowered: Your spells cost \{1\}\{A\} less, to a minimum of \{1\}\.$/)) fx.statics.push({ k: 'empSpellCut', e: 1, any: 1, min: 1 }); // Applied Researchers
  if (takeMan(/^This costs \{(\d+)\} less if you control something that's \[Empowered\]\.$/)) fx.statics.push({ k: 'empSelfCut', n: +c.text.match(/This costs \{(\d+)\} less if you control something/)[1] }); // Shock Blast
  if (takeMan(/^If it's \[Empowered\], give it \+(\d+) \{M\} this turn instead\.$/) && fx.play && fx.play[0] && fx.play[0].op === 'might') fx.play[0].empTN = +c.text.match(/give it \+(\d+) \{M\} this turn instead/)[1]; // Guttural Roar
  if (takeMan(/^While Empowered: Your units that are \[Empowered\] have \+(\d+) \{M\} ?\.$/)) fx.statics.push({ k: 'empAllEmpM', n: +c.text.match(/\[Empowered\] have \+(\d+)/)[1] }); // Aurok General
  if (takeMan(/^When you empower something else, empower me\.$/)) fx.statics.push({ k: 'empEcho' }); // Mel, Soul's Reflection; Ambessa, Matriarch of War
  if (takeMan(/^When you banish a card you own, empower me\.$/)) fx.statics.push({ k: 'banishEmp' }); // Zed
  if (takeMan(/^When you play a card from anywhere other than your hand, empower me\.$/)) fx.statics.push({ k: 'notHandEmp' }); // Kennen
  if (takeMan(/^When a combat that I was in ends, empower me\.$/)) fx.statics.push({ k: 'combatEndEmp' }); // Mournful Witness
  if (takeMan(/^When my Might becomes (\d+) or more, empower me\.$/)) fx.statics.push({ k: 'mightEmp', n: +c.text.match(/When my Might becomes (\d+) or more/)[1] }); // Renekton
  if (takeMan(/^While Empowered: I can't be dealt damage unless I'm in combat\.$/)) fx.statics.push({ k: 'empNoDmg' }); // Ambessa, The Wolf
  if (takeMan(/^When Empowered: banish an enemy unit at a battlefield with (\d+) \{M\} or less\.$/)) fx.becomeEmp = [{ op: 'banishU', t: { side: 'enemy', where: 'bf', kinds: ['U'], all: false, n: 1, upTo: false, maxM: +c.text.match(/battlefield with (\d+) \{M\} or less/)[1] } }]; // Mel, Defiant Soul
  if (takeMan(/^On play: if you control (\d+) or more runes, choose an enemy gear\.$/) && takeMan(/^If it's \[Empowered\], disempower it\. Otherwise, kill it\.$/)) fx.play = [{ op: 'disempOrKill', minRunes: +c.text.match(/control (\d+) or more runes/)[1], t: { side: 'enemy', where: 'any', kinds: ['G'], all: false, n: 1, upTo: false } }]; // Tomb-Raider Barbara
  if (fx.manual.join('|') === "Choose a unit.|If it's [Empowered], disempower it.|Then kill it if it has 3 {M} or less.") { fx.manual = []; fx.play = [{ op: 'lacerate', n: 3, t: { side: 'any', where: 'any', kinds: ['U'], all: false, n: 1, upTo: false } }]; } // Lacerate
  if (takeMan(/^If I'm \[Empowered\], deal (\d+) instead\.$/) && fx.move && fx.move[0] && fx.move[0].op === 'dmg') fx.move[0].empN = +c.text.match(/If I'm \[Empowered\], deal (\d+) instead/)[1]; // Akali, Deadly Weapon
  if (takeMan(/^While Empowered: When I attack, kill an enemy unit here with less Might than me\.$/)) (fx.empTrig = fx.empTrig || {}).attack = [{ op: 'kill', t: { side: 'enemy', where: 'here', kinds: ['U'], all: false, n: 1, upTo: false, lessSrc: true } }]; // Ambessa, Respected and Feared
  // "Use only to play spells": resources an ability adds are kept apart and spent only on that
  for (const a of fx.abilities) if (a.restrict) {
    const r = a.restrict; let lim = null;
    if (/only to play spells/i.test(r)) lim = 'spell';
    else if (/only to play gear or use gear abilities/i.test(r)) lim = 'gear';
    else if (/only to play units or gear/i.test(r)) lim = 'unitgear';
    else if (/only to play units or activated abilities of units/i.test(r)) lim = 'unit';
    if (lim) for (const o of a.ops) if (o.op === 'add') o.lim = lim;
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
function encodeDeckCode(main, side, champ, legends) {
  legends = legends || [];
  const parse = code => { const m = code.match(/^([A-Z0-9]+)-((?:R|SP)?\d+)([a-z*]?)$/); return m && { set: m[1], num: m[2], v: m[3] }; };
  const all = [...main, ...side, ...legends.map(code => ({ code, count: 1 }))];
  if (all.some(c => !parse(c.code) || !(parse(c.code).set in SETS))) return null;
  const runeOrSp = all.some(c => /^(R|SP)/.test(parse(c.code).num)) || (champ && /^(R|SP)/.test(parse(champ).num));
  const special = all.some(c => /^SP/.test(parse(c.code).num));
  const hi = main.some(c => c.count > 12) || side.some(c => c.count > 3);
  const ver = legends.length ? 6 : hi || special ? 5 : runeOrSp ? 4 : 3, flagged = runeOrSp; // round 28: version 6 carries Neeko's legends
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
  if (ver >= 6) { out.push(...varint(legends.length)); for (const code of legends) { const p = parse(code); out.push(SETS[p.set], VARS[p.v], ...numBytes(p.num)); } }
  return b32enc(out);
}

/* ------------------------------------------------------------ deck model
   deck = {name, legend, champ, main:[idx...], runes:[idx...], bfs:[idx...], side:[idx...]} */
function deckFromEntries(entries, champCode, name) {
  const d = { name: name || '', legend: -1, champ: -1, main: [], runes: [], bfs: [], side: [], extra: [], unknown: [] };
  for (const e of entries) {
    const idx = e.idx !== undefined ? e.idx : (e.code ? (CODES[e.code] ?? CODES[e.code.replace(/s$/, '*')] ?? -1) : findCard(e.name));
    if (idx < 0 || idx === undefined) { d.unknown.push(e.name || e.code); continue; }
    const c = CARDS[idx];
    for (let k = 0; k < e.count; k++) {
      if (e.section === 'side') d.side.push(idx);
      else if (c.type === 'L') { if (d.legend < 0) d.legend = idx; else if (!d.extra.includes(idx)) d.extra.push(idx); } // round 28: more legends are Neeko's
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
    const d = deckFromEntries([...r.main.map(c => ({ code: c.code, count: c.count })), ...r.side.map(c => ({ code: c.code, count: c.count, section: 'side' }))], r.champ, name);
    for (const code of r.legends || []) { const i = CODES[code] ?? CODES[code.replace(/s$/, '*')]; if (i !== undefined && CARDS[i].type === 'L' && i !== d.legend && !d.extra.includes(i)) d.extra.push(i); } // round 28: Neeko's legends
    return d;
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
    return encodeDeckCode(main, side, d.champ >= 0 ? codeFor(d.champ) : null, (d.extra || []).map(codeFor).filter(Boolean));
  } catch (e) { return null; }
}
function exportDeckText(d) {
  const E = deckEntries(d), L = [];
  if (d.legend >= 0) L.push('Legend:', '1 ' + CARDS[d.legend].name, ...(d.extra || []).map(i => '1 ' + CARDS[i].name)); // round 28: Neeko's legends follow the first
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
  { const nk = [...d.main, ...(d.champ >= 0 ? [d.champ] : []), ...(d.side || [])].some(i => CARDS[i] && CARDS[i].name === 'Neeko, Blending In'), ex = d.extra || []; // round 28
    if (ex.length && !nk) warns.push('Extra legends only count with Neeko, Blending In in the deck.');
    if (ex.length > 3) warns.push(`Neeko allows up to 3 extra legends (this deck has ${ex.length}).`);
    if (nk && !ex.length) warns.push('Neeko, Blending In has no extra legends chosen.'); }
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
  const side = d.side || [];
  if (side.length > SIDE_MAX) warns.push(`Sideboard has ${side.length} cards (${SIDE_MAX} at most).`);
  const sideOdd = [...new Set(side.filter(i => !['U', 'S', 'G'].includes(CARDS[i].type)).map(i => CARDS[i].name))];
  if (sideOdd.length) warns.push('Only units, spells and gear go in a sideboard: ' + sideOdd.slice(0, 4).join(', '));
  if (side.length) {
    const all = {}; for (const i of [...d.main, ...(d.champ >= 0 ? [d.champ] : []), ...side]) all[CARDS[i].name] = (all[CARDS[i].name] || 0) + 1;
    const ov = Object.keys(all).filter(n => all[n] > 3 && !(cnt[n] > 3) && !/any number/i.test(CARDS[findCard(n)].text));
    if (ov.length) warns.push('More than 3 copies counting the sideboard: ' + ov.join(', '));
  }
  const banned = [...new Set([...d.main].filter(i => CARDS[i].banned).map(i => CARDS[i].name))];
  if (banned.length) warns.push('Banned: ' + banned.join(', '));
  const auto = d.main.filter(i => CARDS[i].fx.auto).length;
  return { ok: !errs.length, errs, warns, autoPct: d.main.length ? Math.round(100 * auto / d.main.length) : 0 };
}
/* Sideboarding between games of a match: swap cards between the main deck and the sideboard.
   The main deck keeps its size and the chosen champion, so the copy limits that held before still hold. */
const SIDE_MAX = 10;
function sideSwap(d, main, side) {
  const tally = arr => { const m = {}; for (const i of arr) m[i] = (m[i] || 0) + 1; return m; };
  const same = (a, b) => { const x = tally(a), y = tally(b), ks = new Set([...Object.keys(x), ...Object.keys(y)]); for (const k of ks) if ((x[k] || 0) !== (y[k] || 0)) return false; return true; };
  if (!Array.isArray(main) || !Array.isArray(side) || !main.every(Number.isInteger) || !side.every(Number.isInteger)) return { err: 'That sideboard change could not be read.' };
  if (main.length !== d.main.length) return { err: `The main deck has to stay at ${d.main.length + (d.champ >= 0 ? 1 : 0)} cards.` };
  if (!same([...main, ...side], [...d.main, ...(d.side || [])])) return { err: 'Only cards from this deck and its sideboard can be swapped.' };
  return { deck: Object.assign({}, d, { main: main.slice(), side: side.slice() }) };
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
  parseCard, parseOps, decodeDeckCode, encodeDeckCode, importDeck, exportDeckCode, exportDeckText, validateDeck, buildStarter, deckEntries, sideSwap, SIDE_MAX };
/*__EXPORTS__*/
Object.assign(API, { opponents, allies, isEnemy, nextSeat, teamScore, sameLocation });
if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RB = API;
})(typeof window !== 'undefined' ? window : globalThis);
