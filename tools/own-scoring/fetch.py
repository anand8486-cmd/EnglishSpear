import json,collections,io,fsspec,pyarrow.parquet as pq,soundfile as sf,soxr,concurrent.futures as cf,os
need=json.load(open('d/need.json')); by=collections.defaultdict(list); os.makedirs('d/wav',exist_ok=True)
for x in need: by[tuple(x[:3])].append(x[3:])
def one(k):
    R,f,g=k; out=[]
    try:
        p=pq.ParquetFile(fsspec.open(f'https://huggingface.co/datasets/{R}/resolve/main/{f}',client_kwargs={'trust_env':True}).open()); col=p.read_row_group(g,columns=['audio'])['audio']
        for i,a,s,t in by[k]:
            n=f"{a}_{s}_{f[5:16].replace('/','')}_{g}_{i}"; w=f'd/wav/{n}.wav'
            if not os.path.exists(w):
                x,sr=sf.read(io.BytesIO(col[i].as_py()['bytes']),dtype='float32'); x=x if x.ndim==1 else x.mean(1); sf.write(w,soxr.resample(x,sr,16000),16000,subtype='PCM_16')
            out.append([n,a,'cv' if 'common' in R else 'vctk',s,t])
    except Exception as e: print(k,repr(e)[:100])
    return out
with cf.ThreadPoolExecutor(16) as ex: J=[x for l in ex.map(one,by) for x in l]
json.dump(J,open('d/clips.json','w')); print(len(J),len(need))
