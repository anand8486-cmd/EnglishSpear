import json,re,numpy as np,sys;sys.argv=['x'];exec(open('/tmp/w/src/clar.py').read().split("for nm,X,y in")[0])
m=Ridge(30).fit(pool(Xt+[Xn[i] for i in keep]),np.r_[yt,yn[keep]])
fl=sum([json.load(open(f'/tmp/w/o/rp{k}.json'))['fl'] for k in range(4)],[]);A=np.array([x[1] for x in fl if x[1]]);y=np.array([x[2] for x in fl if x[1]],float);te=np.array([x[0].startswith('sote') for x in fl if x[1]])
f=Ridge(1).fit(A[~te],y[~te]);p=f.predict(A[te]);print('fluency r vs experts',pearsonr(p,y[te])[0],f.coef_,'pred pct',np.percentile(p,[5,25,50,75,95]))
r=lambda v:[round(float(x),4) for x in v]
rp=json.load(open('/tmp/w/o/rp_model.json'))
open('/home/user/speakup/own-model.js','w').write('// Numbers fitted by tools/own-scoring. How, and on whose recordings: OWN-SCORING.md. No Microsoft data.\n'
 +'const OWN_CLARITY = '+json.dumps({'w':r(m.coef_),'b':round(float(m.intercept_),4),'map':[[4,5],[6,28],[7,45],[8,65],[9,85],[9.6,95],[9.9,100]]})+';\n'
 +'const OWN_FLUENCY = '+json.dumps({'w':r(f.coef_),'b':round(float(f.intercept_),4),'map':[[3,10],[5,40],[6,60],[7,75],[8,90],[8.6,100]]})+';\n'
 +'const OWN_RP_MODEL = {\n'+',\n'.join('  '+json.dumps(c)+': '+json.dumps(d,separators=(',',':')) for c,d in rp.items())+'\n};\n')
