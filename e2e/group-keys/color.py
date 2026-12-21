import itertools, math
lin=lambda c:(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4)
enc=lambda c:(12.92*c if c<=.0031308 else 1.055*c**(1/2.4)-.055)
hx=lambda h:tuple(int(h[i:i+2],16)/255 for i in (1,3,5))
L=lambda rgb:sum(k*lin(c) for k,c in zip((.2126,.7152,.0722),rgb))
con=lambda a,b:(max(L(a),L(b))+.05)/(min(L(a),L(b))+.05)
blend=lambda f,b,o:tuple(o*x+(1-o)*y for x,y in zip(f,b))
# Machado et al. 2009, full severity, applied to linear RGB
M={'normal':((1,0,0),(0,1,0),(0,0,1)),
'protan':((.152286,1.052583,-.204868),(.114503,.786281,.099216),(-.003882,-.048116,1.051998)),
'deutan':((.367322,.860646,-.227968),(.280085,.672501,.047413),(-.011820,.042940,.968881)),
'tritan':((1.255528,-.076749,-.178779),(-.078411,.930809,.147602),(.004733,.691367,.303900))}
def lab(rgb,cvd):	# CIE Lab D65 of the simulated colour
    r=[lin(c) for c in rgb]; r=[min(1,max(0,sum(m*x for m,x in zip(row,r)))) for row in M[cvd]]
    X=(.4124564*r[0]+.3575761*r[1]+.1804375*r[2])/.95047; Y=.2126729*r[0]+.7151522*r[1]+.0721750*r[2]; Z=(.0193339*r[0]+.1191920*r[1]+.9503041*r[2])/1.08883
    f=lambda t:t**(1/3) if t>.008856 else 7.787*t+16/116
    return 116*f(Y)-16,500*(f(X)-f(Y)),200*(f(Y)-f(Z))
def de2000(a,b):
    L1,a1,b1=a;L2,a2,b2=b;C=(math.hypot(a1,b1)+math.hypot(a2,b2))/2;G=.5*(1-math.sqrt(C**7/(C**7+25**7)))
    a1*=1+G;a2*=1+G;C1,C2=math.hypot(a1,b1),math.hypot(a2,b2);h=lambda x,y:math.degrees(math.atan2(y,x))%360 if x or y else 0
    h1,h2=h(a1,b1),h(a2,b2);dL=L2-L1;dC=C2-C1;dh=h2-h1
    if C1*C2==0:dh=0
    elif dh>180:dh-=360
    elif dh<-180:dh+=360
    dH=2*math.sqrt(C1*C2)*math.sin(math.radians(dh/2));Lm=(L1+L2)/2;Cm=(C1+C2)/2
    hm=h1+h2 if C1*C2==0 else ((h1+h2)/2 if abs(h1-h2)<=180 else ((h1+h2+360)/2 if h1+h2<360 else (h1+h2-360)/2))
    T=1-.17*math.cos(math.radians(hm-30))+.24*math.cos(math.radians(2*hm))+.32*math.cos(math.radians(3*hm+6))-.2*math.cos(math.radians(4*hm-63))
    SL=1+.015*(Lm-50)**2/math.sqrt(20+(Lm-50)**2);SC=1+.045*Cm;SH=1+.015*Cm*T
    RT=-math.sin(math.radians(60*math.exp(-((hm-275)/25)**2)))*2*math.sqrt(Cm**7/(Cm**7+25**7))
    return math.sqrt((dL/SL)**2+(dC/SC)**2+(dH/SH)**2+RT*dC/SC*dH/SH)
assert abs(de2000((50,2.6772,-79.7751),(50,0,-82.7485))-2.0425)<1e-3 and abs(de2000((50,2.5,0),(73,25,-18))-27.1492)<1e-3	# Sharma's test data
W,K=(1,1,1),(0,0,0)
ours={'red':hx('#ff0000'),'green':hx('#009900')}; links={'link':hx('#0000ee'),'visited':hx('#551a8b'),'dark link':hx('#8ab4f8')}
refs={v:{n:lab(c,v) for n,c in {**ours,**links}.items()} for v in M}
def score(rgb):
    o,l=[],[]
    for v in M:
        q=lab(rgb,v)
        o.append((min(de2000(q,refs[v][n]) for n in ours),v)); l.append(min(de2000(q,refs[v][n]) for n in links))
    return min(o),min(l)
