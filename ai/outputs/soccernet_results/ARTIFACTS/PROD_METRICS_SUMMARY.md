# Production Tracking Pipeline - Metrics Summary

**Date:** February 5, 2026  
**Pipeline:** ByteTrack + HSV Appearance + Post-Processing  
**Dataset:** SoccerNet Tracking (57 sequences, 733,002 GT detections)

---

## Final Production Configuration

| Component | Setting |
|-----------|---------|
| **Tracker** | ByteTrack with HSV appearance features |
| **track_thresh** | 0.05 |
| **track_buffer** | 180 frames (6 seconds @ 30fps) |
| **match_thresh** | 1.0 |
| **w_iou** | 0.70 |
| **w_app** | 0.30 |
| **app_thresh** | 0.50 |
| **Post-Processing** | 5-frame interpolation (no merging) |

---

## Results Comparison

| Metric | Baseline | Post-Processed | Delta | Better? |
|--------|----------|----------------|-------|---------|
| **HOTA** | 74.179 | 74.069 | -0.11 | ≈ |
| **IDF1** | 81.45 | 81.37 | -0.08 | ≈ |
| **MOTA** | 95.24 | 95.04 | -0.20 | ≈ |
| **IDSW** | 1923 | **1847** | **-76 (-4%)** |  |
| **Frag** | 4633 | **4623** | **-10** |  |
| **IDs** | 1359 | 1359 | 0 | = |
| **GT_IDs** | 1427 | 1427 | - | - |
| **Dets** | 732,356 | 734,195 | +1,839 | - |

---

## Key Findings

###  What Improved
1. **ID Switches reduced by 4%** (1923 → 1847)
2. **Fragmentations reduced** (4633 → 4623)
3. **Smoother tracks** with interpolated gaps

### ≈ What Stayed Stable
- HOTA, IDF1, MOTA remain within 0.2% of baseline
- Same number of track IDs (1359)
- Processing speed: 3.4 seconds for 57 sequences

###  What Didn't Help
- Tracklet merging (increased false positives)
- 15-frame interpolation (too aggressive)
- Deep ReID features (fragmentation increase)
- Stricter match_thresh (increased IDSW)

---

## Production Recommendation

**Use `gated_a50_interp5` configuration for production:**

1. Core tracking metrics (HOTA, IDF1, MOTA) are stable
2. 4% fewer ID switches improves user experience
3. Smoother tracks with gap filling
4. Fast post-processing (< 4 seconds)
5. No additional ML models required

---

## Files

| File | Purpose |
|------|---------|
| `gated_a50_m100_b180/` | Raw tracker output (baseline) |
| `gated_a50_interp5/` | Post-processed output (production) |
| `ARTIFACTS/PROD_METRICS.json` | Machine-readable metrics |
| `scripts/postprocess_tracks.py` | Post-processing module |
| `scripts/run_postprocess_folder.py` | Batch post-processing |

---

## Commands Used

```powershell
# Activate environment
cd "C:\Users\ultra 9\Desktop\FYP\ai"
.\venv\Scripts\Activate.ps1

# Run tracker (already done)
.\venv\Scripts\python.exe scripts\run_bytetrack_on_det_app.py

# Run post-processing
.\venv\Scripts\python.exe scripts\run_postprocess_folder.py `
    outputs\soccernet_results\gated_a50_m100_b180 `
    --output outputs\soccernet_results\gated_a50_interp5 `
    --max-interp-gap 5 --max-merge-gap 0

# Evaluate
.\venv\Scripts\python.exe TrackEval\eval_soccernet.py --tracker gated_a50_interp5
```
