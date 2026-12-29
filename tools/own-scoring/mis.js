// wrong sentence, silence and noise; and minimal pairs
const L=require('./lib.js'),fs=require('fs');const D=L.dict(),J=JSON.parse(fs.readFileSync('/tmp/w/d/clips.json'));const q=[];
for(let i=0;i<120;i++){const a=L.ownAnswer(L.lp(J[i*20][0]),L.ownWords(D,J[(i*20+777)%J.length][4]));q.push(a?a.NBest[0].PronunciationAssessment.PronScore:-1)}
q.sort((a,b)=>a-b);console.log('wrong sentence read: clarity p50,p90,max',q[60].toFixed(0),q[108].toFixed(0),q[119].toFixed(0),'nothing heard',q.filter(x=>x<0).length);
for(const [n,f] of [['silence',t=>[0,...Array(39).fill(-14)]]]){const T=200,lp=new Float32Array(T*41).fill(-14);for(let t=0;t<T;t++)lp[t*41+40]=0;console.log(n,L.ownAnswer(lp,L.ownWords(D,'The rain in Spain')))}
console.log(L.ownTokens("Dr. Jones paid 1,250 pounds in 1984—“wow!” Café's well-known? Yes.").map(x=>x.word+(x.end?'.':'')).join(' '));
