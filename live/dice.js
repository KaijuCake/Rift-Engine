/* Orthographic 3D d20s. Rasterize the few visible faces directly into a transparent
   canvas so the roll also works without WebGL and shares no GPU state with the board. */
const RiftDice = (() => {
  const phi = (1 + Math.sqrt(5)) / 2;
  const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
  const sub = (a,b) => a.map((x,i) => x-b[i]);
  const unit = a => { const r = Math.hypot(...a); return a.map(x => x/r); };
  const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u];
  const center = (a,b,c) => a.map((x,i) => (x+b[i]+c[i])/3);
  const vertices = [], faces = [];
  for (const a of [-1,1]) for (const b of [-phi,phi]) vertices.push([0,a,b],[a,b,0],[b,0,a]);
  const edge = (i,j) => Math.abs(Math.hypot(...sub(vertices[i],vertices[j]))-2) < .001;
  // A regular icosahedron has 20 equilateral faces. Wind each outward.
  for (let i=0;i<12;i++) for (let j=i+1;j<12;j++) for (let k=j+1;k<12;k++) {
    if (!edge(i,j) || !edge(i,k) || !edge(j,k)) continue;
    const a = vertices[i], b = vertices[j], c = vertices[k], mid = center(a,b,c);
    const z = unit(mid), y = unit(sub(mid,a)), x = cross(y,z);
    const ids = dot(x,sub(b,c)) > 0 ? [i,j,k] : [i,k,j];
    faces.push({ ids, x, y, z });
  }
  // Number opposite faces in pairs summing to 21.
  const labels = [20, 2, 8, 14, 6, 17, 9, 5, 3, 10];
  for (const f of faces) {
    const opposite = faces.find(g => dot(g.z,f.z) < -.999);
    f.value = opposite.value ? 21-opposite.value : labels.shift();
  }
  // Pre-orient the mesh so the requested face is horizontal and its text upright.
  function resting(value) {
    const {x,y,z} = faces.find(f => f.value === value);
    return vertices.map(v => [dot(v,x),dot(v,y),dot(v,z)]);
  }
  // three tones of the seat's color; it arrives as a CSS variable, so ask the page what that is right now
  function paletteOf(color) {
    const v = /^var\((--[\w-]+)\)$/.exec(color), hex = v ? getComputedStyle(document.documentElement).getPropertyValue(v[1]).trim() : color;
    return RiftTheme.tones(hex);
  }
  const drop = 520, bounces = [360,195,105], settle = 1260, stagger = 83;
  const duration = count => settle + (count-1)*stagger + 100;
  function flight(t) {
    if (t < drop) return [220*(1-(t/drop)**2), 0];
    let dt = t-drop;
    for (let i=0;i<bounces.length;i++) {
      const len = bounces[i];
      if (dt < len) return [220*dt*(len-dt)/drop**2,i+1];
      dt -= len;
    }
    return [0,4];
  }
  function paint(ctx, mesh, palette, t, slot, value, lowerRow) {
    const [dark,body,light] = palette;
    const [height,impact] = flight(t);
    const left = 1-Math.min(1,t/settle);
    const dir = slot%2 ? 1 : -1;
    const spin = left**1.45 * Math.PI;
    const rx = spin*(4.4+slot*.28+value*.04), ry = spin*dir*2.7, rz = dir*spin*1.3;
    const landed = Math.min(1, Math.max(0,(t-1000)/260));
    const cx=Math.cos(rx), sx=Math.sin(rx), cy=Math.cos(ry), sy=Math.sin(ry), cz=Math.cos(rz), sz=Math.sin(rz);
    const points = mesh.map(([x,y,z]) => {
      const v = y*cx-z*sx, w = y*sx+z*cx;
      const u = x*cy+w*sy;
      return [u*cz-v*sz, u*sz+v*cz, w*cy-x*sy];
    });
    // The lower pair enter from the sides on phones, clear of the first pair.
    const dx = dir*left**2*54, dy = left**2*26;
    if (lowerRow) ctx.canvas.style.translate = (dir*height*.28)+'% 0';
    ctx.setTransform(ctx.canvas.width/320,0,0,ctx.canvas.height/480,0,0);
    ctx.clearRect(0,0,320,480);
    ctx.translate(160+dx,338-dy);
    ctx.save();
    ctx.scale(1+height*.003,.77+height*.002);
    const shadow = ctx.createRadialGradient(0,0,14,0,0,89);
    shadow.addColorStop(0,'#000e'); shadow.addColorStop(1,'#0000');
    ctx.globalAlpha = 1/(1+height*.035);
    ctx.fillStyle=shadow; ctx.fillRect(-90,-90,180,180); ctx.restore();
    const pulse = (t-drop)/310;
    if (pulse>=0 && pulse<1) {
      ctx.save(); ctx.globalAlpha = (1-pulse)**2;
      ctx.strokeStyle=light; ctx.lineWidth=4; ctx.shadowBlur=14; ctx.shadowColor=light;
      ctx.beginPath(); ctx.arc(0,0,65+76*pulse,0,2*Math.PI); ctx.stroke();
      for(let i=0;i<18;i++) {
        ctx.rotate(Math.PI/9); const r=74+(i%3+1)*24*pulse;
        ctx.fillStyle=light; ctx.fillRect(r,0,7*(1-pulse),2);
      }
      ctx.restore();
    }
    ctx.translate(0,lowerRow ? -height*.38 : -height);
    const scale = 39*(1+height*.0015);
    ctx.scale(scale,scale);
    ctx.lineJoin='round';
    for (const f of faces) {
      const [a,b,c] = f.ids.map(i=>points[i]);
      const mid = center(a,b,c), n=unit(mid);
      if (n[2] <= .001) continue;
      const diffuse = Math.max(0, dot(n,[-.46,-.66,.59]));
      const spec = Math.max(0,dot(n,[-.24,-.42,.874]))**18;
      ctx.beginPath(); ctx.moveTo(a[0],a[1]); ctx.lineTo(b[0],b[1]); ctx.lineTo(c[0],c[1]); ctx.closePath();
      const grad=ctx.createLinearGradient(mid[0]-.5,mid[1]-.84,mid[0]+.5,mid[1]+.8);
      grad.addColorStop(0,light); grad.addColorStop(.35,body); grad.addColorStop(1,dark);
      ctx.fillStyle=dark; ctx.strokeStyle=dark; ctx.lineWidth=.105; ctx.stroke(); ctx.fill();
      ctx.fillStyle=grad; ctx.globalAlpha=.23+.77*diffuse; ctx.fill();
      ctx.globalAlpha=.48*spec; ctx.fillStyle='#fff'; ctx.fill(); ctx.globalAlpha=1;
      const top = f.value === value;
      ctx.globalAlpha = landed*(top ? .2 : .23);
      ctx.fillStyle = top ? light : dark; ctx.fill(); ctx.globalAlpha=1;
      ctx.strokeStyle='#33261d'; ctx.lineWidth=.065; ctx.stroke();
      ctx.strokeStyle=diffuse>.62?'#fff2b8':'#c19a59'; ctx.lineWidth=.029; ctx.stroke();
      if (n[2]<.12) continue;
      // Carry ink and bevel highlights along the face's two projected tangent axes.
      const u = unit(sub(b,c)), v = unit(sub(mid,a));
      ctx.save();
      ctx.transform(u[0],u[1],v[0],v[1],mid[0],mid[1]);
      ctx.beginPath(); ctx.moveTo(-.81,.467); ctx.lineTo(0,-.935); ctx.lineTo(.81,.467); ctx.closePath();
      ctx.strokeStyle=light; ctx.globalAlpha=.42; ctx.lineWidth=.018; ctx.stroke();
      ctx.globalAlpha=(.52+.48*n[2]) * (top ? 1 : 1-.55*landed);
      ctx.font='bold 72px Georgia, serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
      const size = .0108 + (top ? .0019*landed : 0);
      ctx.scale(size,size); ctx.lineWidth=6; ctx.strokeStyle='#071417b0';
      ctx.strokeText(f.value,0,8,86); ctx.fillStyle='#fff6d9'; ctx.fillText(f.value,0,6,86);
      if (f.value===6 || f.value===9) ctx.fillRect(-15,33,30,3);
      ctx.restore();
    }
    return impact;
  }
  function mount(root, until, onHit) {
    const compact = matchMedia('(max-width: 600px)');
    const dice = [...root.querySelectorAll('canvas[data-d20]')].map(canvas => {
      const ctx=canvas.getContext('2d');
      if (!ctx) { canvas.hidden=true; return null; }
      const q=Math.min(2,window.devicePixelRatio || 1);
      canvas.width=320*q; canvas.height=480*q;
      const value = Number(canvas.dataset.d20);
      const color = canvas.closest('.die').style.getPropertyValue('--seat').trim();
      return {ctx, value, mesh:resting(value), palette:paletteOf(color), impact:null};
    });
    function frame() {
      if (!root.isConnected) return;
      const now=Date.now(), elapsed=duration(dice.length)-(until-now);
      dice.forEach((d,i)=>{
        if (!d) return;
        const t=elapsed-stagger*i;
        if(t<0) return;
        const lowerRow = i>=2 && dice.length===4 && compact.matches;
        if (!lowerRow && d.ctx.canvas.style.translate) d.ctx.canvas.style.translate = '';
        const impact=paint(d.ctx,d.mesh,d.palette,t,i,d.value,lowerRow);
        if (d.impact!==null && impact>d.impact && impact<4 && now<until) onHit(impact,i);
        d.impact=impact;
      });
      if (now<until) requestAnimationFrame(frame);
    }
    frame();
  }
  return {duration, mount};
})();
