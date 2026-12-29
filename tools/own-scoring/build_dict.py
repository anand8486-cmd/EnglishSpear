# Builds own-dict.txt from the CMU Pronouncing Dictionary (BSD-style licence, see OWN-SCORING.md).
# Usage: python3 build_dict.py cmudict.dict > ../../own-dict.txt   (file from github.com/cmusphinx/cmudict)
import re, sys
P = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH'.split()
C = dict(zip(P, 'aAuOWybCdDeREfghiIjklmnNoYprsStTUwvVJzZ')); C['AH0'] = '@'; C['ER0'] = '3'  # same letters as own-align.js
words = {}
for line in open(sys.argv[1], encoding='utf-8'):
    parts = line.split('#')[0].split()
    if not parts: continue
    w = re.sub(r'\(\d+\)$', '', parts[0])
    if not re.fullmatch(r"[a-z][a-z']*", w): continue
    s = ''.join(C.get(x) or C[x.rstrip('012')] for x in parts[1:])
    if s not in words.setdefault(w, []): words[w].append(s)
print('\n'.join(w + ' ' + ' '.join(p[:4]) for w, p in sorted(words.items())))
