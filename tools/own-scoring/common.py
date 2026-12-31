# common words, from Common Voice sentences (CC0) and the site's out-of-copyright books
import json,re,collections,glob
c=collections.Counter()
for *_,r in json.load(open('/tmp/w/d/cv17.json')): c.update(re.findall(r"[a-z][a-z']*",r['sentence'].lower().replace('’',"'")))
b=collections.Counter()
for f in glob.glob('/home/user/speakup/books/*.json')[:40]: b.update(re.findall(r"[a-z][a-z']*",open(f).read().lower().replace('’',"'")))
D={l.split(' ')[0] for l in open('/home/user/speakup/own-dict.txt')}
s=open('/home/user/speakup/index.html').read().lower(); site=set(re.findall(r"[a-z]{2,}",s))
sb=sum(b.values());sc=sum(c.values())
w={x:c[x]/sc+b[x]/sb*.5 for x in set(c)|set(b) if x in D and (len(x)>1 or x in 'ai')}
top=[x for x in sorted(w,key=lambda x:-w[x])[:9000]]
top=[x for x in top if c[x]>=3 or x in site]
open('/home/user/speakup/own-common.txt','w').write(' '.join(top)); print(len(top),len(' '.join(top)),top[3000:3010],top[-10:])
