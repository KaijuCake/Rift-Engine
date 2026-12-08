const RB=require('../engine.js');RB.loadDB(require('../cards.json'));
const C=RB.cards(); const legends=C.filter(c=>c.type==='L');
let stats={games:0,wins:[0,0],turns:0,stuck:0,err:0,manual:0}; const t0=Date.now();
const N=+process.argv[2]||60;
for(let g=0;g<N;g++){
  const a=legends[g%legends.length], b=legends[(g*7+3)%legends.length];
  const d1=RB.buildStarter(a.i,g+1), d2=RB.buildStarter(b.i,g+99);
  const G=RB.newGame([d1,d2],{seed:g*31+7,bots:[true,true],names:['A','B']});
  let steps=0;
  try{
    while(G.win===null && steps<4000 && G.tn<80){ if(!RB.botStep(G)){ console.log('stall', g, G.tn, RB.actor(G), JSON.stringify(G.pend), !!G.prio, !!G.sd); stats.stuck++; break;} steps++; }
  }catch(e){ stats.err++; console.log('ERR',g,e.stack.split('\n').slice(0,4).join(' | ')); }
  if(G.win===null && G.tn>=80) stats.stuck++;
  stats.games++; if(G.win!==null) stats.wins[G.win]++; stats.turns+=G.tn; stats.manual+=G.manualFlag||0;
  if(g===0) console.log(G.log.slice(0,70).map(l=>l.t).join('\n'));
}
console.log(stats, 'avg turns', (stats.turns/stats.games).toFixed(1), 'ms', Date.now()-t0);
