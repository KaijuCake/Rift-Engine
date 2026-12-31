from lib import *
def attr(o,name,vals):
    a=o.data.color_attributes.new(name,'FLOAT_COLOR','POINT'); c=np.ones((len(vals),4),np.float32); c[:,:3]=np.asarray(vals)[:,None] if np.ndim(vals)==1 else vals; a.data.foreach_set('color',c.ravel())
def lava_mat(name,scale,st,hot=.5,speed=0,stretch=(1,1,1)):
    a=N(name); mp=a.n('Mapping',i={'Vector':a.pos(),'Scale':stretch}); n=a.noise(scale,6,.55,mp,1.2); v=a.n('TexVoronoi',feature='DISTANCE_TO_EDGE'); a.set(v,'Scale',scale*1.5); w=a.mix(.25,mp,a.noise(scale*2,3,.5,mp).outputs['Color']); a.set(v,'Vector',w)
    f=a.math('ADD',a.math('MULTIPLY',a.math('SUBTRACT',1,a.math('MULTIPLY',v.outputs['Distance'],5,clamp=True)),.55),a.math('MULTIPLY',n,1.0)); f=a.math('SUBTRACT',f,1-hot)
    c=a.ramp(f,[(0.,(.004,.002,.002)),(.18,(.05,.004,.001)),(.36,(.75,.05,.004)),(.55,(1.,.2,.02)),(.78,(1.,.52,.12)),(1.,(1.,.86,.5))])
    e=a.n('Emission',i={'Color':c,'Strength':st}); d=a.n('BsdfPrincipled',i={'Base Color':(.012,.009,.009),'Roughness':.5}); return a.surf(a.n('AddShader',i={0:e,1:d}))
def flame(m,c,h,r,R):
    for k in range(5):
        a=R.random()*6.28; q=r*.55*(k>0); hh=h*(1 if k==0 else .45+.35*R.random()); rr=r*(.62 if k==0 else .34); x,y=c[0]+math.cos(a)*q,c[1]+math.sin(a)*q; ph=R.random()*6
        m.loft([[(x+math.cos(i/10*6.283)*rr*w+math.sin(t*4+ph)*.16*t*h,y+math.sin(i/10*6.283)*rr*w,c[2]+t*hh) for i in range(10)] for t,w in [(0,.55),(.12,.95),(.28,1),(.45,.78),(.62,.5),(.8,.24),(1,.02)]])
def basalt(m,R,cx,cy,rx,ry,base,hfun,r=1.25,n=6,jit=.12):
    dx=r*1.5; dy=r*math.sqrt(3); 
    for i in range(int(-rx/dx)-1,int(rx/dx)+2):
        for j in range(int(-ry/dy)-1,int(ry/dy)+2):
            x=cx+i*dx; y=cy+j*dy+(i%2)*dy/2; q=((x-cx)/rx)**2+((y-cy)/ry)**2
            if q>1: continue
            h=hfun(x,y,q)
            if h<=base+.2: continue
            m.prism(x+R.uniform(-jit,jit),y+R.uniform(-jit,jit),base,h+R.uniform(-.5,.5)*r,r*R.uniform(.9,1.0),6,0,R.uniform(.9,.99),tilt=(R.uniform(-.16,.16),R.uniform(-.16,.16)))
