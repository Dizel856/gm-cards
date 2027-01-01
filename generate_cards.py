from PIL import Image, ImageDraw
from pathlib import Path
old_heights=[200,280,360,440,540,660,800,980,1200,1500,1850,2300,2850,3500,4200]
new_heights=[92,104,120,140,160,180,200,225,250,280,310,345,380,420,460,510,560,620,680,750,820,910,1000,1120,1240,1390,1540,1740,1940,2200,2460,2800,3200,3700,4200]
sizes=[(560,h,True) for h in old_heights]+[(w,h,False) for w in (560,800,1120,1440) for h in new_heights]
palettes={
    'red':('#f38b9e','#a92141'),
    'yellow':('#f8e16a','#88700a'),
    'orange':('#ffa25a','#a44813'),
    'purple':('#c3a1f1','#7040a6'),
}
dest=Path('public/cards');dest.mkdir(parents=True,exist_ok=True)
def rgb(x): return tuple(int(x[i:i+2],16) for i in (1,3,5))
def mix(a,b,t): return tuple(round(x*(1-t)+y*t) for x,y in zip(a,b))
for key,(bg,accent) in palettes.items():
    base, ac=rgb(bg),rgb(accent)
    border=mix(base,ac,.57); watermark=mix(base,ac,.085)
    for W,h,old in sizes:
        im=Image.new('RGB',(W,h),base);d=ImageDraw.Draw(im)
        d.rectangle((0,0,W-1,h-1),outline=border,width=3)
        d.rectangle((3,3,10,h-4),fill=ac)
        d.line((13,3,W-4,3),fill=mix(base,ac,.2),width=2)
        # Small decorative corner graphic; deliberately subdued to preserve contrast.
        cx,cy=W-64,h-54
        if key=='red':
            d.line((cx-29,cy+28,cx+28,cy-29),fill=watermark,width=10)
            d.line((cx-28,cy-28,cx+29,cy+29),fill=watermark,width=10)
            d.line((cx-34,cy+9,cx-9,cy+34),fill=watermark,width=7)
            d.line((cx+9,cy+34,cx+34,cy+9),fill=watermark,width=7)
        elif key=='yellow':
            d.ellipse((cx-36,cy-36,cx+36,cy+36),outline=watermark,width=7)
            d.ellipse((cx-4,cy-23,cx+4,cy-15),fill=watermark)
            d.rounded_rectangle((cx-5,cy-8,cx+5,cy+23),radius=3,fill=watermark)
        elif key=='orange':
            d.polygon([(cx-38,cy-30),(cx-3,cy-20),(cx-3,cy+31),(cx-38,cy+19)],outline=watermark,width=6)
            d.polygon([(cx+3,cy-20),(cx+38,cy-30),(cx+38,cy+19),(cx+3,cy+31)],outline=watermark,width=6)
        else:
            d.ellipse((cx-35,cy-35,cx+35,cy+35),outline=watermark,width=8)
            d.ellipse((cx-19,cy-19,cx+19,cy+19),outline=watermark,width=5)
            d.polygon([(cx,cy-12),(cx+12,cy),(cx,cy+12),(cx-12,cy)],fill=watermark)
        im.save(dest/(f'{key}-{h}.png' if old else f'{key}-{W}x{h}.png'),optimize=True)

# On-card visibility controls. Not part of the card background (only the GM
# receives these local presentation items).
for shown in (True,False):
    im=Image.new('RGBA',(128,128),(0,0,0,0)); d=ImageDraw.Draw(im)
    d.rounded_rectangle((4,4,124,124),radius=35,fill=(35,25,52,240),outline=(231,218,255,255),width=5)
    d.arc((24,43,104,87),195,345,fill=(255,255,255,255),width=6)
    d.arc((24,43,104,87),15,165,fill=(255,255,255,255),width=6)
    d.ellipse((52,53,76,77),outline=(255,255,255,255),width=6)
    if not shown: d.line((26,25,102,103),fill=(255,255,255,255),width=8)
    im.resize((64,64),Image.Resampling.LANCZOS).save(dest/('toggle-eye.png' if shown else 'toggle-eye-off.png'),optimize=True)

# 128 px, rendered at 4x before downsampling; high-contrast, recognisable
# open/closed eye shapes rather than the former tiny thin outline.
for shown in (True,False):
    S=4
    im=Image.new('RGBA',(128*S,128*S),(0,0,0,0)); d=ImageDraw.Draw(im)
    def pts(p): return [(round(x*S),round(y*S)) for x,y in p]
    def box(p): return tuple(round(x*S) for x in p)
    bg=(26,48,39,255) if shown else (40,31,57,255)
    fg=(180,255,210,255) if shown else (255,245,255,255)
    edge=(129,230,174,255) if shown else (220,202,255,255)
    d.rounded_rectangle(box((4,4,124,124)),radius=28*S,fill=bg,outline=edge,width=5*S)
    # ellipse-like eye with sharp endpoints and a solid pupil.
    import math
    upper=[(x,64-29*math.sin(math.pi*(x-20)/88)**.74) for x in range(20,109)]
    lower=[(x,64+29*math.sin(math.pi*(x-20)/88)**.74) for x in range(108,19,-1)]
    d.line(pts(upper+lower+[upper[0]]),fill=fg,width=8*S,joint='curve')
    d.ellipse(box((50,50,78,78)),fill=fg)
    if not shown:
        d.line(pts([(26,23),(102,105)]),fill=bg,width=16*S)
        d.line(pts([(26,23),(102,105)]),fill=fg,width=9*S)
    im.resize((128,128),Image.Resampling.LANCZOS).save(dest/('toggle-eye-v2.png' if shown else 'toggle-eye-off-v2.png'),optimize=True)
