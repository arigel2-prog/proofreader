from PIL import Image, ImageDraw
import sys, os
def icon(size, path):
    s = size*4
    im = Image.new("RGBA",(s,s),(0,0,0,0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0,0,s-1,s-1], radius=int(s*0.22), fill=(31,78,95,255))
    w = max(2,int(s*0.12))
    pts = [(s*0.24,s*0.52),(s*0.43,s*0.70),(s*0.77,s*0.32)]
    d.line(pts, fill=(255,255,255,255), width=w, joint="curve")
    r=w/2
    for x,y in (pts[0],pts[2]): d.ellipse([x-r,y-r,x+r,y+r], fill=(255,255,255,255))
    im.resize((size,size), Image.LANCZOS).save(path)
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
for n in sys.argv[2:]:
    icon(int(n), f"{out}/icon{n}.png")
