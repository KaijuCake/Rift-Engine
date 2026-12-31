# final.py scene view [out_w] [preview]: haze, bloom, tone, paint, then the three light layers as webp, plus contact sheets that mix them like the site does
from lib import load; from post import *; import subprocess, os
from PIL import Image, ImageFilter
n,view,OW=sys.argv[1],sys.argv[2],int(sys.argv[3]); O='/home/claude/art/out/'
CFG={'fury':dict(near=45,far=190,sky=345,hz=([.13,.13,.15],[.085,.014,.006],[.17,.032,.01]),e=(1.0,1.0,.8),bl=(.05,.22,.26)),
     'calm':dict(near=48,far=130,sky=345,hz=([.155,.165,.185],[.006,.020,.016],[.02,.07,.05]),e=(1.0,1.0,.8),bl=(.12,.25,.28))}[n]
def blur(a,s):
    h,w=a.shape[:2]; k=max(1,int(s/3)); sm=a[:h//k*k,:w//k*k].reshape(h//k,k,w//k,k,3).mean((1,3)); s2=s/k; r=int(s2*3); g=np.exp(-np.arange(-r,r+1)**2/(2*s2*s2)); g/=g.sum()
    p=np.pad(sm,((r,r),(r,r),(0,0)),'edge'); p=sum(g[i]*p[:,i:i+sm.shape[1]] for i in range(2*r+1)); p=sum(g[i]*p[i:i+sm.shape[0]] for i in range(2*r+1))
    return np.asarray([np.asarray(Image.fromarray(p[:,:,c].astype(np.float32)).resize((w,h),Image.BICUBIC)) for c in range(3)]).transpose(1,2,0)
L=[load(f'{O}{n}-{view}-{p}.exr') for p in 'KFS']; z=load(f'{O}{n}-{view}-Z.exr')[:,:,:1]*400; h,w=L[0].shape[:2]
hz=(1-np.exp(-np.maximum(z-CFG['near'],0)/CFG['far']))*(z<CFG['sky']); S=w/1000; T=[]
for a,c,e,b in zip(L,CFG['hz'],CFG['e'],CFG['bl']):
    a=a*(1-hz)+np.array(c)*hz; hot=np.maximum(a-.55,0); hot=np.minimum(hot,4); a=a+b*(blur(hot,5*S)+.8*blur(hot,18*S)+.6*blur(hot,50*S)); T.append(tm(a,e))
T=[t.astype(np.float32) for t in T]; g=1-(1-T[0]*.8)*(1-T[1]); g.astype(np.float32).tofile('/tmp/g.raw'); P=[]
for i,t in enumerate(T):
    t.tofile(f'/tmp/i{i}.raw'); subprocess.run(['./kuwa',f'/tmp/i{i}.raw','/tmp/g.raw',f'/tmp/o{i}.raw',str(w),str(h),str(max(2.2,2.6*w/2070*1.25)),'6'],check=True); k=np.fromfile(f'/tmp/o{i}.raw',np.float32).reshape(h,w,3)
    k=k+.35*(k-blur(k,1.6*max(1,S)))+.18*(t-k); P.append(np.clip(k,0,1)**1.12)
OH=round(h*OW/w); Q=[Image.fromarray((p*255+.5).astype(np.uint8)).resize((OW,OH),Image.LANCZOS) for p in P]
for p,q,ql in zip('ksx',Q,(80,80,74)): pass
nm=dict(zip('KFS',('sky','fire','surge')))
for p,q,ql in zip('KFS',Q,(78,80,72)): q.save(f'{O}{n}-{view.lower()}-{nm[p]}.webp',quality=ql,method=6); print(nm[p],os.path.getsize(f'{O}{n}-{view.lower()}-{nm[p]}.webp')//1024,'KB')
TINT={'Fury':(1,.50,.42),'Calm':(.42,.95,.70),'Mind':(.45,.68,1),'Body':(1,.68,.38),'Chaos':(.72,.46,1),'Order':(1,.88,.52)}
k,f,s=[np.asarray(q)/255 for q in Q]
def mix(d,wk=.75,wf=1,ws=0): return 1-(1-k*np.array(TINT[d])*wk)*(1-f*wf)*(1-s*ws)
cells=[mix('Mind'),mix('Fury',.5),mix('Calm'),mix('Chaos'),mix('Order'),mix('Body',.75,1,.75)]
ax=0 if view=='L' else 1
if view=='L': a=np.concatenate([np.concatenate(cells[i:i+2],1) for i in (0,2,4)],0)
else: a=np.concatenate(cells[:4],1)
save(a[::2,::2] if OW>1200 else a,f'{O}{n}-{view}-sheet.png'); save(cells[0],f'{O}{n}-{view}-one.png')