def build(PASS,view):
    """PASS: K = weather light only (neutral), F = fire, S = surge (eruption)"""
    R=random.Random(4); F=PASS=='F'; K=PASS=='K'; S=PASS=='S'; L=1.0 if F else (.0 if K else 1.6)
    port=view=='P'
    rock=stone('basalt',hexc('1d1a20'),hexc('4a424a'),.6,.62,.5,.75); rock2=stone('basalt2',hexc('17141b'),hexc('39323b'),.25,.7,.5,.5)
    wall=stone('wall',hexc('2a2227'),hexc('5d4e4f'),.8,.6,.45,.9); tile=stone('tile',hexc('221d23'),hexc('544a50'),.8,.42,.35,.9,spec=.6)
    bronze=stone('bronze',hexc('4a2a14'),hexc('b07a3a'),1.4,.36,.2,1.0,metal=.85); iron=stone('iron',hexc('1b1b20'),hexc('54545e'),1.6,.38,.25,1.0,metal=.8)
    lava=lava_mat('lava',.075,L*1.9,.56); fall=lava_mat('fall',.5,L*2.6,.74,stretch=(1.6,1.6,.13)); seam=lava_mat('seam',.16,L*2.2,.50)
    # ---- terrace: hex pavers over glowing seams
    m=Mesh(); r=1.35; dx=r*1.5+.07; dy=r*math.sqrt(3)+.08
    for i in range(-17,18):
        for j in range(-14,6):
            x=i*dx; y=-7+j*dy+(i%2)*dy/2
            if y>-.2 or y<-31: continue
            m.prism(x,y,-.5,R.uniform(-.05,.05),r*.985,6,0,.985,tilt=(R.uniform(-.018,.018),R.uniform(-.018,.018)))
    m.make('tiles',tile,bevel=.05)
    obj('under',[(-36,-32,-.22),(36,-32,-.22),(36,0,-.22),(-36,0,-.22)],[[0,1,2,3]],seam)
    # parapet with posts
    m=Mesh(); 
    for x in np.arange(-30,30.1,1.5): m.box((x+R.uniform(-.03,.03),0.1,.28),(1.44,.9,.62+R.uniform(-.04,.04)))
    for x in np.arange(-30,30.1,1.5): m.box((x,0.1,.70),(1.47,1.15,.22))
    m.make('parapet',wall,bevel=.06)
    m=Mesh()
    for x in (-24,-12,-6,6,12,24):
        m.box((x,0,.6),(1.5,1.5,1.5)); m.box((x,0,1.5),(1.8,1.8,.3)); m.prism(x,0,1.62,2.5,.75,4,math.pi/4,.12)
    m.make('posts',wall,bevel=.07)
    m=Mesh(); m.box((0,-19,-6),(80,38,10)); m.make('mass',rock2)
    # ---- frame pillars left and right
    m=Mesh(); b=Mesh(); ch=Mesh(); px=7.6 if port else 17.6
    for sx in (-1,1):
        x=sx*px; y=-3.2
        m.prism(x,y,-.2,.9,2.0,8,.39,.96); m.prism(x,y,.9,1.4,1.7,8,.39,.9); m.prism(x,y,1.4,13,1.28,8,.39,.92); 
        for k in range(8):
            a=.39+k/8*6.283+.39; m.box((x+math.cos(a)*1.28,y+math.sin(a)*1.28,7),(.32,.32,11.5),a)
        for z in (2.6,6.4,10.2): b.prism(x,y,z,z+.42,1.62,8,.39,1); b.prism(x,y,z+.1,z+.32,1.72,8,.39,1)
    m.make('pillars',wall,bevel=.07); b.make('bands',bronze,bevel=.05)
    # ---- braziers
    br=Mesh(); fl=Mesh(); spots=[(-px+3.6,-4.2),(px-3.6,-4.2)]
    for x,y in spots:
        br.lathe((x,y,0),[(.75,0),(.75,.15),(.34,.35),(.2,.7),(.2,1.5),(.34,1.66),(.9,1.95),(1.15,2.3),(1.22,2.32),(1.08,2.25),(.7,2.05)],12); 
        for k in range(6): a=k/6*6.283; br.tube([(x+math.cos(a)*1.1,y+math.sin(a)*1.1,2.2),(x+math.cos(a)*1.32,y+math.sin(a)*1.32,2.6),(x+math.cos(a)*1.22,y+math.sin(a)*1.22,2.95)],[.08,.06,.015],6)
        if not K: flame(fl,(x,y,2.05),2.3,1.0,R)
    br.make('brazier',iron,smooth=False)
    if not K:
        a=N('flame'); z=a.n('SeparateXYZ',i={0:a.pos()}).outputs[2]; t=a.n('MapRange',i={'Value':z,'From Min':2.1,'From Max':4.4}); fr=a.n('LayerWeight',i={'Blend':.35}).outputs['Facing']
        c=a.ramp(t,[(0,(1,.6,.18)),(.3,(1,.34,.04)),(.7,(1,.10,.01)),(1,(.5,.02,.0))]); e=a.n('Emission',i={'Color':c,'Strength':a.math('MULTIPLY',a.math('SUBTRACT',1.2,fr),L*3.2)})
        fl.make('flames',a.surf(a.n('MixShader',i={0:a.math('MULTIPLY',fr,.8),1:e,2:a.n('BsdfTransparent')})),smooth=True)
        for x,y in spots: light('POINT',(x,y-.2,3.6),(1,.42,.12),L*260,size=.6)
    # ---- anvil with a glowing blade, and ingots
    ax=-9.6 if not port else -3.7; ay=-9.5 if not port else -7.2; m=Mesh(); q=Mesh(); g=Mesh()
    m.prism(ax,ay,0,.75,1.25,8,.39,.9)
    prof=[(-.62,.0),(-.62,.18),(-.36,.42),(-.36,.72),(-.7,.98),(-.7,1.35),(.7,1.35),(.7,.98),(.36,.72),(.36,.42),(.62,.18),(.62,0)]
    q.loft([[(ax+u*1.0*s,ay+yy,.75+z) for u,z in prof] for yy,s in ((-.5,1),(.5,1))])
    q.loft([[(ax-.7-t*1.25,ay+math.cos(k/8*6.283)*.45*w,.75+1.17-.02*t+math.sin(k/8*6.283)*.17*w) for k in range(8)] for t,w in ((0,1),(.35,.92),(.7,.6),(1,.08))]); q.box((ax+.95,ay,2.0),(.6,.85,.2))
    m.make('plinth',wall,bevel=.06); q.make('anvil',iron,bevel=.04)
    M=Matrix.Rotation(.10,3,'Y')@Matrix.Rotation(.35,3,'Z'); T=lambda x,y,z: tuple(M@Vector((x,y,z))+Vector((ax,ay,2.05)))
    g.loft([[T(w*xx,w*yy*.5,z) for xx,yy in ((-.27,0),(0,-.16),(.27,0),(0,.16))] for z,w in ((-.1,1.0),(1.6,1.08),(3.0,1.18))])
    hh=Mesh(); hh.loft([[T(x,yy*w,3.12+zz*w+abs(x)*.22) for yy,zz in ((-.16,-.13),(.16,-.13),(.16,.13),(-.16,.13))] for x,w in ((-1.15,.35),(-.75,.9),(0,1.35),(.75,.9),(1.15,.35))]); hh.loft([[T(math.cos(k/8*6.283)*.1,math.sin(k/8*6.283)*.1,z) for k in range(8)] for z in (3.2,4.25)]); hh.loft([[T(math.cos(k/8*6.283)*q_,math.sin(k/8*6.283)*q_,z) for k in range(8)] for z,q_ in ((4.2,.1),(4.32,.24),(4.5,.24),(4.62,.08))]); hh.make('hilt',bronze,bevel=.03)
    bl=N('blade'); Z_=bl.n('SeparateXYZ',i={0:bl.pos()}).outputs[2]; c=bl.ramp(bl.n('MapRange',i={'Value':Z_,'From Min':2.0,'From Max':5.0}),[(0,(1,.75,.32)),(.35,(1,.36,.05)),(.75,(.5,.05,.008)),(1,(.08,.01,.004))]); g.make('blade',bl.surf(bl.n('AddShader',i={0:bl.n('Emission',i={'Color':c,'Strength':L*2.4}),1:bl.n('BsdfPrincipled',i={'Base Color':(.3,.3,.34),'Metallic':1,'Roughness':.28})})))
    if not K: light('POINT',(ax,ay-.9,3.2),(1,.45,.14),L*60,size=.4)
    # hammer leaning on the plinth
    m=Mesh(); h=Mesh(); h0=Vector((ax+2.3,ay-.6,.0)); h1=Vector((ax+1.15,ay-.35,2.1)); m.tube([h0,h1],.085,8); d=(h1-h0).normalized(); M=d.to_track_quat('Z','Y').to_matrix(); h.box(tuple(h1),(1.15,.6,.6),M=M); h.box(tuple(h1),(.35,.68,.68),M=M)
    m.make('haft',bronze); h.make('head',iron,bevel=.06)
    ix=9.4 if not port else 2.7; m=Mesh(); 
    for k,(x,y,z,rz) in enumerate([(0,0,.2,.1),(.75,.05,.2,.05),(1.5,-.02,.2,.12),(.4,.0,.55,.16),(1.12,.04,.55,.02),(.75,0,.9,.1)]): 
        Mx=Matrix.Rotation(rz,3,'Z'); 
        m.loft([[tuple(Mx@Vector((xx*s,yy*1.0,zz))+Vector((ix+x,ay+.4+y+(1.6 if port else 0),z))) for xx,yy in ((-.32,-.75),(.32,-.75),(.32,.75),(-.32,.75))] for zz,s in ((-.17,1),(.17,.72))])
    ig=N('ingot'); n=ig.noise(1.2,3,.5,ig.pos()); m.make('ingots',ig.surf(ig.n('AddShader',i={0:ig.n('Emission',i={'Color':ig.ramp(n,[(.35,(.5,.03,.004)),(.65,(1,.38,.07))]),'Strength':L*2.6}),1:ig.n('BsdfPrincipled',i={'Base Color':(.3,.12,.05),'Metallic':.8,'Roughness':.4})})),bevel=.04)
    # ---- the ring set into the floor: bronze bands with a glowing groove and eight spurs
    cy=-14.5 if not port else -11.5; R0=6.4 if not port else 4.4; m=Mesh(); g=Mesh()
    ann=lambda M_,a,b,z0,z1,n=72: M_.loft([[(math.cos(k/n*6.28318)*q_,cy+math.sin(k/n*6.28318)*q_,z) for k in range(n)] for q_,z in ((a,z0),(a,z1),(b,z1),(b,z0),(a,z0))],cap=False)
    ann(m,R0,R0+.34,0,.10); ann(m,R0*.80,R0*.80+.16,0,.09); ann(g,R0*.84+.03,R0-.02,0,.055)
    for k in range(8):
        a_=k/8*6.28318+.3927; ca,sa=math.cos(a_),math.sin(a_); P_=lambda u,v,z:(ca*u-sa*v,cy+sa*u+ca*v,z)
        m.add([P_(R0+.3,-.62,.1),P_(R0+1.9,0,.07),P_(R0+.3,.62,.1),P_(R0+.3,-.62,0),P_(R0+1.9,0,0),P_(R0+.3,.62,0)],[[0,1,2],[0,3,4,1],[1,4,5,2]]); m.box(P_(R0*.92,0,.09),(R0*.15,.22,.06),a_)
        m.add([P_(R0*.78,-.4,.09),P_(R0*.56,0,.07),P_(R0*.78,.4,.09)],[[0,2,1]])
    m.make('ring',bronze,bevel=.03); g.make('groove',lava_mat('groove',.5,L*1.0,.52))
    # ---- banners on the pillars
    m=Mesh(); t=Mesh()
    for sx in (-1,1):
        x0=sx*px; W_=[ [ (x0-sx*.1+u*.95,-4.75-.12*math.sin(u*4+v*3)-.1*v,9.4-v*5.6+(.75*abs(u) if v==1 else 0)) for u in np.linspace(-1,1,13)] for v in np.linspace(0,1,14)]; m.loft(W_,close=False,cap=False); t.box((x0,-4.7,9.45),(2.5,.22,.22)); 
        t.add([(x0-.42,-5.05,7.2),(x0,-5.05,5.7),(x0+.42,-5.05,7.2),(x0,-5.05,8.1)],[[0,1,2,3]])
    m.make('banner',stone('cloth',hexc('5a0f12'),hexc('9a2420'),1.2,.85,.15,.2),smooth=True); t.make('rod',bronze)
    # ---- lava lake and flows
    obj('lake',[(-160,0,-7),(160,0,-7),(160,260,-7),(-160,260,-7)],[[0,1,2,3]],lava)
    # ---- basalt cliffs left and right, stepping back
    m=Mesh(); 
    def cl(x,y,q): 
        s=abs(x); return -8+np.interp(s+5*noise([[x*.07,y*.07,3]])[0],[20,25,30,31,42,44,60],[0,5,7,15,18,27,34])*(.75+.012*max(0,y))+4*fbm([[x*.12,y*.12,9]],3)[0]
    basalt(m,R,-50,34,33,34,-9,cl,1.15)
    basalt(m,R,56,40,33,36,-9,lambda x,y,q:cl(x-5,y,q),1.15)
    # islands
    fx,fy=(17,42) if not port else (5.5,46)
    basalt(m,R,fx,fy,13,8.5,-9,lambda x,y,q:-3.4-3.6*q**2,1.35)
    basalt(m,R,-11,30,5,4,-9,lambda x,y,q:-5+3.4*(1-q)*R.random(),1.0); basalt(m,R,2,62,7,4,-9,lambda x,y,q:-5+5*(1-q)*R.random(),1.2); basalt(m,R,-20,70,9,6,-9,lambda x,y,q:-4+9*(1-q)*R.random(),1.5)
    m.make('cliffs',rock,bevel=.09,seg=1)
    # lava falls from the cliffs
    m=Mesh()
    for x,y,w,zt in ((-28.5,42,2.6,7.5),(-36,58,3.6,15),(37,56,3.4,14)):
        sgn=1 if x<0 else -1; m.loft([[(x+u*w/2+sgn*o+.3*math.sin(z+u*3),y-1.2*o-.25*math.cos(u*5),z) for u in np.linspace(-1,1,9)] for o,z in ((-3,zt+.3),(0,zt),(.9,zt-1.2),(1.5,zt-5),(1.8,-3),(2.2,-7.2))],close=False,cap=False)
    m.make('falls',fall,smooth=True)
    if not K:
        for x,y,z in ((-24,36,0),(-30,50,6),(31,48,4),(34,30,0)): light('POINT',(x,y,z),(1,.3,.06),L*3500,size=3)
    # ---- the great hammer over its anvil, on the island
    m=Mesh(); i=Mesh(); br=Mesh(); ch=Mesh(); z0=-3.2
    for sx in (-1,1):
        x=fx+sx*7.4
        m.box((x,fy,z0+1),(4.6,5,2.2)); m.box((x,fy,z0+2.6),(3.8,4.2,1.2))
        m.loft([[(x+u*w-sx*o,fy+v*w*1.1,z0+z) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))] for z,w,o in ((3,1.55,0),(9,1.2,.35),(16.5,1.0,.8),(19.5,1.35,.9))])
        for z in (5.4,10.5,15.2): br.box((x-sx*(.1+z*.045),fy,z0+z),(3.3-z*.05,3.5-z*.05,.5))
        # horned caps
        i.loft([[(x-sx*.9+sx*(a*2.2)+u*w,fy+v*w,z0+19.3+z) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))] for a,z,w in ((0,0,1.0),(.45,1.6,.75),(1.0,3.6,.42),(1.05,5.4,.04))])
    m.box((fx,fy,z0+17.6),(16.2,2.6,2.0)); m.box((fx,fy,z0+19.0),(12.5,2.1,1.0)); br.box((fx,fy-1.35,z0+17.6),(3.4,.4,2.6)); br.prism(fx,fy-1.5,z0+16.4,z0+18.8,1.0,6,0,1)
    hz=z0+10.6; i.box((fx,fy,hz),(7.0,3.8,3.3)); i.box((fx-3.6,fy,hz),(1.0,4.3,3.8)); i.box((fx+3.6,fy,hz),(1.0,4.3,3.8)); br.box((fx,fy,hz),(1.6,4.1,3.6)); br.box((fx,fy,hz+2.2),(1.2,1.2,1.6))
    for sx in (-1,1): ch.chain((fx+sx*2.4,fy-.6,hz+1.7),(fx+sx*3.4,fy-.6,z0+16.7),0,.95,.15); ch.chain((fx+sx*4.0,fy-1,hz+1),(fx+sx*6.4,fy-1,z0+13),.4,.95,.13)
    i.loft([[(fx+u*w,fy+v*1.7,z0+z) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))] for z,w in ((.2,3.2),(1.2,2.9),(2.2,1.7),(3.4,1.7),(4.4,3.6),(5.6,3.8))])
    m.make('gantry',wall,bevel=.12); i.make('bighammer',iron,bevel=.14); br.make('trim',bronze,bevel=.07); ch.make('chains',iron)
    hot=lava_mat('hot',.35,L*3,.8); m=Mesh(); m.box((fx,fy-.1,z0+6.0),(4.6,2.0,.9)); m.box((fx,fy-1.75,z0+3.0),(1.2,.3,2.6)); m.make('workpiece',hot,bevel=.1)
    if not K: light('POINT',(fx,fy-2.6,z0+7.4),(1,.5,.16),L*3200,size=1.2); light('POINT',(fx,fy-6,-5),(1,.28,.05),L*2500,size=3)
    # ---- far keep walls + chimneys behind
    m=Mesh(); w=Mesh()
    for x,y,rr,h in ((38,92,7,30),(50,100,6,38),(27,104,5,24),(-52,110,7,30),(-40,120,5,24)):
        m.prism(x,y,-8,h*.7,rr,8,.39,.8); m.prism(x,y,h*.7,h*.74,rr*.98,8,.39,1); m.prism(x,y,h*.74,h,rr*.62,8,.39,.7)
        for k in range(3): w.box((x+(k-1)*rr*.42,y-rr*.86,h*.35),(rr*.16,.5,h*.14))
    m.make('towers',rock2,bevel=.2,seg=1); w.make('windows',emit('win',(1,.4,.08),L*3))
    # ---- the volcano
    vx,vy,VR,VH=(-34,215,125,66) if not port else (-14,225,140,118)
    th=np.linspace(math.pi*.92,math.pi*2.08,520); rr=np.linspace(0,1,230); TH,RR=np.meshgrid(th,rr); t=TH.ravel(); r_=RR.ravel()
    rd=ridged(np.stack([np.cos(t)*4.2+0,np.sin(t)*4.2,r_*1.3],1),5); f2=fbm(np.stack([np.cos(t)*14,np.sin(t)*14,r_*7],1),4)
    prof=VH*(1-r_)**1.75; cr=.105; z=prof*(1+.22*(rd-.55)*np.clip(r_*6,0,1))+f2*3.4*np.clip((r_-.1)*9,.12,1); rim=VH*(1-cr)**1.75; ins=r_<cr; z=np.where(ins,rim-6*(1-(r_/cr)**2)+f2*2,z)
    q=vx+np.cos(t)*r_*VR; yv=vy+np.sin(t)*r_*VR*.8; nx=len(th); idx=np.arange((len(rr)-1)*nx).reshape(-1,nx)[:,:-1].ravel()
    v=obj('volcano',np.stack([q,yv,z-10],1),np.stack([idx,idx+1,idx+nx+1,idx+nx],1),None,True)
    mask=np.zeros(len(t))
    for k,(a0,wd,end) in enumerate(((4.62,1.5,.95),(4.95,1.0,.7),(4.3,.95,.62),(5.3,.8,.5),(4.05,.6,.42),(4.78,.6,.5))):
        a=a0+.16*np.interp(r_,rr,fbm(np.stack([rr*7,rr*0+k*3.1,rr*0],1),3))*3+ (a0-4.7)*.25*r_; d=np.abs(t-a)*np.maximum(r_,.03)*VR; mask=np.maximum(mask,np.exp(-(d/(wd*(1+1.5*r_)))**2)*np.clip((end-r_)*9,0,1)*np.clip((r_-cr*.8)*60,0,1))
    mask=np.maximum(mask,np.exp(-((r_-cr)/.012)**2)*.9); mask=np.where(ins,1,mask); attr(v,'lava',np.clip(mask*(1+.6*f2),0,1))
    a=N('volc'); at=a.n('Attribute',attribute_name='lava').outputs['Fac']; P=a.pos(); base=a.mix(a.ramp(a.noise(.05,6,.6,P),[(.35,0.),(.65,1.)]),hexc('241c22'),hexc('4a3a3e')); bp=a.n('Bump',i={'Strength':.6,'Distance':2.5,'Height':a.noise(.12,8,.65,P)}); e=a.n('Emission',i={'Color':a.ramp(at,[(0,(0,0,0)),(.25,(.35,.02,.002)),(.6,(1,.22,.03)),(1,(1,.62,.2))]),'Strength':L*3.2})
    v.data.materials.append(a.surf(a.n('AddShader',i={0:a.n('BsdfPrincipled',i={'Base Color':base,'Roughness':.9,'Normal':bp}),1:e})))
    top=(vx,vy-4,rim-10)
    if not K: light('POINT',(vx,vy-6,rim+10),(1,.35,.08),L*160000,size=8); light('POINT',(vx+8,vy-60,60),(1,.25,.05),L*30000,size=10)
    # ---- sky: painted smoke on a far wall. K keeps it neutral, F lights the plume from the crater
    a=N('sky'); P=a.pos(); s=a.n('SeparateXYZ',i={0:P}); 
    rel=a.n('VectorMath',operation='SUBTRACT',i={0:P,1:(vx,330,rim+26)}); rs=a.n('VectorMath',operation='MULTIPLY',i={0:rel,1:(1,0,1.0)})
    wp=a.n('VectorMath',operation='ADD',i={0:a.n('Mapping',i={'Vector':P,'Scale':(.010,.0,.020),'Rotation':(0,.25,0)}),1:a.n('VectorMath',operation='SCALE',i={0:a.noise(.012,4,.6,P).outputs['Color'],'Scale':.55})})
    n1=a.noise(1.5,9,.6,wp); n2=a.noise(3.6,9,.62,wp); bil=a.math('ADD',a.math('MULTIPLY',n1,.7),a.math('MULTIPLY',n2,.3)); cl_=a.ramp(bil,[(.36,0.),(.5,.35),(.66,1.)],'EASE')
    zz=a.n('MapRange',i={'Value':s.outputs[2],'From Min':0,'From Max':230})
    if K: col=a.mix(cl_,a.ramp(zz,[(0,(.42,.42,.44)),(.45,(.16,.16,.18)),(1,(.05,.05,.06))]),a.ramp(zz,[(0,(.62,.62,.62)),(.5,(.34,.34,.36)),(1,(.12,.12,.13))])); st=1.0
    else:
        d=a.n('VectorMath',operation='LENGTH',i={0:rs}).outputs['Value']; sx=a.n('SeparateXYZ',i={0:rel}); 
        wv=a.math('ADD',sx.outputs[0],a.math('MULTIPLY',a.math('SUBTRACT',n2,.5),90)); wid=a.math('ADD',20,a.math('MULTIPLY',a.math('MAXIMUM',sx.outputs[2],0),.75)); pl=a.math('POWER',a.math('SUBTRACT',1,a.math('DIVIDE',a.math('ABSOLUTE',wv),wid),clamp=True),1.2)
        up=a.math('SUBTRACT',1,a.math('DIVIDE',a.math('ABSOLUTE',sx.outputs[2]),130 if F else 260),clamp=True); glow=a.math('MULTIPLY',a.math('POWER',a.math('SUBTRACT',1,a.math('DIVIDE',d,210 if F else 300),clamp=True),2.6),a.math('ADD',.35,cl_)); 
        f=a.math('ADD',a.math('MULTIPLY',a.math('MULTIPLY',pl,up),a.math('ADD',.15,a.math('MULTIPLY',cl_,1.1))),a.math('MULTIPLY',glow,.55))
        hz=a.math('MULTIPLY',a.math('POWER',a.math('SUBTRACT',1,zz,clamp=True),7),.35); f=a.math('ADD',f,hz)
        col=a.ramp(f,[(0,(.012,.002,.002)),(.18,(.11,.010,.006)),(.42,(.55,.06,.012)),(.7,(1,.26,.04)),(1,(1,.66,.24))]); st=1.15 if F else 2.0
    sk=obj('sky',[(-500,330,-60),(500,330,-60),(500,330,420),(-500,330,420)],[[0,1,2,3]],a.surf(a.n('Emission',i={'Color':col,'Strength':st}))); sk.visible_diffuse=False; sk.visible_shadow=False
    # ---- lights per pass
    w=bpy.context.scene.world; w.use_nodes=True; bg=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    if not any(l.to_node.type=='OUTPUT_WORLD' for l in w.node_tree.links): 
        o=w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0],o.inputs[0])
    if K:
        bg.inputs[0].default_value=(.8,.8,.85,1); bg.inputs[1].default_value=.35
        light('SUN',(-60,110,75),(1,1,1),3.6,(0,0,0),.06); light('AREA',(16,-30,22),(1,1,1),900,(0,-4,0),16)
    else:
        bg.inputs[0].default_value=(1,.22,.08,1); bg.inputs[1].default_value=.10 if F else .16
        light('AREA',(0,30,-4),(1,.32,.08),L*2200,(0,-2,2),20)  # the lake's glow on everything facing it
    if S: light('SUN',(vx,vy,95),(1,.42,.14),2.6,(0,0,0),.08)
    if view=='P': cam((0,-19.5,6.6),(0,20,6.2),47)
    else: cam((0,-33,4.9),(0,0,2.45),70)
if __name__=='__main__':
    a=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
    view,PASS,W,spp=a[0],a[1],int(a[2]),int(a[3]); H=round(W/2.3) if view=='L' else round(W*1.55)
    reset(W,H,spp); build('K' if PASS=='Z' else PASS,view); PASS=='Z' and zpass(); render(f'/home/claude/art/out/fury-{view}-{PASS}.exr')
