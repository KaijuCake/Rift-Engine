import numpy as np,glob,json,sys
D=np.concatenate([np.loadtxt(f,delimiter=',') for f in sorted(glob.glob(sys.argv[1]))])
g=D[:,0].astype(int);y=D[:,1];X=D[:,2:]
rng=np.random.default_rng(0);ug=np.unique(g);rng.shuffle(ug);n=len(ug)
te=set(ug[:n//10]);va=set(ug[n//10:n//5]);isT=np.array([x in te for x in g]);isV=np.array([x in va for x in g]);tr=~isT&~isV
mu=X[tr].mean(0);sd=X[tr].std(0)+1e-6;Z=(X-mu)/sd
def ev(p,m):
    p=np.clip(p,1e-4,1-1e-4);yy=y[m];ll=-(yy*np.log(p)+(1-yy)*np.log(1-p)).mean();o=np.argsort(p);r=np.empty(len(p));r[o]=np.arange(len(p));P=yy.sum();auc=(r[yy==1].sum()-P*(P-1)/2)/(P*(len(yy)-P))
    b=np.clip((p*10).astype(int),0,9);ece=sum(abs(p[b==k].mean()-yy[b==k].mean())*(b==k).mean() for k in range(10) if (b==k).any());return dict(brier=round(((p-yy)**2).mean(),4),ll=round(ll,4),auc=round(auc,4),ece=round(ece,4),acc=round(((p>.5)==yy).mean(),4))
def fit(H,ep,lr=2e-3,wd=1e-4,bs=512):
    s=[X.shape[1]]+H+[1];W=[rng.normal(0,1/np.sqrt(a),(b,a)) for a,b in zip(s,s[1:])];B=[np.zeros(b) for b in s[1:]];W[-1]*=.1
    m=[np.zeros_like(p) for p in W+B];v=[np.zeros_like(p) for p in W+B];t=0;best=(9,None);idx=np.where(tr)[0]
    def fw(A):
        L=[A]
        for l in range(len(W)):
            A=A@W[l].T+B[l]
            if l<len(W)-1:A=np.tanh(A)
            L.append(A)
        return L
    pr=lambda M:1/(1+np.exp(-fw(Z[M])[-1][:,0]))
    for e in range(ep):
        rng.shuffle(idx);l2=lr*(0.5*(1+np.cos(np.pi*e/ep)))+1e-5
        for i in range(0,len(idx),bs):
            j=idx[i:i+bs];L=fw(Z[j]);p=1/(1+np.exp(-L[-1][:,0]));d=((p-y[j])/len(j))[:,None];gW=[0]*len(W);gB=[0]*len(W)
            for l in range(len(W)-1,-1,-1):
                gW[l]=d.T@L[l]+wd*W[l];gB[l]=d.sum(0)
                if l:d=(d@W[l])*(1-L[l]**2)
            t+=1
            for k,(P,G) in enumerate(zip(W+B,gW+gB)):
                m[k]=.9*m[k]+.1*G;v[k]=.999*v[k]+.001*G*G;P-=l2*(m[k]/(1-.9**t))/(np.sqrt(v[k]/(1-.999**t))+1e-8)
        q=ev(pr(isV),isV)
        if q['ll']<best[0]:best=(q['ll'],[w.copy() for w in W],[b.copy() for b in B])
    W[:]=best[1];B[:]=best[2]
    return W,B,pr(isT),pr(isV)
print('rows',len(y),'games',n);print('always 50%',ev(np.full(isT.sum(),.5001),isT))
sc=np.c_[X[:,0]-X[:,1]];
Wl,Bl,p,_=fit([],8);print('logistic',ev(p,isT))
best=None
for H in ([24],[48,16]):
    W,B,p,pv=fit(H,14);print(H,ev(p,isT));
    if best is None or ev(p,isT)['ll']<best[0]:best=(ev(p,isT)['ll'],W,B,p,H)
_,W,B,p,H=best;tn=X[isT][:,26]
for a,b in((1,4),(5,8),(9,12),(13,99)):
    k=(tn>=a)&(tn<=b);print('turns',a,b,((p[k]-y[isT][k])**2).mean().round(4),k.sum())
b=(p*10).astype(int);print('table',[(round(p[b==k].mean()*100),round(y[isT][b==k].mean()*100),int((b==k).sum())) for k in range(10) if (b==k).any()])
r=lambda A:np.round(A,4).tolist()
json.dump(dict(mean=r(mu),sd=r(sd),W=[r(w) for w in W],b=[r(q) for q in B],a=1,c=0),open('model.json','w'),separators=(',',':'))
