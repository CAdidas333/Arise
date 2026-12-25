import sys
from PIL import Image, ImageDraw
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); fs = sys.argv[4:]
ims = [(f.split('/')[-1][:-4], Image.open(f).convert('RGB')) for f in fs]
ims = [(n, i.resize((w, round(i.height*w/i.width)))) for n, i in ims]; h = max(i.height for _, i in ims)
rows = (len(ims)+cols-1)//cols; S = Image.new('RGB', (cols*w, rows*(h+18)), '#222'); d = ImageDraw.Draw(S)
for k, (n, i) in enumerate(ims):
    x, y = (k%cols)*w, (k//cols)*(h+18); S.paste(i, (x, y+18)); d.text((x+6, y+3), n, fill='#fff')
S.save(out, quality=88)
