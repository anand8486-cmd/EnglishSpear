import json,numpy as np;from sklearn.linear_model import Ridge;from scipy.stats import pearsonr
F=sum([json.load(open(f'o/feat{k}.json')) for k in range(4)],[]);meta={'sotr':json.load(open('o/sotr.json')),'sote':json.load(open('o/sote.json'))}
def uf(u,main):
    hit,mar,d,_,strict=u; hit=max(hit,-8);strict=max(strict,-10);mar=np.clip(mar,-8,8)
    z=np.zeros(39);z[main]=1;return [hit,mar,min(mar,0),min(hit+2,0),np.log(d),min(d,6)==1]+list(z*hit)
def rows(sets,native=False):
    X=[];y=[];W=[];g=[]
    for c in F:
        if c['set'] not in sets: continue
        for j,w in enumerate(c['words']):
            if not w['u'] or w['guess'] : continue
            f=np.array([uf(u,m) for u,m in zip(w['u'],w['main'])]);X.append(f);W.append(10 if native else w['acc']);g.append((c['n'],c['g'],c['sp']))
    return X,np.array(W,float),g
Xt,yt,_=rows(['sotr']);Xe,ye,ge=rows(['sote'])
nat=[c for c in F if c['set'] in('vctk','cv') and c['g'] in('EN','US')];F0=F
Xn,yn,_=rows(['vctk','cv'],True) ; keep=[i for i,(n,g,s) in enumerate(rows(['vctk','cv'],True)[2]) if g in('EN','US')];rng=np.random.default_rng(0);keep=rng.choice(keep,1500,replace=False)
def pool(X): return np.array([np.r_[f.mean(0),f.min(0)[:4],1/len(f)] for f in X])
for nm,X,y in(('ZH only',Xt,yt),('ZH+native',Xt+[Xn[i] for i in keep],np.r_[yt,yn[keep]])):
    m=Ridge(30).fit(pool(X),y);p=m.predict(pool(Xe));print(nm,'word r',round(pearsonr(p,ye)[0],3),'n',len(ye),'dist',np.percentile(p,[5,25,50,75,95]).round(1))
    byu={}
    for q,(n,*_),in zip(p,ge): byu.setdefault(n,[]).append(q)
    acc={c['n']:c['acc'] for c in F if c['set']=='sote'};k=list(byu);print('  sentence r',round(pearsonr([np.mean(byu[a]) for a in k],[acc[a] for a in k])[0],3))
    bad=ye<=4;good=ye>=9;s=np.sort(p[good]);print('  AUC bad word',round(1-(np.searchsorted(s,p[bad])/len(s)).mean(),3),bad.sum())
    for st in('cv','vctk','slr83'):
        Xs,_,g=rows([st],True);q=m.predict(pool(Xs))
        for a in('EN','US','IN'):
            i=[j for j,z in enumerate(g) if z[1]==a]
            if i: print('  ',st,a,'mean',q[i].mean().round(2),'p5,p20',np.percentile(q[i],[5,20]).round(2),len(i))
print('human word acc dist',np.bincount(ye.astype(int)))
import collections
m=Ridge(30).fit(pool(Xt+[Xn[i] for i in keep]),np.r_[yt,yn[keep]]);p=m.predict(pool(Xe))
print('pred for human<=4',np.percentile(p[ye<=4],[10,25,50,75,90]).round(2),'5-6',np.percentile(p[(ye>4)&(ye<=6)],[10,25,50,75,90]).round(2),'10',np.percentile(p[ye==10],[2,5,10,25,50]).round(2))
A='AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH'.split()
bw=collections.defaultdict(list);pu=collections.defaultdict(list);sub=collections.Counter()
for c in F:
    if c['g']!='EN' or c['set'] not in('vctk','slr83','cv'): continue
    for w in c['words']:
        if w['u'] and not w['guess']:
            q=m.predict(pool([np.array([uf(u,k) for u,k in zip(w['u'],w['main'])])]))[0] if 0 else None
            for u,k in zip(w['u'],w['main']): pu[A[k]].append(u[1]); sub[A[k]+'>'+A[u[3]]]+= u[1]<-1.5; bw[w['w']].append(min(x[1] for x in w['u']))
print('EN per sound share said "wrong":',sorted([(k,round(np.mean(np.array(v)<-1.5),3),len(v)) for k,v in pu.items()],key=lambda x:-x[1])[:14]);print(sub.most_common(25))
print(sorted([(round(np.mean(np.array(v)<-1.5),2),len(v),k) for k,v in bw.items() if len(v)>=25],reverse=True)[:30])
