from pathlib import Path
from SoccerNet.Downloader import SoccerNetDownloader as SNdl

BASE_DIR = Path(r"C:\Users\ultra 9\Desktop\FYP\ai\foul")
DATA_ROOT = BASE_DIR / "datasets"
PASSWORD = "s0cc3rn3t"

# Ensure folders exist
DATA_ROOT.mkdir(parents=True, exist_ok=True)
(BASE_DIR / "scripts").mkdir(parents=True, exist_ok=True)
(BASE_DIR / "outputs").mkdir(parents=True, exist_ok=True)

downloader = SNdl(LocalDirectory=str(DATA_ROOT))

downloader.downloadDataTask(
    task="mvfouls",
    split=["train", "valid", "test", "challenge"],
    password=PASSWORD,
    version="720p",
)

print(f"Download complete. Saved in: {DATA_ROOT}")