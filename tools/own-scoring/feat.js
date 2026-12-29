// dump per-unit clarity features
const A=require('/home/user/speakup/own-align.js'),fs=require('fs');const D=A.ownParseDict(fs.readFileSync('/home/user/speakup/own-dict.txt','utf8'));
const lp=n=>{const b=fs.readFileSync('/tmp/w/o/lp/'+n+'.f32');return new Float32Array(b.buffer,b.byteOffset,b.length/4)};
const toks=t=>t.toLowerCase().replace(/[’]/g,"'").match(/[a-z][a-z']*/g);const say=x=>({word:x,...A.ownSay(D,x)});
const has=n=>fs.existsSync('/tmp/w/o/lp/'+n+'.f32');const rd=f=>JSON.parse(fs.readFileSync(f));
let L=[];for(const t of ['sotr','sote'])if(fs.existsSync(`/tmp/w/o/${t}.json`))rd(`/tmp/w/o/${t}.json`).forEach((r,i)=>L.push([`${t}_${i}`,t,'ZH',r.speaker,r.words.map(w=>w.text.toLowerCase()),r]));
for(const c of [...rd('/tmp/w/d/clips.json'),...rd('/tmp/w/d/clips_sl.json')])if(has(c[0]))L.push([c[0],c[2],c[1],c[3],toks(c[4]),null]);
const [K,M]=[+process.argv[2],+process.argv[3]];L=L.filter((x,i)=>i%M===K);const out=[];for(const [n,set,g,sp,ws,r] of L){const lpv=lp(n),w=ws.map(say),q=A.ownBestPath(lpv,w);const F=A.ownUnitFeatures(lpv,w,q);
out.push({n,set,g,sp,T:q.T,words:w.map((x,i)=>({w:x.word,guess:!!x.guessed,span:q.spans[i][0]?[q.spans[i][0][0],q.spans[i].at(-1)[1]]:null,u:q.spans[i][0]?F[i]:null,main:x.units.map(u=>u.main),acc:r?r.words[i].accuracy:null})),acc:r&&r.accuracy,flu:r&&r.fluency,tot:r&&r.total,extra:q.extras.filter(e=>e.end-e.start>=4).length})}
fs.writeFileSync('/tmp/w/o/feat'+K+'.json',JSON.stringify(out));console.log(out.length);
