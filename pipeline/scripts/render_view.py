import numpy as np, sys
from PIL import Image
P=np.fromfile('pos.bin',np.float32).reshape(-1,3); UV=np.fromfile('uv.bin',np.float32).reshape(-1,2); I=np.fromfile('idx.bin',np.uint32).reshape(-1,3)
tex=np.asarray(Image.open('color.webp').convert('RGB')).astype(np.float32); th,tw=tex.shape[:2]
def render(out, yaw=0.0, center=None, span=None, W=900, H=900, grid=False):
    # orthographic view from +z rotated by yaw around y; returns image + mapping
    c,s=np.cos(yaw),np.sin(yaw)
    R=np.array([[c,0,s],[0,1,0],[-s,0,c]])
    Q=P@R.T
    if center is None: center=(Q.min(0)+Q.max(0))/2
    if span is None: span=(Q.max(0)-Q.min(0))[:2].max()*1.05
    sc=W/span
    X=(Q[:,0]-center[0])*sc+W/2; Y=H/2-(Q[:,1]-center[1])*sc; Z=Q[:,2]
    uvb=np.full((H,W,2),-1.0); pb=np.zeros((H,W,3)); img=np.full((H,W,3),40,np.float32); zb=np.full((H,W),-1e9)
    for t in I:
        x=X[t];y=Y[t];z=Z[t]
        x0,x1=int(max(0,np.floor(x.min()))),int(min(W-1,np.ceil(x.max())));y0,y1=int(max(0,np.floor(y.min()))),int(min(H-1,np.ceil(y.max())))
        if x0>x1 or y0>y1: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        d=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2])
        if abs(d)<1e-9: continue
        a=((y[1]-y[2])*(xs-x[2])+(x[2]-x[1])*(ys-y[2]))/d; b=((y[2]-y[0])*(xs-x[2])+(x[0]-x[2])*(ys-y[2]))/d; g=1-a-b
        m=(a>=0)&(b>=0)&(g>=0)
        if not m.any(): continue
        zz=a*z[0]+b*z[1]+g*z[2]
        sub=zb[y0:y1+1,x0:x1+1]; m&=zz>sub
        if not m.any(): continue
        sub[m]=zz[m]
        u=a*UV[t[0],0]+b*UV[t[1],0]+g*UV[t[2],0]; v=a*UV[t[0],1]+b*UV[t[1],1]+g*UV[t[2],1]
        tx=np.clip((u%1)*tw,0,tw-1).astype(int); ty=np.clip((v%1)*th,0,th-1).astype(int)
        img[y0:y1+1,x0:x1+1][m]=tex[ty[m],tx[m]]
        uvb[y0:y1+1,x0:x1+1][m]=np.stack([u[m],v[m]],-1)
        pb[y0:y1+1,x0:x1+1][m]=(a[...,None]*P[t[0]]+b[...,None]*P[t[1]]+g[...,None]*P[t[2]])[m]
    im=Image.fromarray(img.astype(np.uint8))
    if grid:
        from PIL import ImageDraw
        dr=ImageDraw.Draw(im)
        for k in range(11):
            px=k*W/10; dr.line([(px,0),(px,H)],fill=(0,255,0)); dr.text((px+2,2),f"{center[0]-span/2+k*span/10:.3f}",fill=(0,255,0))
            py=k*H/10; dr.line([(0,py),(W,py)],fill=(0,255,0)); dr.text((2,py+2),f"{center[1]+span/2-k*span/10:.3f}",fill=(0,255,0))
    im.save(out); np.save(out+'.uv.npy',uvb); np.save(out+'.p.npy',pb); return center,span
print(P.min(0),P.max(0))
if __name__=='__main__':
    # run inside the folder dump.mjs wrote: front + side views with a coordinate grid (mesh units)
    print(render('front.png',grid=True)); print(render('side.png',yaw=np.pi/2,grid=True))
