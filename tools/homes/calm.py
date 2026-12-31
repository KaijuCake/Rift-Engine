from lib import *; import bmesh
def quads(name,c,u,v,mat,tip=False):
    n=len(c)
    if tip: P=np.stack([c-v,c+u*.55-v*.1,c+v,c-u*.55-v*.1],1)
    else: P=np.stack([c-u-v,c+u-v,c+u+v,c-u+v],1)
    return obj(name,P.reshape(-1,3),np.arange(n*4).reshape(n,4),mat)
def ico(m,c,s,sd,rough=.35,sub=3,squash=1,flat=0):
    b=bmesh.new(); bmesh.ops.create_icosphere(b,subdivisions=sub,radius=1); v=np.array([q.co[:] for q in b.verts]); f=[[q.index for q in p.verts] for p in b.faces]; b.free()
    d=1+rough*fbm(v*1.3+sd*7.7,3)*1.6; d2=np.round(noise(v*1.1+sd*3)*4)/4*rough*.5; v=v*(d+d2)[:,None]*np.array([s[0],s[1],s[2]]); m.add((v+np.array(c)).tolist(),f)
class Tree:
    def __init__(s,R): s.R=R; s.tips=[]; s.m=Mesh()
    def grow(s,p,d,L,r,dep,up=.12,wob=.35,split=(2,3),shrink=.72,ang=.6,sides=8):
        R=s.R; pts=[Vector(p)]; rad=[r]; d=Vector(d).normalized(); n=5 if dep>1 else 4
        for k in range(n):
            d=(d+Vector((R.uniform(-1,1),R.uniform(-1,1),R.uniform(-1,1)))*wob*.35+Vector((0,0,up))).normalized(); pts.append(pts[-1]+d*L/n); rad.append(r*(1-(1-shrink)*(k+1)/n) if dep>0 else r*(1-.85*(k+1)/n))
        s.m.tube(pts,rad,max(5,sides)); 
        if dep<=2: s.tips+=[(pts[k],dep) for k in range(2 if dep else 1,n+1,2 if dep else 1)]
        if dep>0:
            for i in range(R.randint(*split)):
                a=Vector((R.uniform(-1,1),R.uniform(-1,1),R.uniform(-.25,.5))).normalized(); s.grow(pts[-1] if i<2 else pts[-2],(d*(1-ang*.6)+a*ang).normalized(),L*R.uniform(.66,.86),rad[-1]*R.uniform(.68,.85),dep-1,up,wob,split,shrink,ang,sides-1)
def leaves(name,cent,rad,per,size,mat,seed,flat=.6,droop=0,skip=None):
    r=np.random.RandomState(seed); C=np.repeat(np.array(cent),per,0); Rr=np.repeat(np.array(rad),per)[:,None]; d=r.normal(size=C.shape); d/=np.linalg.norm(d,axis=1)[:,None]; q=d*Rr*(r.rand(len(C),1)**.4)*np.array([1,1,flat]); p=C+q; p[:,2]-=droop*r.rand(len(C))
    nrm=d*.8+r.normal(size=C.shape)*.45+np.array([0,0,.35]); nrm/=np.linalg.norm(nrm,axis=1)[:,None]; t=np.cross(nrm,r.normal(size=C.shape)); t/=np.linalg.norm(t,axis=1)[:,None]; b=np.cross(nrm,t); s=size*(.6+.8*r.rand(len(C),1)); 
    if skip is not None: k=skip(p); p,t,b,s=p[k],t[k],b[k],s[k]
    return quads(name,p,t*s*.75,b*s,mat,True)
def leafmat(name,cols,em=0,ecol=(.2,1,.5),trans=.5):
    a=N(name); g=a.n('NewGeometry'); rnd=g.outputs['Random Per Island']; P=g.outputs['Position']; c=a.ramp(a.math('ADD',a.math('MULTIPLY',rnd,.55),a.math('MULTIPLY',a.noise(.35,3,.5,P),.45)),[(i/(len(cols)-1)*.6+.2,q) for i,q in enumerate(cols)])
    sh=a.n('MixShader',i={0:trans,1:a.n('BsdfPrincipled',i={'Base Color':c,'Roughness':.55,'Specular IOR Level':.3}),2:a.n('BsdfTranslucent',i={'Color':c})})
    if em: sh=a.n('AddShader',i={0:sh,1:a.n('Emission',i={'Color':a.mix(.5,ecol,c),'Strength':a.math('MULTIPLY',a.math('POWER',rnd,3),em)})})
    return a.surf(sh)
