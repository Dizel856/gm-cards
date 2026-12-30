from PIL import Image, ImageDraw
from pathlib import Path
old_heights=[200,280,360,440,540,660,800,980,1200,1500,1850,2300,2850,3500,4200]
new_heights=[92,120,160,200,250,310,380,460,560,680,820,1000,1240,1540,1940,2460,3200,4200]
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
