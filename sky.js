/* The home page picture: one painted place (tools/homes/paint/nexus.py) at dawn, by day, at dusk and at night, chosen by the visitor's own clock.

   app.js calls RiftSky.sync() after every render and whenever a setting changes. Only the picture in use is loaded. Until it has loaded, and on
   every other page, nothing on the page changes: all the styles in sky.css hang on body.skyed. */
const RiftSky = (() => {
  const DIR = 'img/sky/', TIMES = { dawn: ['Dawn', '5 to 9 AM'], day: ['Day', '9 AM to 5 PM'], dusk: ['Dusk', '5 to 8 PM'], night: ['Night', '8 PM to 5 AM'] };
  const at = d => { const h = (d || new Date()).getHours(); return h < 5 || h >= 20 ? 'night' : h < 9 ? 'dawn' : h < 17 ? 'day' : 'dusk'; };
  let root = null, now = '', want = '', opt = { on: false, pick: 'auto', still: true }, timer = 0;
  const shape = () => innerWidth / Math.max(1, innerHeight) < .95 ? 'tall' : 'wide';
  function make() {
    root = document.createElement('div'); root.className = 'sky' + (opt.still ? ' still' : ''); root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `<div class="sky-art"></div><div class="sky-shade"></div><div class="sky-motes">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100};--t:${7 + i * 5 % 9}s;--d:${-(i * 13 % 17)}s;--z:${2 + i * 7 % 4}px"></i>`).join('')}</div>`;
    document.body.prepend(root);
  }
  const load = src => new Promise((ok, no) => { const im = new Image(); im.alt = ''; im.decoding = 'async'; im.onload = () => ok(im); im.onerror = no; im.src = src; });
  async function show(key) {
    want = key; let im; try { im = await load(DIR + key + '.webp'); } catch (e) { if (want === key) want = now; return; } // offline or missing: keep what is there
    if (want !== key || !opt.on) return;
    if (!root) make();
    const art = root.firstChild, scene = document.createElement('div'); scene.className = 'sky-scene'; im.className = 'sky-base'; scene.append(im);
    const first = !art.childElementCount; if (first) scene.classList.add('in'); art.append(scene); now = key; root.dataset.time = key.split('-')[1]; root.dataset.shape = key.split('-')[0];
    document.body.classList.add('skyed'); document.body.dataset.sky = root.dataset.time; glow(scene, key);
    if (!first) { void scene.offsetWidth; scene.classList.add('in'); const old = [...art.children].slice(0, -1); setTimeout(() => old.forEach(x => x.remove()), opt.still ? 0 : 1600); }
  }
  function glow(scene, key) { // the crystal's own light breathes over the still picture
    if (opt.still || scene.querySelector('.sky-glow')) return;
    load(DIR + key + '-glow.webp').then(g => { if (scene.isConnected && !opt.still && !scene.querySelector('.sky-glow')) { g.className = 'sky-glow'; scene.append(g); } }, () => {});
  }
  function drop() { want = now = ''; if (root) { root.remove(); root = null; } document.body.classList.remove('skyed'); delete document.body.dataset.sky; }
  function tick() {
    if (!opt.on) return; const t = opt.pick in TIMES ? opt.pick : at(), key = shape() + '-' + t;
    if (key !== want) show(key);
  }
  /* sync({ on, pick, still }): on is false away from the home page; pick is 'auto', one of TIMES or 'off'; still stops all movement */
  function sync(o) {
    opt = { on: !!o.on && o.pick !== 'off', pick: o.pick || 'auto', still: !!o.still }; clearInterval(timer); timer = 0;
    if (!opt.on) { drop(); return; }
    tick(); timer = setInterval(tick, 60000);
    if (root) { root.classList.toggle('still', opt.still); const s = root.firstChild.lastElementChild; if (opt.still) root.querySelectorAll('.sky-glow').forEach(x => x.remove()); else if (s && now) glow(s, now); }
  }
  addEventListener('resize', () => tick()); document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  return { sync, at, TIMES, get now() { return now; } };
})();