def barkmat():
    a=N('bark'); P=a.pos(); mp=a.n('Mapping',i={'Vector':P,'Scale':(2.6,2.6,.28)}); n=a.noise(1.5,7,.62,mp,1.0); n2=a.noise(.5,4,.5,P); c=a.ramp(n,[(.36,hexc('120e0d')),(.5,hexc('3e3128')),(.66,hexc('8a745a'))])
    c=a.mix(a.math('MULTIPLY',a.ramp(n2,[(.44,0.),(.60,1.)]),.8),c,a.mix(n,hexc('16321a'),hexc('5f8f3e'))); b=a.n('Bump',i={'Strength':1.,'Distance':.35,'Height':n}); return a.surf(a.n('BsdfPrincipled',i={'Base Color':c,'Roughness':.85,'Normal':b}))
def clip(poly,p,q):  # keep the half nearer to p than q
    m=((p[0]+q[0])/2,(p[1]+q[1])/2); n=(q[0]-p[0],q[1]-p[1]); o=[]; f=lambda a:(a[0]-m[0])*n[0]+(a[1]-m[1])*n[1]
    for i in range(len(poly)):
        a,b=poly[i],poly[(i+1)%len(poly)]; fa,fb=f(a),f(b)
        if fa<=0: o.append(a)
        if fa*fb<0: t=fa/(fa-fb); o.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))
    return o
