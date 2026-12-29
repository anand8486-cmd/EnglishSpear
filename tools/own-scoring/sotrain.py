import sys,io,json,numpy as np,pyarrow.parquet as pq,soundfile as sf,onnxruntime as ort
so=ort.SessionOptions(); so.intra_op_num_threads=1; S=ort.InferenceSession('m/hubert/model.onnx',so)
for tag,f,N in(('sotr','train',600),('sote','test',400)):
    ix=list(range(0,2500,2500//N))[:N]; t=pq.read_table(f'd/so/{f}.parquet').take(ix).to_pylist(); meta=[]
    for i,r in enumerate(t):
        a,_=sf.read(io.BytesIO(r.pop('audio')['bytes']),dtype='float32'); L=S.run(None,{'input_values':((a-a.mean())/(a.std()+1e-7))[None]})[0][0][:,:41]
        (L-np.logaddexp.reduce(L,axis=1,keepdims=True)).astype('float32').tofile(f'o/lp/{tag}_{i}.f32'); r['sec']=len(a)/16000; meta.append(r)
    json.dump(meta,open(f'o/{tag}.json','w'))
