from pathlib import Path
import cv2
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]

MODEL = ROOT / "model" / "yolo26s.pt"
VIDEO = ROOT / "Video_File" / "100.mp4"

OUT_DIR = ROOT / "output_demo"
OUT_DIR.mkdir(exist_ok=True)

# output name = same as input video but annotated
OUT_VIDEO = OUT_DIR / f"{VIDEO.stem}_annotated.mp4"

model = YOLO(str(MODEL))

cap = cv2.VideoCapture(str(VIDEO))
fps = cap.get(cv2.CAP_PROP_FPS) or 25
w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

writer = cv2.VideoWriter(str(OUT_VIDEO), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))

while True:
    ok, frame = cap.read()
    if not ok:
        break

    # GPU: device=0
    res = model(frame, conf=0.25, imgsz=960, device=0, verbose=False)[0]
    writer.write(res.plot())

cap.release()
writer.release()

print(" Saved in folder:", OUT_VIDEO)
