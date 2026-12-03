# Foulpraisal - AI-Assisted Football Video Analysis

**Computer vision · Video action recognition · Multi-object tracking · Human-centred decision support**

Foulpraisal is an undergraduate research and software engineering project developed by Dev Shrestha as part of a BSc (Hons) Computing final-year project. It investigates the integration of computer vision and deep learning into football match analysis, with particular emphasis on foul recognition, player tracking and practical incident review.

The system combines an AI pipeline with a working web platform for uploaded and live match footage. It is designed to support human reviewers, not to replace referees or make autonomous officiating decisions.

## Research overview

### Research problem

Football foul recognition is challenging because of ambiguous player interactions, class imbalance, occlusion, camera viewpoint and the computational demands of video processing. A practical decision-support system must balance classification performance with computational cost and the need for human oversight.

### Research contributions

- Evaluated a proposed V7c ensemble against the SoccerNet VARS baseline for binary foul/no-foul classification.
- Investigated the minority no-foul class, with particular attention to reducing incorrect foul predictions.
- Integrated YOLOv8-based detection, ByteTrack, player re-identification and jersey recognition into a football analysis workflow.
- Evaluated pretrained and fine-tuned DeepReID configurations for player tracking, including identity consistency and identity switches.
- Integrated AI-generated incident candidates and confidence scores into a human review interface for recorded and live footage.

### Reported experimental results

The following results are reported in the undergraduate project report, Section 6.4.2, pp. 198–201 (Figures 235–239).

| Metric | SoccerNet VARS baseline | Proposed V7c ensemble |
|---|---:|---:|
| Balanced accuracy | 53.7% | **68.9%** |
| ROC-AUC | 56.2% | **70.8%** |
| No-foul recall | 28% | **61%** |
| No-foul F1-score | 0.18 | **0.34** |
| Foul precision | 0.91 | **0.94** |

The reported improvement in balanced accuracy is 15.2 percentage points. The no-foul recall improvement is particularly relevant to human review because incorrect foul predictions create unnecessary review workload.

These are project-reported experimental findings, not independently reproduced benchmark results. The exact evaluation split, ensemble configuration, seeds and evaluation commands must be documented and verified before treating the comparison as a reproducible benchmark.

The report also describes an efficiency comparison. Numerical speedup and parameter-reduction claims are intentionally not highlighted here until hardware, preprocessing, inference scope and trainable-versus-total parameter counts have been reconciled.

### System architecture

```mermaid
flowchart TD
    A[Uploaded or live football footage] --> B[Video processing and incident capture]
    B --> C[Player detection and tracking]
    C --> D[Re-identification and movement analysis]
    B --> E[Candidate clip extraction]
    E --> F[Video foul classification]
    D --> G[Match analysis workspace]
    F --> G
    G --> H[Human incident review]
```

This diagram represents the conceptual workflow rather than the exact execution order of every implementation component.

### Dataset and evaluation

The foul classification component uses SoccerNet data. The project report compares the proposed ensemble against a SoccerNet VARS baseline using balanced accuracy, ROC-AUC and per-class metrics. The dataset is imbalanced toward foul examples, which motivates evaluation beyond overall accuracy.

Dataset version, exact train/validation/test partitions, incident-level overlap checks and complete experiment configurations are reproducibility priorities. Dataset and footage use remain subject to the original licensing and access terms.

### Future research directions

- Resource-efficient temporal models for video action recognition.
- Class-aware training and improved minority-class recognition.
- Robustness across unseen camera angles, occlusions and recording conditions.
- Ablation studies and systematic error analysis.
- Fair accuracy–efficiency comparisons under consistent hardware and evaluation settings.
- Human-centred confidence estimation and incident prioritisation.

These are proposed extensions of the undergraduate work, not claims of completed experiments.

---

## What it does

- Detects players and the ball in match footage using YOLOv8
- Tracks players across frames using ByteTrack and computes speed, distance, and heatmaps
- Classifies potential fouls from video clips using a fine-tuned R(2+1)D model
- Supports live match sessions with manual incident triggering and real-time AI review
- Lets organisations manage members, teams, and matches under role-based access control
- Publishes match results and analysis to a public-facing organisation page
- Handles subscriptions and billing through Khalti

---

## Project Structure

```
FYP/
├── backend/        Django REST API
├── frontend/       React + Vite SPA
├── ai/             AI models and pipelines
```

---

## Requirements

- Python 3.10+
- Node.js 18+
- MySQL (database name: `foulpraisal`)
- FFmpeg (must be on PATH)
- A GPU is recommended for AI inference (CPU works but is slow)

---

## Setup

### 1. Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows
pip install -r requirements.txt
```

Copy `.env.example` to `.env` and fill in the values (see section below).

```bash
python manage.py migrate
python manage.py seed_rbac      # creates roles, permissions, and default plans
python manage.py createsuperuser
python manage.py runserver
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

The dev server runs on `http://localhost:5173`.

### 3. AI Environment

