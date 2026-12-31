// self-play with three or four players: the state at the start of each turn, seen from every seat -> features + did that side win.
// args: startSeed n out ms   (see review-gen.js for the two-player one)
const RB=require('../engine.js');RB.loadDB(require('../cards.json'));
const RV=require('../review-core.js');RV.init(RB,null);const fs=require('fs');
const L=RB.cards().filter(c=>c.type==='L');const [s0,n,out]=[+process.argv[2],+process.argv[3],process.argv[4]];
const fd=fs.openSync(out,'w');let buf='';const t0=Date.now();const lim=+process.argv[5]||1e9;let done=0;
for(let g=s0;g<s0+n&&Date.now()-t0<lim;g++){const r=RV.rng(g*7919+1);const pick=()=>L[Math.floor(r()*L.length)].i;
 const kind=['3','4','2v2'][g%3],k0=kind==='3'?3:4,decks=Array.from({length:k0},()=>RB.buildStarter(pick(),1+Math.floor(r()*1e6)));
 const G=RB.newGame(decks,{seed:g*31+7,bots:decks.map(()=>true),names:decks.map((x,i)=>'P'+i),format:kind==='2v2'?'2v2':'ffa'});
 const eps=[0,0.05,0.1,0.2][(g>>2)%4],sty=()=>{const k=r();return k<RV.MIX[0]?null:k<RV.MIX[0]+RV.MIX[1]?RV.style2:RV.style3;},st=decks.map(sty);const rows=[];let last=0,k=0;
 while(G.win===null&&G.tn<140&&k++<9000){if(G.log.length>60)G.log.length=0;
  if(G.tn>last&&G.phase==='main'&&!G.pend&&!G.prio&&!G.sd&&!G.sdQ&&!G.chain.length&&!G.q.length){last=G.tn;for(let q=0;q<k0;q++)rows.push([q,RV.featsN(G,q)]);}
  if(eps&&r()<eps){const a=RB.actor(G);const xs=RV.options(G,a);if(xs.length>1){if(!RB.act(G,a,xs[Math.floor(r()*xs.length)]).err)continue;}}
  {const a=RB.actor(G);if(a>=0&&st[a]){const x=st[a](G,a);if(x&&!RB.act(G,a,x).err)continue;}}
  if(!RB.botStep(G))break;}
 if(G.win===null)continue;done++;
 for(const [q,f] of rows)buf+=g+','+(RB.isEnemy(G,G.win,q)?0:1)+','+f.map(x=>+x.toFixed(2)).join(',')+'\n';
 if(buf.length>1e6){fs.writeSync(fd,buf);buf='';}
}
fs.writeSync(fd,buf);console.log(out,'games',done,(Date.now()-t0)/1000,'s');
