// load the app's scoring files together, as the page does
const fs=require('fs'),R='/home/user/speakup/';
const src=['own-align.js','own-model.js','own-score.js','rp-score.js','word-check.js'].map(f=>fs.readFileSync(R+f,'utf8').replace(/if \(typeof module[^\n]*\n/g,'')).join('\n');
module.exports=new Function(src+';return {ownCommon,checkWords,ownParseDict,ownWords,ownTokens,ownAlign,ownAnswer,ownWordScore,ownFluencyFeatures,ownUnitFeatures,OWN_CLARITY,OWN_FLUENCY,OWN_RP_MODEL,rpSounds,rpFrames,rpFeatures,rpScore,rpToScore}')();
module.exports.dict=()=>module.exports.ownParseDict(fs.readFileSync(R+'own-dict.txt','utf8'));
module.exports.common=D=>module.exports.ownCommon(D,fs.readFileSync(R+'own-common.txt','utf8'));
module.exports.lp=n=>{const b=fs.readFileSync('/tmp/w/o/lp/'+n+'.f32');return new Float32Array(b.buffer,b.byteOffset,b.length/4)};
module.exports.wav=f=>{const b=fs.readFileSync(f);let o=12;while(b.toString('ascii',o,o+4)!=='data')o+=8+b.readUInt32LE(o+4);const n=b.readUInt32LE(o+4);return b.buffer.slice(b.byteOffset+o+8,b.byteOffset+o+8+n)};
