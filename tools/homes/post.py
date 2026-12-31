import numpy as np, sys
from PIL import Image
def tm(x,e=1.0):
    x=np.maximum(x*e,0); lum=x.max(2,keepdims=True); x=x+ (np.maximum(lum-1.2,0))*.10   # hot cores go toward white
    a,b,c,d,ee=2.51,.03,2.43,.59,.14; y=np.clip((x*.72*(a*x*.72+b))/(x*.72*(c*x*.72+d)+ee),0,1); return y**(1/2.2)
def save(a,p,**k): Image.fromarray((np.clip(a,0,1)*255+.5).astype(np.uint8)).save(p,**k)
