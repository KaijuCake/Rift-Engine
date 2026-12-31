import bpy, math, numpy as np, random, sys, os, time
from mathutils import Vector, Matrix
# ---------- noise (vectorised)
_rs = np.random.RandomState(7); _P = _rs.permutation(256); _P = np.concatenate([_P,_P,_P]); _G = _rs.normal(size=(256,3)); _G/=np.linalg.norm(_G,axis=1)[:,None]
def noise(p):
    p=np.asarray(p,float); i=np.floor(p).astype(int); f=p-i; i&=255; u=f*f*f*(f*(f*6-15)+10); r=0
    for dx in (0,1):
        for dy in (0,1):
            for dz in (0,1):
                h=_P[(_P[(_P[(i[:,0]+dx)&255]+i[:,1]+dy)&255]+i[:,2]+dz)&255]
                g=_G[h]; d=f-np.array([dx,dy,dz]); w=(u[:,0] if dx else 1-u[:,0])*(u[:,1] if dy else 1-u[:,1])*(u[:,2] if dz else 1-u[:,2])
                r=r+w*(g*d).sum(1)
    return r*1.5
def fbm(p,o=5,l=2.0,g=.5):
    p=np.asarray(p,float); a=1; s=0; t=0
    for k in range(o): s=s+a*noise(p*l**k+k*17.3); t+=a; a*=g
    return s/t
def ridged(p,o=5): 
    p=np.asarray(p,float); a=1;s=0;t=0
    for k in range(o): s=s+a*(1-np.abs(noise(p*2.0**k+k*9.1))*2); t+=a; a*=.5
    return s/t
# ---------- scene
def reset(W,H,spp=48,scale=100):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=spp; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'
    c.max_bounces=5; c.diffuse_bounces=2; c.glossy_bounces=3; c.transparent_max_bounces=24; c.use_adaptive_sampling=True; c.adaptive_threshold=.03; c.sample_clamp_indirect=4; c.caustics_reflective=False; c.caustics_refractive=False
    s.render.resolution_x=W; s.render.resolution_y=H; s.render.resolution_percentage=scale; s.view_settings.view_transform='Standard'
    s.world=bpy.data.worlds.new('w'); return s
def cam(loc,look,fov,shift=(0,0)):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('cam',c); bpy.context.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.sensor_fit='HORIZONTAL'; c.angle=math.radians(fov); c.shift_x,c.shift_y=shift; c.clip_end=2000; bpy.context.scene.camera=o; return o
def obj(name,v,f,mat=None,smooth=False,bevel=0,seg=2):
    m=bpy.data.meshes.new(name); m.from_pydata(np.asarray(v,float).tolist() if isinstance(v,np.ndarray) else v,[],f if isinstance(f,list) else f.tolist()); m.update()
    o=bpy.data.objects.new(name,m); bpy.context.collection.objects.link(o)
    if mat: m.materials.append(mat)
    if smooth: m.polygons.foreach_set('use_smooth',np.ones(len(m.polygons),bool))
    if bevel:
        b=o.modifiers.new('b','BEVEL'); b.width=bevel; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=math.radians(35)
        if seg>1: b.harden_normals=False
    return o
