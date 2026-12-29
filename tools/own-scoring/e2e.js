// whole-pipeline check on speakers never used for fitting
const L=require('./lib.js'),fs=require('fs'),cr=require('crypto');const D=L.dict();const rd=f=>JSON.parse(fs.readFileSync(f));
const held=s=>BigInt('0x'+cr.createHash('md5').update(s).digest('hex'))%10n<3n;
const C=[...rd('/tmp/w/d/clips.json').filter(c=>held(c[3])),...rd('/tmp/w/d/clips_sl.json')];const G={};const avg=a=>(a.reduce((x,y)=>x+y,0)/a.length).toFixed(0);let tips={};
for(const c of C){const a=L.ownAnswer(L.lp(c[0]),L.ownWords(D,c[4]));const k=c[2]+' '+c[1];const g=G[k]=G[k]||{rp:[],acc:[],flu:[],pron:[],weak:0,w:0,om:0,ins:0,tip:0,n:0,few:0};g.n++;if(!a){g.none=(g.none||0)+1;continue}
const b=a.NBest[0],p=b.PronunciationAssessment;g.acc.push(p.AccuracyScore);g.flu.push(p.FluencyScore);g.pron.push(p.PronScore);for(const w of b.Words){const e=w.PronunciationAssessment.ErrorType;if(e==='Omission')g.om++;else if(e==='Insertion')g.ins++;g.w++;if(w.PronunciationAssessment.AccuracyScore<75&&!/O|I/.test(e))g.weak++}
const r=L.rpScore(L.wav(`/tmp/w/d/wav/${c[0]}.wav`),b.Words,L.OWN_RP_MODEL);if(!r){g.few++;continue}g.rp.push(r.score);if(r.slips.length)g.tip++;r.slips.forEach(s=>{const q=k+' '+s.id;tips[q]=(tips[q]||0)+1})}
for(const k in G){const g=G[k];console.log(k,'n',g.n,'RP',avg(g.rp),'clarity',avg(g.pron),'acc',avg(g.acc),'flu',avg(g.flu),'weak words',(g.weak/g.w*100).toFixed(1)+'%','omitted',(g.om/g.w*100).toFixed(1)+'%','extra',g.ins,'clips with a tip',(g.tip/g.rp.length*100).toFixed(0)+'%','too few',g.few)}
console.log(JSON.stringify(tips));
