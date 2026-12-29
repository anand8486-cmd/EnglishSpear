# choose speakers and clips, fetch only the row groups needed
import json,random,collections,re
random.seed(7); need=[]
R='saeedzou/common-voice-17-en-age-gender-accent'
RP=re.compile(r"(er|ar|or|ir|ur|re)\b|o|ask|ath|ast|ay|a.e\b|tt",re.I)
rows=json.load(open('d/cv17.json')); A={'England English':'EN','United States English':'US','India and South Asia (India, Pakistan, Sri Lanka)':'IN'}
by=collections.defaultdict(list)
for f,g,i,r in rows:
    a=A.get(r['accent']); n=len(r['sentence'].split())
    if a and r['down_votes']==0 and 6<=n<=16: by[a,r['client_id']].append((f,g,i,r['sentence']))
# prefer row groups that serve many wanted clips: greedy by group
gc=collections.Counter((f,g) for (a,s),l in by.items() if a!='US' for f,g,i,t in l)
top={k for k,_ in gc.most_common(60)}
cnt=collections.Counter(); sp=collections.defaultdict(set)
for (a,s),l in by.items():
    l=[x for x in l if (x[0],x[1]) in top]; random.shuffle(l); cap={'EN':5,'US':2,'IN':5}[a]
    if a=='US' and len(sp['US'])>=450: continue
    for x in l[:cap]: need.append([R,*x[:3],a,s[:12],x[3]]); cnt[a]+=1; sp[a].add(s)
print(cnt,{k:len(v) for k,v in sp.items()},len({(x[1],x[2]) for x in need}))
V=json.load(open('d/vctk.json')); G={}
SE='p225 p228 p229 p231 p232 p240 p257 p258 p268 p250 p226 p254 p243 p274 p276 p239 p273'.split();US='p329 p330 p362 p308 p299 p300 p334 p345 p333 p311 p318 p360 p361 p297 p306'.split();IN='p248 p251 p376'.split()
for l,g in((SE,'EN'),(US,'US'),(IN,'IN')):
    for s in l: G[s]=g
c=collections.Counter(); n=collections.Counter()
for f,g,i,r in V:
    s=r['speaker_id']
    if s in G and 'mic1' in r['file'] and 25<=int(r['text_id'])<=400 and c[s]<(60 if G[s]=='IN' else 25): c[s]+=1; n[G[s]]+=1; need.append(['sanchit-gandhi/vctk',f,g,i,G[s],s,r['text']])
print(n,len({(x[0],x[1],x[2]) for x in need})); json.dump(need,open('d/need.json','w'))
