# Builds the speech model the app downloads, from a free published one.
#   pip install torch transformers onnx onnxruntime
#   python3 export_model.py <folder with Peacockery/hubert-base-phoneme-en> <output folder>
# HuBERT-base (Meta, Apache 2.0) fine-tuned on LibriSpeech (CC BY 4.0) to name English sounds.
# Weights are stored as 8-bit numbers and cut into parts a phone can download and keep.
import hashlib, json, os, sys
import numpy as np, onnx, torch
from onnx import helper, numpy_helper
from onnxruntime.quantization import QuantType, quantize_dynamic
from transformers import HubertForCTC

src, out = sys.argv[1:3]
PART = 20 * 1024 * 1024
os.makedirs(out, exist_ok=True)
model = HubertForCTC.from_pretrained(src, attn_implementation='eager').eval()


class Wrap(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.m = model

    def forward(self, x):
        return torch.log_softmax(self.m(x).logits[:, :, :41], -1)


fp, q8 = os.path.join(out, 'fp.onnx'), os.path.join(out, 'q8.onnx')
torch.onnx.export(Wrap(), (torch.randn(1, 32000),), fp, input_names=['audio'], output_names=['logp'],
                  dynamic_axes={'audio': {1: 't'}, 'logp': {1: 'f'}}, opset_version=17, dynamo=False)
quantize_dynamic(fp, q8, weight_type=QuantType.QUInt8, op_types_to_quantize=['MatMul'])

# The convolutions still run in full precision, but are stored as 8-bit, one scale per channel.
m = onnx.load(q8)
init = {i.name: i for i in m.graph.initializer}
new = []
for node in list(m.graph.node):
    if node.op_type != 'Conv' or node.input[1] not in init:
        continue
    t = init[node.input[1]]
    w = numpy_helper.to_array(t).astype('float32')
    if w.size < 10000:
        continue
    scale = np.maximum(np.abs(w).reshape(w.shape[0], -1).max(1) / 127, 1e-9).astype('float32')
    q = np.clip(np.round(w / scale[:, None, None]), -127, 127).astype('int8')
    n = t.name
    m.graph.initializer.remove(t)
    m.graph.initializer.extend([numpy_helper.from_array(q, n + '_q'), numpy_helper.from_array(scale, n + '_s'),
                                numpy_helper.from_array(np.zeros(w.shape[0], 'int8'), n + '_z')])
    new.append(helper.make_node('DequantizeLinear', [n + '_q', n + '_s', n + '_z'], [n], axis=0))
nodes = new + list(m.graph.node)
del m.graph.node[:]
m.graph.node.extend(nodes)
data = m.SerializeToString()
open(os.path.join(out, 'model.onnx'), 'wb').write(data)
parts = []
for i in range(0, len(data), PART):
    name = f'model-{i // PART}.bin'
    open(os.path.join(out, name), 'wb').write(data[i:i + PART])
    parts.append({'file': name, 'bytes': len(data[i:i + PART])})
json.dump({'version': hashlib.sha256(data).hexdigest()[:12], 'bytes': len(data), 'parts': parts},
          open(os.path.join(out, 'model.json'), 'w'), indent=1)
print(len(data), len(parts))
