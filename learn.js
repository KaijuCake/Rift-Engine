/* Rift Engine: How to play. An optional guide (never opens by itself), a keyword glossary, and optional
   coach tips for practice games. app.js renders it through window.RiftLearn. */
(function () {
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const E = n => `<span class="en">${n}</span>`;
const R = d => `<span class="rn" style="--d:var(--${d})" title="${d}"></span>`;
const ANY = '<span class="rn any" title="any power"></span>';
const M = '<span class="gm" title="might">◆</span>';
const K = k => `<button class="kwl" data-act="kwtip" data-k="${esc(k)}">${esc(k)}</button>`;

/* Each chapter: a three-line "In short", the main text in short pieces, and optional "More detail" sections. */
const CH = [
  { id: 'goal', t: 'What you’re trying to do', min: 1,
    sum: ['Be the first to 8 points (11 in 2v2).', 'You score by taking battlefields and keeping them.', 'Units fight over battlefields. Spells and gear help them.'],
    body: `<p>Riftbound is a fight over a few <b>battlefields</b> that sit on the centre line of the table. Each player sends <b>units</b> there to take control.</p>
      <div class="lrn-two"><div class="lrn-box"><b>Conquer: +1</b><p>On your turn, take control of a battlefield you didn’t control. You score right away.</p></div>
      <div class="lrn-box"><b>Hold: +1</b><p>Start your turn still controlling a battlefield with your units on it. You score again.</p></div></div>
      <p>So a battlefield is worth a point when you take it, and another point every turn you keep it. Games usually come down to who holds more battlefields for longer.</p>`,
    more: [['How many battlefields are there?', `<p>Each player brings battlefields, and one of each player’s goes on the table. A 1v1 game has 2. A 3-player game has 3. In a 4-player game or 2v2, the player who goes first removes theirs, so there are 3.</p>`],
      ['Is there any other way to win?', `<p>No, points are the only way. The two edge cases are the <b>final point rule</b> and <b>burn out</b>, both covered in Scoring and winning.</p>`]] },

  { id: 'deck', t: 'What’s in a deck', min: 2,
    sum: ['A legend, a chosen champion, a 40-card main deck, 12 runes and battlefields.', 'Your legend picks your two colours, called domains.', 'Every card in the deck has to fit those two domains.'],
    body: `<ul class="lrn-list">
      <li><b>Legend:</b> your leader. It sits in its own spot all game, sets your domains, and often has an ability you can use.</li>
      <li><b>Chosen champion:</b> a champion unit that matches your legend. It starts beside your legend, and you can play it any time as if it were in your hand.</li>
      <li><b>Main deck:</b> 40 cards, counting the champion. These are units, spells and gear. At most 3 copies of a card.</li>
      <li><b>Rune deck:</b> 12 runes in your legend’s domains. Runes pay for everything.</li>
      <li><b>Battlefields:</b> you bring a few, and one of them is used each game.</li></ul>
      <p>The six domains are ${['Fury', 'Calm', 'Mind', 'Body', 'Chaos', 'Order'].map(d => `${R(d)} ${d}`).join(', ')}.</p>`,
    more: [['Where do I get a deck here?', `<p>On the <b>Decks</b> tab you can paste a deck code or a text list from a deck site, or press <b>Build starter</b> to get a legal deck for any legend in one tap. On the setup screen, every seat can also use an auto-built starter.</p>`],
      ['What is a signature card?', `<p>Some cards belong to one champion. They can only go in a deck whose legend is that champion. The deck checker on the Decks tab tells you if a list breaks a rule.</p>`]] },

  { id: 'setup', t: 'Starting a game', min: 1,
    sum: ['Roll for who goes first. The high roll chooses.', 'Draw 4 cards, then send back up to 2 you don’t want.', 'Whoever goes last gets 1 extra rune on their first turn.'],
    body: `<ol class="lrn-steps"><li><b>Roll:</b> every player rolls a 20-sided die. The highest roll picks who goes first.</li>
      <li><b>Battlefields:</b> each player’s battlefield goes on the centre line. You can turn on “Each player picks their battlefield” on the setup screen to choose instead of getting one at random.</li>
      <li><b>Draw 4.</b></li>
      <li><b>Mulligan:</b> tap up to 2 cards you don’t want and confirm. You draw that many new cards, and the old ones go to the bottom of your deck.</li></ol>
      <p>Going first is a head start, so the last player in turn order channels 1 extra rune on their first turn to even it out.</p>`,
    more: [['What should I mulligan?', `<p>Send back expensive cards you can’t play for several turns. Keep cards that cost 1 to 3, especially units, so you have something to do early.</p>`],
      ['Anything different with more players?', `<p>In 3- and 4-player games the first player also skips their first draw.</p>`]] },

  { id: 'turn', t: 'A turn, step by step', min: 2,
    sum: ['The table runs the start and end of your turn for you.', 'Your part is the main phase: play cards, move units, use abilities.', 'Press End turn when you’re done.'],
    body: `<div class="lrn-flow">${[['Awaken', 'Ready everything of yours'], ['Beginning', 'Score your holds'], ['Channel', 'Put 2 runes into play'], ['Draw', 'Draw 1 card'], ['Main', 'Your actions'], ['End', 'Damage and pool clear']].map(([a, b], i) => `<div class="${i === 4 ? 'on' : ''}"><b>${a}</b><small>${b}</small></div>`).join('')}</div>
      <p>Everything except <b>Main</b> happens on its own. In your main phase you can do these in any order, as many times as you can pay for:</p>
      <ul class="lrn-list"><li>Play a card from your hand, or your champion.</li><li>Move units.</li><li>Use abilities on your legend, units or gear.</li></ul>
      <p>When you have nothing else to do, press <b>End turn</b>.</p>`,
    more: [['What clears at the end of a turn?', `<p>Damage on every unit, “this turn” changes to might, stuns, and any energy or power left in your pool.</p>`],
      ['What does Awaken ready?', `<p>Your exhausted runes, units, gear and legend all stand back up, so you can use them again.</p>`],
      ['When do Temporary units go away?', `<p>A ${K('Temporary')} unit dies at the start of its controller’s Beginning phase, before scoring.</p>`]] },

  { id: 'runes', t: 'Runes: paying for cards', min: 2,
    sum: ['A card costs energy (the number) and sometimes power (the coloured dots).', 'Exhaust a rune for 1 energy. Recycle a rune for 1 power of its colour.', 'The table pays for you. You only choose what to play.'],
    body: `<div class="lrn-cost"><span>Cost ${E(3)} + ${R('Fury')}</span><small>3 energy and 1 Fury power</small></div>
      <p>Each rune can be used two ways:</p>
      <div class="lrn-two"><div class="lrn-box"><b>Exhaust it: 1 energy</b><p>The rune turns sideways and stands back up at the start of your next turn.</p></div>
      <div class="lrn-box"><b>Recycle it: 1 power</b><p>The rune goes to the bottom of your rune deck. It’s gone until you channel it again.</p></div></div>
      <p>A rune you recycle can still be exhausted for energy in the same payment, so one rune can give both.</p>
      <p>When you tap a card, every way to play it shows its cost, like “2 exhaust, recycle Fury”. Pick one and the table pays. You get 2 more runes each turn, up to 12.</p>`,
    more: [['What is the pool?', `<p>Tap one of your runes to exhaust or recycle it on purpose, ahead of a payment. That energy or power waits in your <b>pool</b>, and the next cost is paid from the pool first. The pool empties at the end of the turn. You only need this for card text the table leaves to you.</p>`],
      ['What does a grey or rainbow dot mean?', `<p>${ANY} means power of any colour.</p>`],
      ['Why not recycle all the time?', `<p>Every recycled rune leaves play, so next turn you have fewer runes to exhaust. The table keeps as many runes ready as it can and recycles the colours you need least.</p>`]] },

  { id: 'cards', t: 'Playing cards', min: 3,
    sum: ['Units go to your base and come in exhausted, so they usually move next turn.', 'Spells do their thing, then go to the trash.', 'A card’s timing word says when you can play it.'],
    body: `<ul class="lrn-list"><li><b>Units</b> have might (${M}). Play them to your base, or to a battlefield you already control. They enter exhausted. ${K('Accelerate')} lets you pay extra so one enters ready.</li>
      <li><b>Spells</b> resolve and go to your trash.</li>
      <li><b>Gear</b> stays in play at your base. Gear with ${K('Equip')} can attach to a unit and make it stronger.</li></ul>
      <p><b>Timing:</b></p>
      <ul class="lrn-list"><li>No timing word: only on your turn, when nothing else is going on.</li>
      <li>${K('Action')}: on your turn, or during a showdown.</li>
      <li>${K('Reaction')}: any time, even in answer to another card before it resolves.</li></ul>
      <p><b>On this table:</b> tap a card to read it and see every way to play it, or drag it from your hand onto your base or a battlefield.</p>`,
    more: [['What happens when someone plays a spell?', `<p>The other players get a chance to answer with a Reaction. The bar says “Respond to …? Reactions only”. Answers stack up, and the last card played resolves first. Press <b>Pass</b> to let it resolve. The setup option “Skip response windows when I have nothing to play” passes for you when you couldn’t answer anyway.</p>`],
      ['What is a hidden card?', `<p>A card with ${K('Hidden')} can be played face down at a battlefield you control for ${ANY}. From your next turn on, you can reveal it and play it for free as a Reaction. Opponents can see that something is there, but not what.</p>`],
      ['What do Legion, Repeat and Show off mean?', `<p>They’re extra rules printed on some cards. ${K('Legion')} gives a bonus if you already played a card this turn. ${K('Repeat')} lets you pay more to do a spell twice. ${K('Show Off')} lets you reveal or pick another card for a bonus. The glossary has every keyword.</p>`],
      ['How do the legend and champion work?', `<p>Tap your legend to see its abilities. Some cost energy, some ask you to exhaust it. Your champion sits next to the legend and can be played like a card in your hand.</p>`]] },

  { id: 'move', t: 'Moving and battlefields', min: 2,
    sum: ['A ready unit can move from your base to a battlefield, or back. Moving exhausts it.', 'Moving to an empty battlefield lets you take it.', 'Moving where enemy units are starts a fight.'],
    body: `<p><b>Standard move:</b> a ready unit can move from your base to a battlefield, or from a battlefield back to base. Moving exhausts it. You can move several units together, and they arrive at the same time.</p>
      <p>Where you move decides what happens:</p>
      <ul class="lrn-list"><li><b>A battlefield nobody holds, or an enemy holds with no units there:</b> a short showdown gives opponents a chance to answer, then you conquer it.</li>
      <li><b>A battlefield with enemy units:</b> a showdown, then combat.</li>
      <li><b>A battlefield you already control:</b> you just move in.</li></ul>
      <p><b>On this table:</b> tap a unit and choose “Move to …”, drag it, or press <b>Move units</b>, tap several, then tap where they go.</p>`,
    more: [['Can a unit move from one battlefield to another?', `<p>Only with ${K('Ganking')}. Without it, it has to go back to base first.</p>`],
      ['Do I lose a battlefield if my units leave?', `<p>You keep control until someone else conquers it, but you only score a <b>hold</b> if your units are still there at the start of your turn.</p>`]] },

  { id: 'combat', t: 'Showdowns and combat', min: 3,
    sum: ['Before a fight, players take turns playing Actions and Reactions, or pass.', 'Then each side deals damage equal to its total might.', 'A unit dies when its damage reaches its might.'],
    body: `<p><b>Showdown:</b> starting with the player who moved in, players take turns. On your turn in a showdown you can play an Action or Reaction, use an ability, or press <b>Pass</b>. When everyone passes in a row, the showdown ends.</p>
      <p><b>Combat</b> follows if both sides still have units there:</p>
      <ol class="lrn-steps"><li>Each side adds up its might. ${K('Assault')} adds might while attacking, ${K('Shield')} while defending.</li>
      <li>Each side deals that much damage to the other side’s units.</li>
      <li>Any unit whose damage is at least its might dies.</li></ol>
      <div class="lrn-ex"><b>Example:</b> your 3 ${M} and 2 ${M} units attack a 4 ${M} unit. You deal 5, so it dies. It deals 4 back, and its owner chooses where: kill your 3 and put 1 on your 2, or kill your 2 and put 2 on your 3.</div>
      <p><b>After combat:</b> if only the attackers are left, they conquer. If only the defenders are left, they keep it. If both sides have units left, the attackers go back to base.</p>`,
    more: [['Who decides where damage goes?', `<p>The player dealing it. You tap units in order, and each one has to get lethal damage before the next gets any. ${K('Tank')} units must be hit first and ${K('Backline')} units last. <b>Auto-assign</b> does it for you.</p>`],
      ['What does stun do?', `<p>A stunned unit deals no combat damage this turn.</p>`],
      ['Does damage stay on a unit?', `<p>No. All damage clears at the end of the turn.</p>`]] },

  { id: 'score', t: 'Scoring and winning', min: 2,
    sum: ['Each battlefield can score you once per turn, by conquering or holding.', 'Your winning point can’t come from a conquer unless you scored every battlefield that turn.', 'Running out of cards gives an opponent a point.'],
    body: `<p><b>Conquer</b> scores when you take a battlefield on your turn. <b>Hold</b> scores at the start of your turn for each battlefield you control with units on it. Either way, a battlefield scores you at most once a turn.</p>
      <p><b>Final point rule:</b> if conquering would give you your winning point, it only counts when you’ve scored every battlefield this turn. Otherwise you draw a card instead. Holding can always win.</p>
      <p><b>Burn out:</b> if you have to draw from an empty deck, your trash is shuffled back into your deck and the opponent with the most points scores 1.</p>`,
    more: [['What does that mean in practice?', `<p>At 7 points in a 1v1, you can win at the start of your next turn by holding, or this turn by conquering, as long as you take or already scored both battlefields this turn.</p>`],
      ['How do you win with more players?', `<p>You need at least the target score and more than every other player or team. In 2v2 the team shares one score and needs 11.</p>`]] },

  { id: 'table', t: 'Using this table', min: 3,
    sum: ['Tap anything to see what it is and what you can do with it.', 'The bar at the bottom says what’s happening and holds your buttons.', 'Hint, Undo and Autopilot are there whenever you’re stuck.'],
    body: `<ul class="lrn-list"><li><b>Layout:</b> opponents at the top, battlefields across the middle, you at the bottom. Your row has your score, runes, legend and champion, base, deck and trash, then your hand.</li>
      <li><b>Turn bar</b> (top): whose turn it is, the turn timer, <b>Plays</b> for recent plays, and the opponent’s <b>Trash</b>.</li>
      <li><b>Bottom bar:</b> what the game is waiting for, and the buttons for it, like <b>End turn</b>, <b>Pass</b> or <b>Confirm</b>.</li>
      <li><b>Cancel</b> backs out of a choice before anything is paid.</li></ul>
      <p>Buttons you’ll use most:</p>
      <ul class="lrn-list"><li><b>Hint:</b> suggests a good next move.</li><li><b>Undo:</b> takes back your last action. Online, after 2 in a row the others are asked to allow it.</li>
      <li><b>Autopilot:</b> the bot plays for you until you turn it off.</li><li><b>Log:</b> everything that happened, in order.</li></ul>`,
    more: [['What if a card says “Resolve by hand”?', `<p>About a quarter of cards resolve fully on their own, and most of the rest partly. When a part isn’t automated, the log flags it with ✋. Use <b>Hand tools</b> (on the card, or the <b>Tools</b> button) to adjust damage, might, score, runes and so on. Every change is logged.</p>`],
      ['Can I turn off animations or sound?', `<p>Yes, under <b>Tools</b>: card images, sound effects and animations each have a switch.</p>`],
      ['What are the coloured outlines?', `<p>Cards you can use right now glow. During a choice, the cards you can pick are highlighted.</p>`]] },

  { id: 'modes', t: 'Other ways to play', min: 2,
    sum: ['Vs bot, same device, watch bots, or an online room with friends.', '3- and 4-player free-for-all and 2v2 work the same way, with small changes.', 'Online rooms use a 5-letter code. Bots can fill empty seats.'],
    body: `<ul class="lrn-list"><li><b>Vs bot:</b> practise against the engine.</li><li><b>Same device:</b> pass and play. The screen covers your hand between turns.</li>
      <li><b>Watch bots:</b> bots play with hands face up. A good way to see the rules in action.</li>
      <li><b>Online room:</b> create a room and share the code or invite link. Up to 4 players, plus spectators and chat.</li></ul>
      <p><b>Free-for-all</b> (3 or 4 players): first to 8. <b>2v2:</b> teammates share a score and need 11.</p>`,
    more: [['What should I know about online rooms?', `<p>The host’s tab runs the game, so it has to stay open. If you leave, use <b>Rejoin room</b> on the Play screen to get your seat and hand back.</p>`],
      ['Anything special about 2v2?', `<p>You can’t score a battlefield your teammate held at the start of that turn.</p>`]] },

  { id: 'tips', t: 'Tips for your first games', min: 1,
    sum: ['Play a unit every turn early.', 'Spread out so you can hold more than one battlefield.', 'Use Hint whenever you’re unsure.'],
    body: `<ul class="lrn-list"><li><b>Use your runes every turn.</b> Unspent energy is wasted.</li>
      <li><b>Holding wins games.</b> A battlefield you keep scores every turn, so it’s often better to defend than to chase a risky attack.</li>
      <li><b>Count might before you attack.</b> Tap units to see their might right now, including bonuses.</li>
      <li><b>Keep a Reaction for their turn</b> if you can. It can swing a fight.</li>
      <li><b>Turn on tips</b> for your first games. They explain each new thing the first time it happens.</li></ul>`,
    more: [] },
];

/* Keywords: what the cards' own reminder text says, in a line each */
const KW = [
  ['Accelerate', 'You may pay extra as you play this unit to have it enter ready.'],
  ['Action', 'Play on your turn or during showdowns.'],
  ['Ambush', 'You may play this unit as a Reaction, to a battlefield where you have units.'],
  ['Assault', 'This unit has more might while it’s attacking. Assault 2 is +2.'],
  ['Backline', 'This unit must be assigned combat damage last.'],
  ['Buff', 'A +1 might bonus. A unit can only have one buff at a time.'],
  ['Deflect', 'Opponents must pay extra power to choose this with a spell or ability.'],
  ['Deploy', 'Play this only to a battlefield. When an opponent holds there, it dies.'],
  ['Empower', 'An ability that makes a card Empowered, which turns on its Empowered effects. You can use it only while the card isn’t Empowered.'],
  ['Equip', 'Pay the cost to attach this gear to a unit you control. It moves with the unit and gives it bonuses.'],
  ['Exhaust', 'Turn a card sideways to use it. It readies again at the start of your turn.'],
  ['Ganking', 'This unit can move from one battlefield straight to another.'],
  ['Hidden', 'Play face down at a battlefield you control for 1 power of any colour. From your next turn, reveal and play it for free as a Reaction.'],
  ['Hunt', 'When this unit conquers or holds, you gain XP.'],
  ['Legion', 'You get this effect if you’ve already played another card this turn.'],
  ['Level', 'Gives a bonus while you have at least that much XP.'],
  ['Mighty', 'A unit is Mighty while it has 5 or more might.'],
  ['Predict', 'Look at the top card of your main deck. You may recycle it.'],
  ['Quick-Draw', 'This has Reaction. When you play it, attach it to a unit you control.'],
  ['Reaction', 'Play any time, even before other spells and abilities resolve.'],
  ['Recycle', 'Put a card on the bottom of its deck. A recycled rune gives 1 power of its colour.'],
  ['Repeat', 'You may pay the extra cost to do this spell’s effect again.'],
  ['Shield', 'This unit has more might while it’s defending. Shield 2 is +2.'],
  ['Show Off', 'As you play this, you may reveal a matching card from your hand or pick a friendly one, for a bonus.'],
  ['Stun', 'A stunned unit deals no combat damage this turn.'],
  ['Tank', 'This unit must be assigned combat damage first.'],
  ['Temporary', 'This dies at the start of its controller’s Beginning phase, before scoring.'],
  ['Unique', 'Your deck can have only 1 card with this name.'],
  ['Vision', 'When you play this, look at the top card of your main deck. You may recycle it.'],
  ['Weaponmaster', 'When you play this unit, you may equip one of your Equipment to it for 1 power less.'],
];
const kwDef = k => (KW.find(x => x[0].toLowerCase() === String(k).toLowerCase()) || [])[1];

/* ---------------------------------------------------------------- page */
function chapterHtml(i, inSheet) {
  const c = CH[i]; if (!c) return '';
  const nav = `<div class="lrn-nav">${i > 0 ? `<button class="btn" data-act="lrn" data-i="${i - 1}"${inSheet ? ' data-in="1"' : ''}>‹ ${esc(CH[i - 1].t)}</button>` : '<span></span>'}
    ${i < CH.length - 1 ? `<button class="btn pri" data-act="lrn" data-i="${i + 1}"${inSheet ? ' data-in="1"' : ''}>Next: ${esc(CH[i + 1].t)} ›</button>` : `<button class="btn pri" data-act="${inSheet ? 'close' : 'lrnpractice'}">${inSheet ? 'Back to the game' : 'Try a practice game'}</button>`}</div>`;
  return `<article class="lrn-ch">
    <p class="lrn-kicker">Chapter ${i + 1} of ${CH.length} · about ${c.min} min</p>
    <h2 class="cn">${esc(c.t)}</h2>
    <div class="lrn-short"><b>In short</b><ul>${c.sum.map(s => `<li>${s}</li>`).join('')}</ul></div>
    <div class="lrn-body">${c.body}</div>
    ${c.more.length ? `<div class="lrn-more"><p class="lrn-mh">More detail, if you want it</p>${c.more.map(([q, a]) => `<details><summary>${esc(q)}</summary>${a}</details>`).join('')}</div>` : ''}
    ${nav}</article>`;
}
function tocHtml(cur, inSheet, done) {
  return `<ol class="lrn-toc">${CH.map((c, i) => `<li><button data-act="lrn" data-i="${i}"${inSheet ? ' data-in="1"' : ''} ${i === cur ? 'aria-current="true"' : ''}><span class="n">${done.includes(c.id) ? '✓' : i + 1}</span><span>${esc(c.t)}</span></button></li>`).join('')}</ol>`;
}
function glossaryHtml(inSheet) {
  return `<div class="lrn-gl"><h2 class="cn">Keyword glossary</h2><p class="muted">Every bracketed word you’ll see on cards, in a line each.</p>
    <input type="text" id="gsearch" placeholder="Search keywords" aria-label="Search keywords" autocomplete="off">
    <dl class="gl">${KW.map(([k, d]) => `<div data-k="${esc(k.toLowerCase())}"><dt>${esc(k)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>
    <p class="muted gl-none" hidden>No keyword matches that.</p>
    ${inSheet ? '<div class="row" style="margin-top:14px"><button class="btn" data-act="lrnhome" data-in="1">‹ All chapters</button><button class="btn" data-act="close">Close</button></div>' : ''}</div>`;
}
/* the How to play page: a home with three ways in, or one chapter, or the glossary */
function view(st) {
  const done = st.done || [];
  if (st.page === 'gloss') return `<div class="wrap lrn"><button class="btn sm" data-act="lrnhome">‹ How to play</button>${glossaryHtml(false)}</div>`;
  if (typeof st.page === 'number') return `<div class="wrap lrn"><div class="lrn-grid"><aside><button class="btn sm" data-act="lrnhome" style="margin-bottom:10px">‹ How to play</button>${tocHtml(st.page, false, done)}</aside><div>${chapterHtml(st.page, false)}</div></div></div>`;
  const next = CH.findIndex(c => !done.includes(c.id));
  return `<div class="wrap lrn">
    <h1 class="cn lrn-h">How to play</h1>
    <p class="lrn-lead">Read as much or as little as you like. Each chapter opens with a three-line summary, and the fine print is tucked away until you want it. You can also just start a game: the table handles the rules.</p>
    <div class="lrn-paths">
      <button class="lrn-path" data-act="lrnquick"><b>The 2-minute version</b><small>Everything you need for a first game, on one screen.</small></button>
      <button class="lrn-path" data-act="lrn" data-i="${next < 0 ? 0 : next}"><b>${done.length && next >= 0 ? 'Continue the guide' : 'The full guide'}</b><small>${CH.length} short chapters, about ${CH.reduce((a, c) => a + c.min, 0)} minutes in all.${done.length ? ` ${done.length} read.` : ''}</small></button>
      <button class="lrn-path" data-act="lrnpractice"><b>Practice with tips</b><small>A game against the bot that explains each new thing the first time it happens.</small></button>
    </div>
    <div class="lrn-quick" id="lrnquick" ${st.quick ? '' : 'hidden'}>${quickHtml()}</div>
    <div class="sect-h"><h2>Chapters</h2><button class="btn sm" data-act="lrngloss">Keyword glossary</button></div>
    ${tocHtml(-1, false, done)}
  </div>`;
}
function quickHtml() {
  return `<h2 class="cn">The 2-minute version</h2><ol class="lrn-steps">
    <li><b>Goal:</b> first to 8 points. Take a battlefield on your turn for 1 point, and score it again each turn you start still holding it with units there.</li>
    <li><b>Each turn</b> you get 2 more runes and draw a card. Runes pay for cards: exhaust one for 1 energy, recycle one for 1 power of its colour. The table pays for you.</li>
    <li><b>Play units</b> to your base. They arrive exhausted, so they move next turn.</li>
    <li><b>Move</b> ready units to a battlefield. Empty: you take it. Enemies there: you fight.</li>
    <li><b>Fights:</b> each side deals its total might as damage. A unit dies when its damage reaches its might. If both sides survive, the attackers go home.</li>
    <li><b>Stuck?</b> Tap any card to see what you can do, or press <b>Hint</b>.</li></ol>
    <div class="row"><button class="btn pri" data-act="lrnpractice">Try a practice game</button><button class="btn" data-act="lrn" data-i="0">Read the full guide</button></div>`;
}
/* in a game: the same guide in a sheet, so nobody has to leave the table */
function sheet(page) {
  if (page === 'gloss') return glossaryHtml(true);
  if (typeof page === 'number') return `<div class="row" style="justify-content:space-between;margin-bottom:10px"><button class="btn sm" data-act="lrnhome" data-in="1">‹ All chapters</button><button class="btn sm" data-act="close">Close</button></div>${chapterHtml(page, true)}`;
  return `<h2 class="cn">How to play</h2><p class="muted">Pick a topic. The game waits for you.</p>${tocHtml(-1, true, [])}
    <div class="row" style="margin-top:12px"><button class="btn" data-act="lrngloss" data-in="1">Keyword glossary</button><button class="btn" data-act="close">Close</button></div>`;
}
function kwSheet(k) {
  const d = kwDef(k);
  return `<h2 class="cn">${esc(k)}</h2><p>${esc(d || 'A keyword printed on some cards.')}</p><div class="row" style="margin-top:14px"><button class="btn" data-act="lrngloss" data-in="1">All keywords</button><button class="btn" data-act="close">Close</button></div>`;
}

/* ---------------------------------------------------------------- coach tips (opt-in) */
/* Each tip shows once, the first time its situation comes up while tips are on. ch = chapter to open for more. */
const TIPS = {
  first: { t: 'Who goes first?', b: 'Going first gets you on the board sooner. Going second gets you 1 extra rune on your first turn.', ch: 'setup' },
  bfpick: { t: 'Pick a battlefield', b: 'This is the battlefield you bring to the table. Tap one to read what it does.', ch: 'setup' },
  mull: { t: 'Keep or swap your opening hand', b: 'Tap up to 2 cards you don’t want, then confirm. Swap out cards that cost 5 or more. Keep cheap units.', ch: 'setup' },
  turn: { t: 'Your turn', b: 'Tap a card in your hand to see what it does and every way to play it. Units go to your base. When you’re done, press End turn.', ch: 'turn' },
  runes: { t: 'Your runes', b: 'The coloured dots by your name are your runes. They pay for cards, and the table picks which ones for you. You get 2 more each turn.', ch: 'runes' },
  move: { t: 'A unit is ready to move', b: 'Tap a ready unit at your base and choose a battlefield, or drag it there. Taking a battlefield scores 1 point.', ch: 'move' },
  prio: { t: 'You can respond', b: 'An opponent played something. You can answer with a Reaction card, or press Pass to let it happen.', ch: 'cards' },
  sd: { t: 'A showdown has started', b: 'Players take turns playing Action or Reaction cards here, or passing. When everyone passes, combat happens if both sides have units.', ch: 'combat' },
  dmg: { t: 'Assign damage', b: 'Tap enemy units in the order you want to hit them. Each needs lethal damage before the next. Not sure? Press Auto-assign.', ch: 'combat' },
  target: { t: 'Choose a target', b: 'The cards you can pick are highlighted. Tap one, then Confirm. Let the bot pick does it for you.', ch: 'cards' },
  ctrl: { t: 'You control a battlefield', b: 'If your units are still there at the start of your next turn, you hold it and score again.', ch: 'score' },
  close: { t: 'One point from winning', b: 'Your last point can’t come from conquering unless you scored every battlefield this turn. Holding at the start of your turn always counts.', ch: 'score' },
  hand: { t: 'Some text is up to you', b: 'A ✋ in the log means part of a card isn’t automated. Tap the card and open Hand tools to apply it.', ch: 'table' },
};
function tipHtml(k) {
  const x = TIPS[k]; if (!x) return '';
  const i = CH.findIndex(c => c.id === x.ch);
  return `<div class="coach" role="status"><div><b>${esc(x.t)}</b><p>${esc(x.b)}</p></div><div class="row"><button class="btn sm pri" data-act="tipok">Got it</button>${i >= 0 ? `<button class="btn sm" data-act="lrn" data-i="${i}" data-in="1">Learn more</button>` : ''}<button class="btn sm" data-act="tipsoff">Turn off tips</button></div></div>`;
}

window.RiftLearn = { CH, KW, kwDef, view, quickHtml, sheet, kwSheet, tipHtml, TIPS, chapterCount: CH.length };

/* glossary search filters in place, without a re-render */
document.addEventListener('input', e => {
  if (!e.target || e.target.id !== 'gsearch') return;
  const q = e.target.value.trim().toLowerCase(), box = e.target.closest('.lrn-gl'); let shown = 0;
  box.querySelectorAll('.gl > div').forEach(d => { const on = !q || d.dataset.k.includes(q) || d.textContent.toLowerCase().includes(q); d.hidden = !on; if (on) shown++; });
  box.querySelector('.gl-none').hidden = shown > 0;
});
})();
