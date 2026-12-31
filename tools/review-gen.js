// self-play states at the start of each turn -> features + outcome. args: startSeed n out eps
const RB=require('../engine.js');RB.loadDB(require('../cards.json'));
const RV=require('../review-core.js');RV.init(RB,null);const fs=require('fs');
const L=RB.cards().filter(c=>c.type==='L');const [s0,n,out]=[+process.argv[2],+process.argv[3],process.argv[4]];
const fd=fs.openSync(out,'w');let buf='';const t0=Date.now();const lim=+process.argv[5]||1e9;let done=0;
for(let g=s0;g<s0+n&&Date.now()-t0<lim;g++){const r=RV.rng(g*7919+1);const pick=()=>L[Math.floor(r()*L.length)].i;
 const G=RB.newGame([RB.buildStarter(pick(),1+Math.floor(r()*1e6)),RB.buildStarter(pick(),1+Math.floor(r()*1e6))],{seed:g*31+7,bots:[true,true],names:['A','B'],target:[8,8,8,8,8,6,10,8][(g>>2)%8]});
 const eps=[0,0.05,0.1,0.2][g%4];const sty=()=>{const k=r();return k<RV.MIX[0]?null:k<RV.MIX[0]+RV.MIX[1]?RV.style2:RV.style3;},st=[sty(),sty()];const rows=[];let last=0,k=0;
 while(G.win===null&&G.tn<90&&k++<4000){
  if(G.tn>last&&G.phase==='main'&&!G.pend&&!G.prio&&!G.sd&&!G.sdQ&&!G.chain.length&&!G.q.length){last=G.tn;rows.push([G.turn,RV.feats(G,G.turn)]);}
  if(eps&&r()<eps){const a=RB.actor(G);const xs=RV.options(G,a);if(xs.length>1){if(!RB.act(G,a,xs[Math.floor(r()*xs.length)]).err)continue;}}
  {const a=RB.actor(G);if(a>=0&&st[a]){const x=st[a](G,a);if(x&&!RB.act(G,a,x).err)continue;}}
  if(!RB.botStep(G))break;}
 if(G.win===null)continue;done++;
 for(const [t,f] of rows)buf+=g+','+(G.win===t?1:0)+','+f.map(x=>+x.toFixed(2)).join(',')+'\n';
 if(buf.length>1e6){fs.writeSync(fd,buf);buf='';}
}
fs.writeSync(fd,buf);console.log(out,'games',done,(Date.now()-t0)/1000,'s');
