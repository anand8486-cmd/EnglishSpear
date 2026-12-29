import json,re,numpy as np,hashlib,collections,warnings;warnings.filterwarnings('ignore')
from sklearn.linear_model import LogisticRegression;from sklearn.metrics import roc_auc_score as auc
o=sum([json.load(open(f'/tmp/w/o/rp{k}.json'))['out'] for k in range(4)],[])
held=lambda s:int(hashlib.md5(s.encode()).hexdigest(),16)%10<3   # 30% of speakers are never trained on
src=open('/home/user/speakup/rp-score.js').read();OLD=json.loads(re.search(r'const RP_MODEL = (\{.*?\}\});\n',src,re.S).group(1))
X=np.array([r[6] for r in o]);cl=np.array([r[4] for r in o]);g=np.array([r[1] for r in o]);st=np.array([r[2] for r in o]);sp=np.array([r[3] for r in o]);H=np.array([held(s) for s in sp])|(st=='slr83')
NEW={}
for c in 'bath goat lot mid-t r-ar r-ear r-er r-or r-ur puff face'.split():
    row=[c]
    for a in('US','IN'):
        i=(cl==c)&np.isin(g,['EN',a])&(st!='slr83');y=(g=='EN').astype(int);tr=i&~H;te=i&H
        # every corpus and accent counts equally, so the recording set-up can't stand in for the accent
        cnt=collections.Counter(zip(st[tr],g[tr]));w=np.array([1/cnt[s,q] for s,q in zip(st[tr],g[tr])]);w*=len(w)/w.sum()
        m=LogisticRegression(C=.03,max_iter=500).fit(X[tr],y[tr],w);s=m.decision_function(X[te])
        old=OLD.get(c,{}).get(a.lower());os=auc(y[te],X[te]@np.array(old['w'])+old['b']) if old else None
        row+=[a,round(auc(y[te],s),2),'old',os and round(os,2),te.sum()]
        NEW.setdefault(c,{})[a.lower()]={'m':m,'auc':auc(y[te],s)}
    print(*row)
import pickle;pickle.dump(NEW,open('/tmp/w/o/rpnew.pkl','wb'))
def clips(model,test):
    Z=collections.defaultdict(list)
    for j in np.where(test)[0]:
        c=cl[j]
        if c in model:
            z=3
            for a,m in model[c].items(): z=min(z,m(X[j]))
            Z[(o[j][0],g[j],st[j],sp[j])].append(max(-3,z))
    return Z
mo={c:{a:(lambda x,w=np.array(v['w']),b=v['b']:x@w+b) for a,v in d.items()} for c,d in OLD.items()}
mn={c:{a:(lambda x,m=v['m']:m.decision_function(x[None])[0]) for a,v in d.items() if v['auc']>.6} for c,d in NEW.items()}
for n,md in(('old',mo),('new',mn)):
    Z=clips(md,H);G=collections.defaultdict(list);S=collections.defaultdict(list)
    for (k,a,s,p),z in Z.items():
        if len(z)>=2: G[s,a].append(100/(1+np.exp(-(1.55*np.mean(z)+.9))))
        S[s,a,p]+=z
    print(n,{k:(round(np.mean(v)),len(v)) for k,v in sorted(G.items())})
    e=[x for k,v in G.items() if k[1]=='EN' for x in v]
    for a in('US','IN'): b=[x for k,v in G.items() if k[1]==a for x in v];print('   one clip AUC EN vs',a,round(auc([1]*len(e)+[0]*len(b),e+b),3))
    ce=[x for x in G['cv','EN']]
    for a in('US','IN'): b=G['cv',a];print('   within cv',a,round(auc([1]*len(ce)+[0]*len(b),ce+b),3))
# ---- write the weights the app uses ----
import sys;sys.path.insert(0,'/tmp/w/src')
rp={}
for c,d in NEW.items():
    for a,v in d.items():
        if v['auc']<=.6: continue
        m=v['m'];e={'w':[round(float(x),3) for x in m.coef_[0]],'b':round(float(m.intercept_[0]),3)}
        q=(cl==c)&(g=='EN')&(st!='slr83')&~H
        if v['auc']>=.76: e['tip']=round(float(np.percentile(m.decision_function(X[q]),4)),2)
        rp.setdefault(c,{})[a.lower()]=e
json.dump(rp,open('/tmp/w/o/rp_model.json','w'),separators=(',',':'),ensure_ascii=False)