The AI pipeline uses a separate Python environment to avoid dependency conflicts with Django.

```bash
cd ai
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

The backend calls into this environment via subprocess. The path is configured in `backend/config/settings/base.py` and should point to `ai/venv/Scripts/python.exe` automatically if the folder structure is maintained.

---

## Environment Variables

Create `backend/.env` with the following:

```env
SECRET_KEY=your-django-secret-key
DEBUG=True

# Database (MySQL)
DB_NAME=foulpraisal
DB_USER=root
DB_PASSWORD=yourpassword
DB_HOST=localhost
DB_PORT=3306

# Email (SMTP)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_HOST_USER=your@gmail.com
EMAIL_HOST_PASSWORD=your-app-password   # Google App Password, not your account password
DEFAULT_FROM_EMAIL=Foulpraisal <your@gmail.com>

# Khalti payment gateway
KHALTI_SECRET_KEY=your-khalti-secret-key
KHALTI_BASE_URL=https://khalti.com/api/v2

# Media
MEDIA_ROOT=media/
```

> For Gmail SMTP, you must generate an App Password from your Google Account security settings. Plain account passwords are rejected.

---

## Running Tests

```bash
cd backend
python manage.py test
```

The original project documentation reports 38 backend tests. Tests use an in-memory SQLite database and do not require MySQL. Run the suite to confirm the current results.

To run AI model tests:

```bash
cd ai
venv\Scripts\activate
python -m pytest foul/tests/
```

---

## Roles

| Role | Access |
|---|---|
| `system_owner` | Full platform control, owner portal |
| `org_admin` | Full org control, live mode, publishing, billing |
| `competition_manager` | Create and schedule fixtures, assign officials |
| `match_official` | Operate live sessions, log match events |
| `analyst` | Run AI analysis, review foul candidates |

A user is assigned one role per organisation. The system owner is a separate flag (`is_system_owner`) on the user model.

---

## AI models and implementation

**Player Detection & Tracking**
- Model: YOLOv8 (fine-tuned on football player detection dataset)
- Tracker: ByteTrack
- Output: per-frame bounding boxes with track IDs, team colour assignment, jersey recognition

**Foul Classification — documented single-checkpoint configuration**
- Model: R(2+1)D-18 backbone (Kinetics-400 pre-trained) + attention head
- Checkpoint: `ai/foul/outputs_v7/checkpoints/best.pt` (Epoch 31, Seed 42)
- Reported validation balanced accuracy: 65.2%; validation ROC-AUC: 70.5%
- Inference: clips scored with a sliding window (3s window, 1.5s stride, threshold 0.5)

The single-checkpoint validation metrics above come from the existing repository documentation. They are distinct from the V7c ensemble comparison reported in the final-year project. The exact relationship between these configurations and their evaluation splits requires verification.

---

## Known limitations and responsible use

- FFmpeg must be installed and available on PATH for clip extraction and video re-encoding
- The AI pipeline is slow on CPU — a dedicated GPU is recommended for live inference
- The foul model was trained on the SoccerNet dataset which is heavily skewed toward fouls (~90%), so false positive rates may be high on clean footage
- RTSP stream support requires the server to be on the same network as the camera source
- Generalisation to unfamiliar competitions, camera angles and recording conditions requires further evaluation.
- Tracking errors may propagate into downstream analysis. Foul predictions are review candidates, not authoritative decisions.
- Use footage and datasets only with appropriate rights and respect applicable privacy and data protection obligations.

---

## Screenshots

**Login**

![Login](screenshots/readme/login.png)

**Dashboard**

![Dashboard](screenshots/readme/dashboard.png)

**Live Control**

![Live Control](screenshots/readme/live_control.png)

**Foul Review**

![Foul Review](screenshots/readme/foul_review.png)

**Public Match Page**

![Public Match](screenshots/readme/public_match.png)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Django 4.2, Django REST Framework, SimpleJWT |
| Frontend | React 18, Vite, Tailwind CSS, Recharts |
| Database | MySQL (production), SQLite (testing) |
| AI | PyTorch, YOLOv8, ByteTrack, R(2+1)D |
| Payments | Khalti |
| Reports | ReportLab (PDF invoice generation) |
| Video | FFmpeg, OpenCV |

---

## Research provenance and references

- Dev Shrestha, *Foulpraisal*, undergraduate final-year project report, module CS6P05NI, Sections 6.4.1–6.4.3. Results above are drawn from the report's printed pages 198–201.
- [SoccerNet](https://www.soccer-net.org/) — football video understanding datasets and research tasks.
- [PyTorch video models](https://docs.pytorch.org/vision/stable/models.html) — video classification model documentation.
- [Ultralytics YOLO](https://github.com/ultralytics/ultralytics) — object detection framework.
- [ByteTrack](https://github.com/ifzhang/ByteTrack) — multi-object tracking method.

**Project status:** undergraduate research prototype; further reproducibility work and experimental validation are planned. This repository does not claim peer-reviewed publication or production-ready autonomous officiating.
