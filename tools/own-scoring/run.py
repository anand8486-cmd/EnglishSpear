import sys,json,numpy as np,soundfile as sf,onnxruntime as ort,os
k,n=int(sys.argv[1]),int(sys.argv[2]); os.makedirs('o/lp',exist_ok=True)
so=ort.SessionOptions(); so.intra_op_num_threads=1; S=ort.InferenceSession('m/hubert/model.onnx',so,providers=['CPUExecutionProvider'])
six=[['six_'+f[:-4],'?','live','x',''] for f in sorted(os.listdir('d/six')) if f.endswith('.wav')] if os.path.isdir('d/six') else []
J=json.load(open('d/clips.json'))+json.load(open('d/clips_sl.json'))+six+[[f'so_{i}','ZH','so','x',''] for i in range(200)]
for c in J[k::n]:
    o=f'o/lp/{c[0]}.f32'
    if os.path.exists(o): continue
    p=f"o/{c[0]}.wav" if c[2]=='so' else f"d/six/{c[0][4:]}.wav" if c[2]=='live' else f'd/wav/{c[0]}.wav'
    a,_=sf.read(p,dtype='float32'); L=S.run(None,{'input_values':((a-a.mean())/(a.std()+1e-7))[None]})[0][0][:,:41]
    (L-np.logaddexp.reduce(L,axis=1,keepdims=True)).astype('float32').tofile(o)
