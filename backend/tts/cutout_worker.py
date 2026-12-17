"""Finds the main object of a picture (BiRefNet lite, MIT, ONNX), for "Remove background" in Studio. One JSON line per
request: {"id", "in": picture, "out": where the mask goes} -> {"id", "ok": true}. The mask is a grey PNG at the picture's
size, white where the object is; the API takes the background away with it (src/ai/matting.service.ts)."""
import json, os, sys

try:
    import numpy as np
    import onnxruntime as ort
    from PIL import Image
    opts = ort.SessionOptions(); opts.log_severity_level = 3
    net = ort.InferenceSession(os.environ["CUTOUT_MODEL"], opts, providers=["CPUExecutionProvider"])
    name = net.get_inputs()[0].name
except Exception as e:
    print(json.dumps({"ready": False, "error": str(e)[:300]}), flush=True); sys.exit(1)

SIZE = 1024
MEAN, STD = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)


def mask(src, out):
    im = Image.open(src).convert("RGB")
    x = (np.asarray(im.resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255 - MEAN) / STD
    y = np.squeeze(net.run(None, {name: x.transpose(2, 0, 1)[None]})[0]).astype(np.float32)
    y = 1 / (1 + np.exp(-np.clip(y, -40, 40)))
    Image.fromarray((y * 255).round().astype(np.uint8)).resize(im.size, Image.BICUBIC).save(out, "PNG")


print(json.dumps({"ready": True}), flush=True)
for line in sys.stdin:
    try:
        r = json.loads(line)
    except ValueError:
        continue
    try:
        mask(r["in"], r["out"]); print(json.dumps({"id": r["id"], "ok": True}), flush=True)
    except Exception as e:
        print(json.dumps({"id": r.get("id"), "ok": False, "error": str(e)[:300]}), flush=True)