class Mesh:
    def __init__(s): s.v=[]; s.f=[]; s.n=0
    def add(s,v,f): s.v.extend(map(tuple,v)); s.f.extend([[i+s.n for i in q] for q in f]); s.n+=len(v)
    def prism(s,x,y,z0,z1,r,n=6,rot=0,top=1.0,jit=0,tilt=(0,0)):
        a=[rot+i/n*2*math.pi for i in range(n)]
        lo=[(x+math.cos(t)*r,y+math.sin(t)*r,z0) for t in a]; hi=[(x+math.cos(t)*r*top,y+math.sin(t)*r*top,z1+math.cos(t)*tilt[0]*r+math.sin(t)*tilt[1]*r) for t in a]
        s.add(lo+hi,[[i,(i+1)%n,n+(i+1)%n,n+i] for i in range(n)]+[list(range(n,2*n)),list(range(n))[::-1]])
    def box(s,c,d,rz=0,M=None):
        x,y,z=[q/2 for q in d]; pts=[(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
        R=M or Matrix.Rotation(rz,3,'Z'); pts=[tuple(R@Vector(p)+Vector(c)) for p in pts]
        s.add(pts,[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]])
    def loft(s,rings,close=True,cap=True):
        n=len(rings[0]); v=[p for r in rings for p in r]; f=[]
        for k in range(len(rings)-1):
            for i in range(n if close else n-1): j=(i+1)%n; f.append([k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i])
        if cap: f+= [list(range(n))[::-1],[ (len(rings)-1)*n+i for i in range(n)]]
        s.add(v,f)
    def lathe(s,c,prof,n=24,sx=1,sy=1,rot=0): s.loft([[(c[0]+math.cos(rot+i/n*6.28318)*r*sx,c[1]+math.sin(rot+i/n*6.28318)*r*sy,c[2]+z) for i in range(n)] for r,z in prof])
    def tube(s,pts,rad,n=8,cap=True):
        pts=[Vector(p) for p in pts]; rings=[]; up=Vector((0,0,1)); pn=None
        for i,p in enumerate(pts):
            t=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
            if pn is None: a=t.cross(up if abs(t.z)<.9 else Vector((1,0,0))).normalized()
            else: a=(pn-t*pn.dot(t)).normalized()
            pn=a; b=t.cross(a); r=rad[i] if hasattr(rad,'__len__') else rad
            rings.append([tuple(p+(a*math.cos(k/n*6.28318)+b*math.sin(k/n*6.28318))*r) for k in range(n)])
        s.loft(rings,cap=cap)
    def torus(s,c,R,r,M=None,n=16,m=8,sx=1):
        M=M or Matrix.Identity(3); v=[];f=[]
        for i in range(n):
            a=i/n*6.28318
            for j in range(m):
                b=j/m*6.28318; p=Vector(((R+r*math.cos(b))*math.cos(a)*sx,(R+r*math.cos(b))*math.sin(a),r*math.sin(b))); v.append(tuple(M@p+Vector(c)))
                f.append([i*m+j,((i+1)%n)*m+j,((i+1)%n)*m+(j+1)%m,i*m+(j+1)%m])
        s.add(v,f)
    def chain(s,a,b,sag,L=.5,r=.07):
        a,b=Vector(a),Vector(b); n=max(2,int((b-a).length*1.06/(L*.72))); P=[a.lerp(b,i/n)+Vector((0,0,-sag*4*(i/n)*(1-i/n))) for i in range(n+1)]
        for i in range(n):
            t=(P[i+1]-P[i]).normalized(); q=t.to_track_quat('X','Z').to_matrix()@Matrix.Rotation(math.pi/2*(i%2),3,'X'); s.torus((P[i]+P[i+1])/2,L*.32,r,q,12,6,sx=1.75)
    def make(s,name,mat,**k): return obj(name,s.v,s.f,mat,**k)
def grid(name,x0,x1,y0,y1,nx,ny,hf,mat,smooth=True):
    X,Y=np.meshgrid(np.linspace(x0,x1,nx),np.linspace(y0,y1,ny)); Z=hf(X.ravel(),Y.ravel()); v=np.stack([X.ravel(),Y.ravel(),Z],1)
    i=np.arange((ny-1)*nx).reshape(ny-1,nx)[:,:-1].ravel(); f=np.stack([i,i+1,i+nx+1,i+nx],1); return obj(name,v,f,mat,smooth)
# ---------- materials
class N:
    def __init__(s,name,out='surf'):
        s.m=bpy.data.materials.new(name); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.out=s.t.nodes.new('ShaderNodeOutputMaterial')
    def n(s,k,**kw):
        q=s.t.nodes.new('ShaderNode'+k); ins=kw.pop('i',{})
        for a,b in kw.items(): setattr(q,a,b)
        for a,b in ins.items(): s.set(q,a,b)
        return q
    def set(s,q,a,b):
        sk=q.inputs[a]
        if hasattr(b,'is_output') : s.t.links.new(b,sk)
        elif hasattr(b,'outputs'): s.t.links.new(b.outputs[0],sk)
        else:
            if sk.type=='RGBA' and not hasattr(b,'__len__'): b=(b,b,b,1)
            elif sk.type=='RGBA' and len(b)==3: b=(*b,1)
            sk.default_value=b
    def math(s,op,a,b=0,c=0,clamp=False):
        q=s.n('Math',operation=op,use_clamp=clamp); s.set(q,0,a); s.set(q,1,b)
        if op in('MULTIPLY_ADD','SMOOTHSTEP','WRAP','COMPARE'): s.set(q,2,c)
        return q
    def ramp(s,fac,stops,interp='LINEAR'):
        q=s.n('ValToRGB'); e=q.color_ramp; e.interpolation=interp
        while len(e.elements)<len(stops): e.elements.new(.5)
        for el,(p,c) in zip(e.elements,stops): el.position=p; el.color=(*c,1) if hasattr(c,'__len__') else (c,c,c,1)
        s.set(q,0,fac); return q
    def mix(s,f,a,b,mode='MIX'):
        q=s.n('MixRGB',blend_type=mode); s.set(q,0,f); s.set(q,1,a); s.set(q,2,b); return q
    def noise(s,scale,detail=4,rough=.55,vec=None,dist=0):
        q=s.n('TexNoise'); s.set(q,'Scale',scale); s.set(q,'Detail',detail); s.set(q,'Roughness',rough); s.set(q,'Distortion',dist)
        if vec: s.set(q,'Vector',vec)
        return q
    def pos(s): return s.n('NewGeometry').outputs['Position']
    def surf(s,sh): s.set(s.out,'Surface',sh); return s.m
def hexc(h): h=h.lstrip('#'); return tuple(((int(h[i:i+2],16)/255)**2.2) for i in(0,2,4))
def stone(name,dark,light,scale=1.0,rough=.7,bump=.35,edge=.6,moss=None,metal=0,spec=.4):
    a=N(name); P=a.pos(); n1=a.noise(.55*scale,5,.6,P); n2=a.noise(3.2*scale,6,.65,P)
    c=a.mix(a.ramp(n1,[(.35,0.),(.65,1.)]),dark,light); c=a.mix(.35,c,a.ramp(n2,[(.3,.0),(.7,1.)]),'OVERLAY')
    pt=a.n('NewGeometry').outputs['Pointiness']; c=a.mix(a.math('MULTIPLY',a.ramp(pt,[(.51,0.),(.56,1.)]),edge),c,tuple(min(1,q*2.6+.03) for q in light))
    c=a.mix(a.math('MULTIPLY',a.ramp(pt,[(.42,1.),(.49,0.)]),.7),c,(.003,.003,.004))
    if moss:
        nz=a.n('SeparateXYZ',i={0:a.n('NewGeometry').outputs['Normal']}).outputs[2]; mk=a.math('MULTIPLY',a.ramp(nz,[(.35,0.),(.8,1.)]),a.ramp(a.noise(1.3*scale,6,.6,P),[(.42,0.),(.58,1.)])); c=a.mix(mk,c,a.mix(n2,moss[0],moss[1]))
    b=a.n('Bump',i={'Strength':bump,'Distance':.12/scale,'Height':a.noise(4.5*scale,8,.65,P)})
    p=a.n('BsdfPrincipled',i={'Base Color':c,'Roughness':rough,'Normal':b,'Metallic':metal,'Specular IOR Level':spec}); return a.surf(p)
def emit(name,col,st):
    a=N(name); return a.surf(a.n('Emission',i={'Color':col,'Strength':st}))
def light(kind,loc,col,power,look=None,size=1,name='L'):
    l=bpy.data.lights.new(name,kind); l.color=col; l.energy=power
    if kind=='AREA': l.size=size
    elif kind=='SUN': l.angle=size
    else: l.shadow_soft_size=size
    o=bpy.data.objects.new(name,l); bpy.context.collection.objects.link(o); o.location=loc
    if look: o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    return o
def render(path,z=False):
    s=bpy.context.scene; r=s.render; r.filepath=path; r.image_settings.file_format='OPEN_EXR'; r.image_settings.color_depth='16'; t=time.time(); bpy.ops.render.render(write_still=True); print('RENDER',path,round(time.time()-t,1),'s',flush=True)
def zpass():
    a=N('z'); d=a.n('CameraData').outputs['View Distance']; m=a.surf(a.n('Emission',i={'Color':(1,1,1),'Strength':a.math('DIVIDE',d,400)}))
    s=bpy.context.scene; s.view_layers[0].material_override=m; s.cycles.use_denoising=False; s.cycles.samples=8; s.cycles.max_bounces=0
    for o in list(bpy.data.objects):
        if o.type=='LIGHT' or o.name.startswith('mist'): bpy.data.objects.remove(o)
def load(path):
    im=bpy.data.images.load(path); w,h=im.size; a=np.empty(w*h*im.channels,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,im.channels)[::-1,:,:3].copy(); bpy.data.images.remove(im); return a
