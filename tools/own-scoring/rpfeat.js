const L=require('./lib.js'),fs=require('fs');const D=L.dict();const [K,M]=process.argv.slice(2).map(Number);const rd=f=>JSON.parse(fs.readFileSync(f));
if(!L.OWN_CLARITY.w)L.OWN_CLARITY.w=new Array(48+0).fill(0);
const C=[...rd('/tmp/w/d/clips.json'),...rd('/tmp/w/d/clips_sl.json')].filter((x,i)=>i%M===K);const out=[],fl=[];
for(const c of C){const w=L.ownWords(D,c[4]),lp=L.lp(c[0]);const a=L.ownAnswer(lp,w);if(!a)continue;const F=L.rpFrames(L.wav(`/tmp/w/d/wav/${c[0]}.wav`));
for(const s of L.rpSounds(a.NBest[0].Words.filter(x=>x.Phonemes)))out.push([c[0],c[1],c[2],c[3],s.cls,s.word,L.rpFeatures(F,s.start,s.end).map(v=>+v.toFixed(3)),s.nbest[0].Phoneme])}
rd('/tmp/w/o/sotr.json').map((r,i)=>['sotr_'+i,r]).concat(rd('/tmp/w/o/sote.json').map((r,i)=>['sote_'+i,r])).filter((x,i)=>i%M===K).forEach(([n,r])=>{const w=L.ownWords(D,r.text.toLowerCase());const p=L.ownAlign(L.lp(n),w);fl.push([n,L.ownFluencyFeatures(p.spans.map(s=>s[0]&&[s[0][0],s.at(-1)[1]])),r.fluency])});
fs.writeFileSync(`/tmp/w/o/rp${K}.json`,JSON.stringify({out,fl}));