vis=lambda c,o=1:min(con(blend(c,W,o),W),con(blend(c,K,o),K))
red=vis(ours['red'])
print('red marking: on white %.2f, on black %.2f'%(con(ours['red'],W),con(ours['red'],K)))
b=hx('#2f80ed'); print('blue as built (70%%): white %.2f, black %.2f'%(con(blend(b,W,.7),W),con(blend(b,K,.7),K)))
res=[]
st=[i*15/255 for i in range(18)]
for rgb in itertools.product(st,repeat=3):
    if vis(rgb)<red: continue
    (o,v),l=score(rgb); res.append((min(o,l),o,v,l,rgb))
print(len(res),'of',18**3,'colours are at least as visible as the red on black AND white')
hexs=lambda c:'#%02x%02x%02x'%tuple(round(x*255) for x in c)
import colorsys
hue=lambda c:round(colorsys.rgb_to_hsv(*c)[0]*360)
print('best overall:'); 
for r in sorted(res,reverse=True)[:8]: print(hexs(r[4]),'hue',hue(r[4]),'worst difference to red/green %.0f (%s), to link colours %.0f, contrast white %.2f black %.2f'%(r[1],r[2],r[3],con(r[4],W),con(r[4],K)))
print('best per hue family:')
fam=[('orange/brown',20,50),('yellow/olive',50,75),('teal/cyan',160,200),('blue',200,240),('violet',240,285),('magenta/pink',285,340),('grey',None,None)]
for n,a,z in fam:
    c=[r for r in res if (a is not None and a<=hue(r[4])<z and max(r[4])-min(r[4])>.25) or (a is None and max(r[4])-min(r[4])<.1)]
    if c:
        r=max(c); per=' '.join('%s %.0f'%(v,min(de2000(lab(r[4],v),refs[v][m]) for m in ours)) for v in M)
        print('%-13s %s  red/green: %s | links %.0f | white %.2f black %.2f'%(n,hexs(r[4]),per,r[3],con(r[4],W),con(r[4],K)))
print('--- finer search, saturated colours only')
best=[]
for r in range(0,256,5):
    for g in range(0,256,5):
        for bl in range(0,256,5):
            c=(r/255,g/255,bl/255)
            if max(c)-min(c)<.4 or vis(c)<red: continue
            (o,v),l=score(c); best.append((min(o,l),o,v,l,c))
for r in sorted(best,reverse=True)[:5]: print(hexs(r[4]),'hue',hue(r[4]),'red/green %.0f (%s) links %.0f white %.2f black %.2f'%(r[1],r[2],r[3],con(r[4],W),con(r[4],K)))
print('--- finalists')
for h in ('#2f80ed','#5a69ff','#7a5cff','#d23cd2','#877887','#0d8a8a'):
    c=hx(h);(o,v),l=score(c);print(h,'red/green %.0f (%s) links %.0f white %.2f black %.2f dark grey %.2f'%(o,v,l,con(c,W),con(c,K),con(c,hx('#1e1e1e'))))
print('--- most different from the red and green boxes, saturated, as visible as the red')
top=sorted(best,key=lambda r:-r[1])
for r in top[:3]: print(hexs(r[4]),'hue',hue(r[4]),'red/green %.0f (%s) links %.0f white %.2f black %.2f'%(r[1],r[2],r[3],con(r[4],W),con(r[4],K)))
for h in (hexs(top[0][4]),'#cf40d9','#5a69ff','#877887'):
    c=hx(h); print(h,' '.join('%s: red %.0f green %.0f |'%(v,de2000(lab(c,v),refs[v]['red']),de2000(lab(c,v),refs[v]['green'])) for v in M))