def build(PASS,view):
    R=random.Random(11); F=PASS=='F'; K=PASS=='K'; S=PASS=='S'; LZ=-1.25; L=1. if F else 0. if K else 1.5; port=view=='P'
    G=(.10,1,.42); W=(1,.52,.18)
    rock=stone('rock',hexc('1c2628'),hexc('55696a'),.7,.75,.5,.55,moss=(hexc('1f3d1c'),hexc('4e7a35'))); rock2=stone('rockfar',hexc('1a2527'),hexc('41565a'),.2,.8,.5,.4,moss=(hexc('16301c'),hexc('2f5a34')))
    pave=stone('pave',hexc('253335'),hexc('5b7070'),.8,.55,.45,.8,moss=(hexc('1f401c'),hexc('4a7a34')),spec=.45); bark=barkmat(); wood=stone('wood',hexc('3a1c14'),hexc('8a4a30'),1.5,.55,.3,.8)
    roof=stone('roof',hexc('123038'),hexc('2f6a70'),1.2,.4,.3,.9); gold=stone('gold',hexc('6a4a1a'),hexc('d0a050'),1.5,.35,.2,1.,metal=.85)
    lf=leafmat('leaf',[hexc('0f3320'),hexc('1f5a34'),hexc('3f8a48'),hexc('86b85a')]); lfg=leafmat('leafglow',[hexc('0d3b30'),hexc('1c6a4a'),hexc('4aa564'),hexc('b9dc7c')],L*.55,(.2,1,.42)); dark=leafmat('leafdark',[hexc('0a2219'),hexc('123a28'),hexc('1f5a3a')]); gr=leafmat('grass',[hexc('1f5528'),hexc('3f8438'),hexc('8cc05a')],0,G,.6)
    # ---- terrace of irregular stones around a carved spiral
    cy=-14.5 if not port else -11.5; R0=5.6 if not port else 3.9
    pts=[]; t=0
    while len(pts)<700 and t<16000:
        t+=1; p=(R.uniform(-31,31),R.uniform(-31,-.6)); 
        if math.hypot(p[0],p[1]-cy)<R0+.35: continue
        if all((p[0]-q[0])**2+(p[1]-q[1])**2>1.62**2 for q in pts): pts.append(p)
    ring=[(math.cos(k/40*6.283)*(R0-.9),cy+math.sin(k/40*6.283)*(R0-.9)) for k in range(40)]; m=Mesh()
    for p in pts:
        po=[(p[0]-3,p[1]-3),(p[0]+3,p[1]-3),(p[0]+3,p[1]+3),(p[0]-3,p[1]+3)]
        for q in pts+ring:
            if q!=p and (p[0]-q[0])**2+(p[1]-q[1])**2<44: po=clip(po,p,q)
        if len(po)<3: continue
        cx=sum(a[0] for a in po)/len(po); cyy=sum(a[1] for a in po)/len(po); h=R.uniform(-.05,.06); tl=(R.uniform(-.03,.03),R.uniform(-.03,.03)); s=.93; n=len(po)
        top=[(cx+(a[0]-cx)*s,cyy+(a[1]-cyy)*s,h+(a[0]-cx)*tl[0]+(a[1]-cyy)*tl[1]) for a in po]; m.add([(a,b,-.5) for a,b,c in top]+top,[[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)]+[list(range(n,2*n))])
    ann=lambda M_,a,b,z0,z1,n=72,p0=0,p1=6.28318: M_.loft([[(math.cos(p0+k/n*(p1-p0))*q_,cy+math.sin(p0+k/n*(p1-p0))*q_,z) for k in range(n+(p1-p0<6))] for q_,z in ((a,z0),(a,z1),(b,z1),(b,z0),(a,z0))],cap=False,close=p1-p0>6)
    for rr,n0 in ((R0-.95,16),(R0*.52,10)):   # the carved disc: two rings of wedge stones and a hub
        for k in range(n0): g0=k/n0*6.283+.02; ann(m,rr*.62+.05 if rr>R0*.6 else .95,rr,-.3,.05+R.uniform(-.015,.015),5,g0+.0,g0+6.283/n0-.045)
    for k in range(30): g0=k/30*6.283; ann(m,R0-.56,R0+.02,-.3,.075+R.uniform(-.02,.02),4,g0,g0+6.283/30-.02)
    m.lathe((0,cy,0),[(.85,-.2),(.85,.09),(.7,.13)],20); m.make('paving',pave,bevel=.06)
    obj('soil',[(-40,-32,-.16),(40,-32,-.16),(40,-.2,-.16),(-40,-.2,-.16)],[[0,1,2,3]],stone('soil',hexc('0e1a10'),hexc('24401f'),2,.9,.6,.3))
    g=Mesh(); ann(g,R0-.80,R0-.70,0,.14)
    for q in range(3):   # three soft curls, like wind or water
        P_=[(math.cos(q*2.094+u*3.6)*(R0*.10+u*R0*.62),cy+math.sin(q*2.094+u*3.6)*(R0*.10+u*R0*.62),.085) for u in np.linspace(0,1,40)]; g.tube(P_,[.012+.075*math.sin(u*3.14)**1.2 for u in np.linspace(0,1,40)],6)
    g.make('spiral',emit('spiral',(.04,.9,.36),L*1.15)) if not K else g.make('spiral',pave)
    if not K: light('POINT',(0,cy,1.4),G,L*70,size=2)
    m=Mesh(); m.box((0,-18,-6),(90,34,10.5)); m.make('mass',rock)
    # ---- lake edge: rocks, steps down, two stone lanterns
    m=Mesh()
    for x in np.arange(-34,34.1,1.35):
        if abs(x-7.2)<2.3 and not port: continue
        if port and abs(x-2.6)<1.7: continue
        s=R.uniform(.55,1.15); ico(m,(x+R.uniform(-.3,.3),R.uniform(-.35,.7),-.1),(s*1.1,s*.85,s*R.uniform(.55,.95)),R.random()*50,.35,2)
        if R.random()<.5: s=R.uniform(.7,1.5); ico(m,(x,R.uniform(1.6,3.2),-1.2),(s*1.2,s,s*.8),R.random()*50,.35,2)
    m.make('shore',rock,bevel=0)
    bx,by=(7.2,0) if not port else (2.6,0)
    lan=Mesh(); lw=Mesh(); lp=[(bx-2.9,-.9),(bx+2.9,-.9)] if not port else [(bx-2.1,-.9),(bx+2.1,-.9)]
    lp2=[(-12.4,-7.4),(12.9,-6.2)] if not port else [(-4.6,-5.6)]
    for x,y in lp+lp2:
        lan.prism(x,y,-.1,.3,.62,6,0,.92); lan.prism(x,y,.3,1.5,.24,6,0,.85); lan.prism(x,y,1.5,1.75,.55,6,0,1.12); 
        for k in range(6): a=k/6*6.283; lan.box((x+math.cos(a)*.46,y+math.sin(a)*.46,2.1),(.11,.11,.75),a)
        lan.loft([[(x+math.cos(a/6*6.283)*r,y+math.sin(a/6*6.283)*r,z+(0.10 if r>.8 else 0)) for a in range(6)] for r,z in ((.5,2.45),(.98,2.45),(.6,2.75),(.2,3.0),(.13,3.25),(.02,3.4))]); lw.prism(x,y,1.78,2.45,.38,6,0,1)
        if not K: light('POINT',(x,y-.1,2.2),W,L*90,size=.45)
    lan.make('lanterns',stone('lstone',hexc('38474a'),hexc('7f9393'),1.6,.6,.4,1.,moss=(hexc('24451f'),hexc('4a7434'))),bevel=.03); lw.make('lantlight',emit('lw',(1,.55,.2),L*3.2) if not K else roof)
    # ---- arched bridge to the islet
    ix,iy=(17.5,38) if not port else (6.5,42); m=Mesh(); A=Vector((bx,.6,0)); B=Vector((ix-4.5,iy-10.2,-.4)) if not port else Vector((ix-1.5,iy-10.5,-1)); d=(B-A); side=Vector((-d.y,d.x,0)).normalized(); n=46; at=lambda t:A.lerp(B,t)+Vector((0,0,2.3*math.sin(math.pi*t)))
    rz=math.atan2(d.y,d.x)
    for k in range(n): p=at((k+.5)/n); m.box(tuple(p),(d.length/n*.86,3.0,.14),rz)
    for sg in (-1,1):
        m.tube([at(t)+side*1.45*sg+Vector((0,0,1.15)) for t in np.linspace(0,1,24)],.09,6); m.tube([at(t)+side*1.45*sg+Vector((0,0,.62)) for t in np.linspace(0,1,24)],.05,6); m.tube([at(t)+side*1.4*sg+Vector((0,0,-.25)) for t in np.linspace(0,1,24)],.2,6)
        for t in np.linspace(0,1,9): p=at(t)+side*1.45*sg; m.prism(p.x,p.y,p.z-.3,p.z+1.45,.13,8); m.lathe((p.x,p.y,p.z+1.45),[(.17,0),(.19,.12),(.03,.32)],8)
    m.make('bridge',wood,bevel=.02,seg=1)
    # ---- islet with the great tree and a small pavilion
    m=Mesh()
    ico(m,(ix,iy,-3.6),(12.5,9.5,4.4),3.3,.22,5); 
    for k in range(16): a=k/16*6.283; s=R.uniform(1,2.2); ico(m,(ix+math.cos(a)*11.8,iy+math.sin(a)*8.8,-1.9),(s*1.2,s,s*.8),k,.35,2)
    m.make('islet',rock,smooth=False)
    T=Tree(R); base=Vector((ix+2.2,iy+1.5,-.2))
    for k in range(7): a=k/7*6.283+.3; T.m.tube([base+Vector((math.cos(a)*u*4.6,math.sin(a)*u*3.6,1.9*(1-u)**2-.3)) for u in np.linspace(0,1,7)],[1.0*(1-u)**.8+.12 for u in np.linspace(0,1,7)],7)
    T.m.tube([base+Vector((math.sin(u*2.6)*1.3-0*u,0,u*9)) for u in np.linspace(0,1,10)],[1.9-1.0*u**.6 for u in np.linspace(0,1,10)],14); top=base+Vector((math.sin(2.6)*1.3,0,9))
    for k in range(6): a=k/6*6.283+.5; T.grow(top-Vector((0,0,R.uniform(0,2.6))),(math.cos(a),math.sin(a)*.8,.52),6.4,.68,3,.04,.5,(2,3),.7,.7)
    T.m.make('greattree',bark,smooth=True); c=[tuple(p+Vector((0,0,.5))) for p,q in T.tips]; leaves('canopy',c,[2.05]*len(c),max(20,int(125000/len(c))),.30,lfg,5,.5,.9)
    if not K:
        for k in range(5): a=k*1.4; light('POINT',(ix+2+math.cos(a)*5,iy+1+math.sin(a)*4,7.6+k%2*2.5),(.45,1,.42),L*620,size=2)
    # seed-lanterns hanging from the great tree
    o=Mesh(); st=Mesh()
    for k in range(26 if not port else 18): 
        p=R.choice(T.tips)[0]; q=Vector((p.x,p.y-1.0,p.z-R.uniform(1.6,4.6))); st.tube([p,q],.025,4); o.lathe(tuple(q),[(.02,-.42),(.26,-.2),(.3,0),(.18,.2),(.03,.3)],10)
    o.make('seeds',emit('seed',(1,.62,.22),L*4.5) if not K else gold,smooth=True); st.make('strings',bark)
    # pavilion
    px,py=(ix-4.6,iy-3.6) if not port else (ix-3.6,iy-4.2); z=.55; m=Mesh(); rf=Mesh(); w=Mesh(); gd=Mesh(); a0=math.pi/6
    m.prism(px,py,z-.8,z+.25,3.3,6,a0); m.prism(px,py,z+.25,z+.5,2.9,6,a0)
    for k in range(6): a=a0+k/6*6.283; x,y=px+math.cos(a)*2.45,py+math.sin(a)*2.45; m.prism(x,y,z+.5,z+4.0,.17,8); 
    w.prism(px,py,z+.6,z+3.7,1.55,6,a0)
    def rofs(z0,r,h):
        nn=48; rr=lambda t,k:(r*(1-t)**1.55+.16*t)*(1+.10*(1-t)**6*abs(math.cos((k/nn*6.283-0)*3))**6); 
        rf.loft([[(px+math.cos(a0+k/nn*6.283)*rr(t,k)*(math.cos(math.pi/6)/math.cos(((k/nn*6.283)%(math.pi/3))-math.pi/6)),py+math.sin(a0+k/nn*6.283)*rr(t,k)*(math.cos(math.pi/6)/math.cos(((k/nn*6.283)%(math.pi/3))-math.pi/6)),z0+h*t+.55*(1-t)**5*abs(math.cos(k/nn*6.283*3))**8) for k in range(nn)] for t in (0,.04,.15,.3,.5,.7,.88,1)])
    rofs(z+3.9,4.1,2.0); m.prism(px,py,z+5.4,z+6.3,1.35,6,a0); rofs(z+6.2,2.6,2.0); gd.lathe((px,py,z+8.1),[(.25,0),(.38,.2),(.15,.45),(.28,.7),(.03,1.3)],10)
    m.make('pav',wood,bevel=.03,seg=1); rf.make('pavroof',roof,smooth=False); gd.make('finial',gold); w.make('pavglow',emit('pw',(1,.5,.16),L*1.3) if not K else wood)
    if not K: light('POINT',(px,py-3,z+2.4),W,L*500,size=1)
    # ---- water with lily pads and glowing lotus
    a=N('water'); b=a.n('Bump',i={'Strength':.22,'Distance':.35,'Height':a.noise(.9,4,.55,a.n('Mapping',i={'Vector':a.pos(),'Scale':(1,2.4,1)}))}); wm=a.surf(a.n('BsdfPrincipled',i={'Base Color':(.004,.018,.02),'Roughness':.06,'Normal':b,'Specular IOR Level':.8}))
    obj('lake',[(-200,0,LZ),(200,0,LZ),(200,240,LZ),(-200,240,LZ)],[[0,1,2,3]],wm)
    m=Mesh(); lo=Mesh()
    for k in range(120):
        x=R.uniform(-26,24); y=R.uniform(8,40); 
        if (x-ix)**2/170+(y-iy)**2/100<1.1 or abs(noise([[x*.12,y*.12,4]])[0])<.12: continue
        r=R.uniform(.4,1.05); a=R.random()*6.28; m.add([(x,y,LZ+.07)]+[(x+math.cos(a+u*5.7)*r,y+math.sin(a+u*5.7)*r,LZ+.06+.05*(u%.3)) for u in np.linspace(0,1,14)],[[0,i,i+1] for i in range(1,14)])
        if R.random()<.2:
            for j in range(9): b=j/9*6.283+(j%2)*.2; h=.55 if j%2 else .38; q=.42 if j%2 else .62; lo.add([(x,y,LZ+.1),(x+math.cos(b-.28)*q*.55,y+math.sin(b-.28)*q*.55,LZ+.1+h*.6),(x+math.cos(b)*q,y+math.sin(b)*q,LZ+.1+h),(x+math.cos(b+.28)*q*.55,y+math.sin(b+.28)*q*.55,LZ+.1+h*.6)],[[0,1,2,3]])
    m.make('pads',leafmat('pad',[hexc('123d2c'),hexc('2a6a44'),hexc('4f8a58')],0,G,.1)); lo.make('lotus',emit('lotus',(.55,1,.72),L*.7) if not K else leafmat('lot',[hexc('8aa8a0'),hexc('d0e0d8')]))
    # ---- framing trees
    fx=17.6 if not port else 7.8; T=Tree(R); V=Mesh(); caps=Mesh(); stems=Mesh(); cc=[]
    for sx in (-1,1):
        x0=sx*fx; y0=-3.6 if sx<0 else -2.2
        for k in range(8): a=k/8*6.283+.2; T.m.tube([(x0+math.cos(a)*u*3.6,y0+math.sin(a)*u*3.0,1.7*(1-u)**2.2-.25) for u in np.linspace(0,1,8)],[.85*(1-u)**.8+.08 for u in np.linspace(0,1,8)],7)
        for k in range(5): a=k/5*6.283; T.m.tube([(x0+math.cos(a+u*1.3)*.62*(1-.35*u)+math.sin(u*3+sx)*.55*u,y0+math.sin(a+u*1.3)*.62*(1-.35*u),u*13) for u in np.linspace(0,1,16)],[.95-.38*u for u in np.linspace(0,1,16)],9)
        for k in range(4): T.grow((x0-sx*.2,y0,(7.2 if not port else 11.5)+k*1.5),(-sx*R.uniform(.55,1.),R.uniform(-.5,.2),.34),4.6,.34,2,.05,.5,(2,3),.7,.65)
        for k in range(8):   # glowing shelf mushrooms and floor mushrooms
            a=R.uniform(3.6,5.8); zz=R.uniform(1.4,5.8); r=R.uniform(.22,.46); caps.lathe((x0+math.cos(a)*1.38,y0+math.sin(a)*1.38,zz),[(.02,.02),(r*.8,.0),(r,.07),(r*.7,.17),(.02,.22)],12)
        for k in range(13): 
            a=R.uniform(3.3,6.1); q=R.uniform(2.6,5.2); x,y=x0+math.cos(a)*q*(1 if not port else .7),y0+math.sin(a)*q*.9; h=R.uniform(.3,.95); r=h*R.uniform(.42,.62); stems.tube([(x,y,-.1),(x+.05,y,h*.6),(x,y,h)],[h*.1,h*.075,h*.07],7); caps.lathe((x,y,h),[(.02,-.02),(r*.85,-.10*h),(r,-.02),(r*.82,r*.36),(r*.42,r*.6),(.02,r*.68)],14)
    T.m.make('frame',bark,smooth=True); c=[tuple(p) for p,q in T.tips if p.z>6.2 and (not port or abs(p.x)>4.3+max(0,14-p.z)*.5)]; leaves('framecanopy',c,[1.35]*len(c),150,.30,lf,9,.6,.9)
    e=N('cap'); nz=e.n('SeparateXYZ',i={0:e.n('NewGeometry').outputs['Normal']}).outputs[2]; caps.make('caps',e.surf(e.n('AddShader',i={0:e.n('Emission',i={'Color':(.12,1,.62),'Strength':e.math('MULTIPLY',e.ramp(nz,[(0,1.),(.9,.25)]),L*2.0)}),1:e.n('BsdfPrincipled',i={'Base Color':(.08,.30,.26),'Roughness':.4})})),smooth=True); stems.make('stems',stone('stem',hexc('6a7a70'),hexc('b0c0b0'),3))
    if not K:
        for sx in (-1,1): light('POINT',(sx*(fx-2.2),-6.4,1.4),(.15,1,.6),L*110,size=1.2)
    # vines
    m=Mesh(); lc=[]
    for k in range(16 if not port else 9):
        p=R.choice([q for q,_ in T.tips if q.z>7 and (not port or abs(q.x)>5)]); n=int(R.uniform(5,13)); pts=[p+Vector((.12*math.sin(j*.8+k),0,-j*.42)) for j in range(n)]; m.tube(pts,.025,4); lc+=[tuple(q) for q in pts]
    m.make('vines',bark); leaves('vineleaf',lc,[.16]*len(lc),7,.15,lf,3,1)
    # ---- ferns and grass
    r=np.random.RandomState(3); C=[];U=[];Vv=[]
    def fern(x,y,z,s):
        for k in range(R.randint(8,11)):
            a=R.random()*6.28; d=np.array([math.cos(a),math.sin(a),0]); sd=np.array([-d[1],d[0],0]); prev=None
            for t in np.linspace(.08,1,15):
                p=np.array([x,y,z])+d*s*t*1.15+np.array([0,0,s*(1.25*t-1.25*t*t*.95)]); w=s*.30*math.sin(math.pi*min(1,t*1.02))**.7*(1-t*.35)
                for sg in (-1,1): C.append(p+sd*sg*w*.5+np.array([0,0,-.05*s])); Vv.append((sd*sg*w*.5+d*.10*s)); U.append(d*.045*s)
    spots=[(sx*R.uniform(fx-5,fx+3),R.uniform(-9,-1)) for sx in (-1,1) for _ in range(14)] if not port else [(sx*R.uniform(5.2,8.5),R.uniform(-9,-1)) for sx in (-1,1) for _ in range(9)]
    for x,y in spots: fern(x,y,0,R.uniform(.9,1.7))
    for x in np.arange(-22,22,2.7): 
        if abs(x-bx)>3.4: fern(x+R.uniform(-1,1),R.uniform(-.6,.4),.2,R.uniform(.7,1.3))
    quads('ferns',np.array(C),np.array(U),np.array(Vv),gr,True)
    gx=[];
    for k in range(9000):
        x,y=r.uniform(-28,28),r.uniform(-25,.6); d=math.hypot(x,y-cy); 
        if d<R0+.4: continue
        if noise([[x*.33,y*.33,2]])[0]+(abs(x)/26-.55)*.9+(y>-1.5)*.35>.12: gx.append((x,y,0))
    gx=np.array(gx); h=r.uniform(.08,.27,len(gx)); a=r.rand(len(gx))*6.28; quads('grassb',gx+np.stack([0*h,0*h,h*.8-.1],1),np.stack([np.cos(a)*.075,np.sin(a)*.075,0*a],1),np.stack([r.normal(size=len(gx))*.1,r.normal(size=len(gx))*.1,h],1),gr,True)
    # ---- far shore: layered hills, cliffs with a waterfall, forest masses
    def hill(y,z0,h,sd,mat,nx=260): grid('hill',-230,230,y,y+46,nx,26,lambda X,Y: z0+h*np.clip((Y-y)/22,0,1)**.7*(.55+.9*fbm(np.stack([X*.018+sd,Y*.01,X*0],1),5)+.0)+2.2*fbm(np.stack([X*.12,Y*.12,X*0+sd],1),3)*np.clip((Y-y)/8,0,1),mat)
    hill(100,-3,9,3,rock2); hill(140,-3,22,8,rock2); hill(205,-3,40,14.6,rock2)
    c=[];rad=[]
    for k in range(520): x=R.uniform(-150,150); y=R.uniform(80,104); c.append((x,y,-1+max(0,(y-90))*.25*(1+.9*noise([[x*.03,0,7]])[0])+R.uniform(0,2.5))); rad.append(R.uniform(1.5,3.0))
    leaves('farforest',c,rad,110,.62,dark,2,.95)
    m=Mesh(); wx=-52 if not port else -24; ico(m,(wx-13,104,6),(13,9,24),5,.34,4); ico(m,(wx+10,107,1),(9,9,16),9,.34,4); ico(m,(wx,114,4),(12,8,19),12,.28,4); m.make('crag',rock2)
    m=Mesh(); m.loft([[(wx+u*2.4+.5*math.sin(z*.3+u*4),98-o+.4*math.cos(u*6),z) for u in np.linspace(-1,1,13)] for o,z in ((-5,20.6),(0,19.6),(1.2,16),(1.6,6),(2,-1.3))],close=False,cap=False)
    a=N('fall'); f=a.noise(.8,5,.6,a.n('Mapping',i={'Vector':a.pos(),'Scale':(1.6,1,.12)})); m.make('waterfall',a.surf(a.n('AddShader',i={0:a.n('Emission',i={'Color':(.6,.72,.78) if K else (.2,.9,.6),'Strength':a.math('MULTIPLY',a.ramp(f,[(.35,.15),(.7,1.)]),.5 if K else .22*L)}),1:a.n('BsdfDiffuse',i={'Color':(.5,.6,.62)})})),smooth=True)
    # mist cards over the lake
    for y,h,st in ((30,3.2,.10),(58,6,.16),(84,9,.22)):
        a=N('mist'); P=a.pos(); s=a.n('SeparateXYZ',i={0:P}); v=a.n('MapRange',i={'Value':s.outputs[2],'From Min':LZ,'From Max':h+LZ}); al=a.math('MULTIPLY',a.math('MULTIPLY',a.math('POWER',a.math('SUBTRACT',1,v,clamp=True),1.6),a.ramp(v,[(0,0.),(.34,1.)],'EASE')),a.ramp(a.noise(.05,5,.55,a.n('Mapping',i={'Vector':P,'Scale':(1,1,3)})),[(.38,0.),(.68,1.)]))
        o=obj('mist',[(-140,y,LZ),(140,y,LZ),(140,y,h+LZ),(-140,y,h+LZ)],[[0,1,2,3]],a.surf(a.n('MixShader',i={0:a.math('MULTIPLY',al,.75),1:a.n('BsdfTransparent'),2:a.n('Emission',i={'Color':(.8,.85,.9) if K else (.08,.5,.3),'Strength':st*1.6 if K else st*.55*L})}))); o.visible_shadow=False; o.visible_diffuse=False; o.visible_glossy=False
    # ---- sky: moon, stars and thin cloud (K), a breath of aurora (S)
    mx,mz,mr=(-30,54,31) if not port else (-34,112,40)
    a=N('sky'); P=a.pos(); s=a.n('SeparateXYZ',i={0:P}); d=a.n('VectorMath',operation='LENGTH',i={0:a.n('VectorMath',operation='SUBTRACT',i={0:P,1:(mx,330,mz)})}).outputs['Value']
    zz=a.n('MapRange',i={'Value':s.outputs[2],'From Min':0,'From Max':170}); wp=a.n('Mapping',i={'Vector':P,'Scale':(.006,0,.024)}); cn=a.noise(2.2,8,.58,wp,.6); cl_=a.ramp(cn,[(.46,0.),(.72,1.)],'EASE')
    if K:
        sky=a.ramp(zz,[(0,(.36,.37,.40)),(.3,(.15,.155,.175)),(1,(.04,.042,.052))]); halo=a.math('POWER',a.math('SUBTRACT',1,a.math('DIVIDE',d,170),clamp=True),3.2)
        vs=a.n('TexVoronoi'); a.set(vs,'Scale',.16); a.set(vs,'Vector',P); star=a.math('MULTIPLY',a.math('LESS_THAN',vs.outputs['Distance'],.055),a.math('MULTIPLY',a.math('POWER',a.n('SeparateXYZ',i={0:vs.outputs['Color']}).outputs[0],3),1.6)); star=a.math('MULTIPLY',star,a.math('SUBTRACT',1,cl_))
        lit=a.math('ADD',a.math('MULTIPLY',halo,.85),a.math('MULTIPLY',cl_,a.math('ADD',.10,a.math('MULTIPLY',halo,.9)))); c=a.mix(1.,sky,a.math('ADD',lit,star),'ADD'); mm=a.math('SUBTRACT',1,a.math('SMOOTHSTEP',d,mr-.7,mr+.7) if False else a.n('MapRange',i={'Value':d,'From Min':mr-.6,'From Max':mr+.5}))
        cr=a.ramp(a.math('ADD',a.math('MULTIPLY',a.noise(.045,6,.55,P),.75),a.math('MULTIPLY',a.noise(.02,2,.5,P),.25)),[(.40,(.42,.45,.52)),(.5,(.74,.76,.80)),(.60,(1,1,.98))]); edge=a.math('ADD',.72,a.math('MULTIPLY',a.math('POWER',a.math('DIVIDE',d,mr,clamp=True),4),.28))
        c=a.mix(mm,c,a.mix(1.,a.mix(1.,cr,edge,'MULTIPLY'),1.7,'MULTIPLY')); c=a.mix(a.math('MULTIPLY',a.math('MULTIPLY',cl_,mm),.35),c,(.5,.5,.55)); st=1.
    else:
        wv=a.n('Mapping',i={'Vector':P,'Scale':(.012,0,.0016)}); au=a.math('ADD',a.math('MULTIPLY',a.noise(3.2,5,.6,wv,1.2),1.),0); band=a.math('MULTIPLY',a.ramp(au,[(.44,0.),(.70,1.)],'EASE'),a.ramp(zz,[(.12,0.),(.38,1.),(.95,.12)],'EASE')); c=a.mix(zz,(.12,1,.5),(.2,.6,.9)); c=a.mix(1.,c,a.math('ADD',band,.02),'MULTIPLY') if S else (0,0,0,1); st=1.
        mm=a.math('SUBTRACT',1,a.n('MapRange',i={'Value':d,'From Min':mr-.6,'From Max':mr+.5})); cr=a.ramp(a.math('ADD',a.math('MULTIPLY',a.noise(.045,6,.55,P),.75),a.math('MULTIPLY',a.noise(.02,2,.5,P),.25)),[(.40,(.07,.08,.10)),(.5,(.20,.21,.22)),(.60,(.42,.42,.39))]); halo=a.math('MULTIPLY',a.math('POWER',a.math('SUBTRACT',1,a.math('DIVIDE',d,120),clamp=True),4),.22)
        c=a.mix(1.,a.mix(1.,c,a.mix(mm,(0,0,0),cr),'ADD'),a.math('MULTIPLY',halo,a.math('ADD',.5,cl_)),'ADD')
    sk=obj('sky',[(-600,330,-60),(600,330,-60),(600,330,460),(-600,330,460)],[[0,1,2,3]],a.surf(a.n('Emission',i={'Color':c,'Strength':st}))); sk.visible_diffuse=False; sk.visible_shadow=False
    w=bpy.context.scene.world; w.use_nodes=True; bg=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    if not any(l.to_node.type=='OUTPUT_WORLD' for l in w.node_tree.links): o=w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0],o.inputs[0])
    if K: bg.inputs[0].default_value=(.8,.85,.95,1); bg.inputs[1].default_value=.30; light('SUN',(mx*2.6,190,120),(1,1,1),3.6,(0,0,0),.05); light('AREA',(14,-32,22),(1,1,1),750,(0,-4,0),16); light('AREA',(-6 if not port else -3,-16,12),(1,1,1),420,(fx*1.0,-3,6),6); light('AREA',(6 if not port else 3,-16,12),(1,1,1),420,(-fx*1.0,-3,6),6)
    else: bg.inputs[0].default_value=(.12,.8,.45,1); bg.inputs[1].default_value=.05*L
    if S: light('SUN',(20,60,70),(.3,1,.6),2.0,(0,0,0),.3); light('POINT',(0,cy,2.4),G,900,size=2)
    if port: cam((0,-19.5,6.6),(0,20,6.2),47)
    else: cam((0,-33,4.9),(0,0,2.45),70)
if __name__=='__main__':
    a=sys.argv[1:]; view,PASS,W,spp=a[0],a[1],int(a[2]),int(a[3]); H=round(W/2.3) if view=='L' else round(W*1.55)
    t=time.time(); reset(W,H,spp); build('K' if PASS=='Z' else PASS,view); print('BUILT RENDER',round(time.time()-t,1)); PASS=='Z' and zpass(); render(f'/home/claude/art/out/calm-{view}-{PASS}.exr')
