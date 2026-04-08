from ultralytics import YOLO
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR.parent / "using_models" / "yolo_detection" / "best.pt"
VIDEO_PATH = BASE_DIR / "Video_FIle" / "100.mp4"


def main():
    model = YOLO(str(MODEL_PATH))

    results = model.predict(str(VIDEO_PATH), save=True)
    print(results[0])
    print('=====================================')
    for box in results[0].boxes:
        print(box)


if __name__ == "__main__":
    main()
