import cv2
import os
import sys


def read_video(video_path):
    """Read all frames from *video_path*.

    Returns:
        tuple: (frames, fps)
            frames – list of BGR numpy arrays
            fps    – float, actual video FPS (falls back to 25 if unreadable)
    """
    cap = cv2.VideoCapture(video_path)
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not fps or fps <= 0:
        print("[WARN] Could not read FPS from video, defaulting to 25.", file=sys.stderr)
        fps = 25.0
    frames = []
    while True:
        ret, frame = cap.read()
        if not ret:
            break
        frames.append(frame)
    cap.release()
    return frames, fps


def save_video(output_video_frames, output_video_path, fps=25):
    """Write frames to a video file.

    Uses AVI + XVID by default because OpenCV's mp4v encoder on Windows
    is prone to ``Invalid pts <= last`` timestamp errors when frame
    counts are high or FPS is fractional.  XVID in an AVI container
    is the most reliable cross-platform combo for OpenCV VideoWriter.

    If *output_video_path* ends with ``.mp4`` it is automatically
    rewritten to ``.avi`` and a warning is logged.
    """
    import numpy as np

    if not output_video_frames:
        raise RuntimeError("save_video called with 0 frames.")
    if output_video_frames[0] is None:
        raise RuntimeError("save_video: first frame is None.")

    # Force AVI container — mp4v is unreliable on Windows OpenCV
    if output_video_path.endswith('.mp4'):
        output_video_path = output_video_path[:-4] + '.avi'
        print(f"[VIDEO] Switched output to .avi (XVID) for reliability: {output_video_path}",
              file=sys.stderr)

    os.makedirs(os.path.dirname(output_video_path) or '.', exist_ok=True)

    ref = output_video_frames[0]
    height, width = ref.shape[:2]
    write_fps = int(round(fps))
    fourcc = cv2.VideoWriter_fourcc(*'XVID')

    print(f"[VIDEO] codec=XVID, fps={write_fps}, {width}x{height}, "
          f"frames_to_write={len(output_video_frames)}", file=sys.stderr)

    out = cv2.VideoWriter(output_video_path, fourcc, write_fps, (width, height))
    if not out.isOpened():
        raise RuntimeError(f"cv2.VideoWriter failed to open: {output_video_path}")

    written = 0
    skipped = 0
    for i, frame in enumerate(output_video_frames):
        if frame is None:
            skipped += 1
            continue

        # Ensure uint8
        if frame.dtype != np.uint8:
            frame = frame.astype(np.uint8)

        # Ensure 3-channel BGR
        if frame.ndim == 2:
            frame = cv2.cvtColor(frame, cv2.COLOR_GRAY2BGR)
        elif frame.ndim == 3 and frame.shape[2] == 4:
            frame = cv2.cvtColor(frame, cv2.COLOR_BGRA2BGR)

        # Match reference dimensions
        fh, fw = frame.shape[:2]
        if fh != height or fw != width:
            frame = cv2.resize(frame, (width, height))

        # Contiguous memory for OpenCV
        frame = np.ascontiguousarray(frame)

        try:
            out.write(frame)
            written += 1
        except Exception as exc:
            print(f"[VIDEO] Write failed at frame {i}: {exc}", file=sys.stderr)
            out.release()
            raise

    out.release()

    file_size = os.path.getsize(output_video_path) if os.path.isfile(output_video_path) else 0
    print(f"[VIDEO] Wrote {written} frames (skipped {skipped}), "
          f"file size={file_size} bytes, path={output_video_path}", file=sys.stderr)
