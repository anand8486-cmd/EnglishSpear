# read complete members from the partly downloaded SLR83 zips (local headers), keep 40 speakers x 6 clips: TEST ONLY
import struct,zlib,io,csv,soundfile as sf,soxr,collections,json,os
T={r[1].strip():r[2].strip() for r in csv.reader(open('d/sl/index.csv'))}; os.makedirs('d/wav',exist_ok=True); out=[];c=collections.Counter()
for g in('female','male'):
    b=open(f'd/sl/southern_english_{g}.zip','rb').read(); o=0
    while b[o:o+4]==b'PK\x03\x04':
        fl,me=struct.unpack('<HH',b[o+6:o+10]); cs,us=struct.unpack('<II',b[o+18:o+26]); n,e=struct.unpack('<HH',b[o+26:o+30]); nm=b[o+30:o+30+n].decode(); s=o+30+n+e
        if fl&8 or s+cs>len(b): print('stop',fl,nm); break
        k=os.path.basename(nm)[:-4]; sp='_'.join(k.split('_')[:2])
        if k in T and c[sp]<6 and len(T[k].split())>=6:
            raw=b[s:s+cs]; raw=zlib.decompress(raw,-15) if me==8 else raw; x,sr=sf.read(io.BytesIO(raw),dtype='float32'); sf.write(f'd/wav/SL_{k}.wav',soxr.resample(x,sr,16000),16000,subtype='PCM_16'); out.append([f'SL_{k}','EN','slr83',sp,T[k]]); c[sp]+=1
        o=s+cs
json.dump(out,open('d/clips_sl.json','w')); print(len(out),len(c),o)
