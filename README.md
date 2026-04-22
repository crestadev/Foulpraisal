# Foulpraisal

A web platform for football match analysis. It combines player detection and tracking, foul classification, and live match management into a single system that organisations can use to review matches and share results publicly.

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

All 38 backend tests should pass. Tests use an in-memory SQLite database and do not require MySQL.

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

## AI Models

**Player Detection & Tracking**
- Model: YOLOv8 (fine-tuned on football player detection dataset)
- Tracker: ByteTrack
- Output: per-frame bounding boxes with track IDs, team colour assignment, jersey recognition

**Foul Classification**
- Model: R(2+1)D-18 backbone (Kinetics-400 pre-trained) + attention head
- Checkpoint: `ai/foul/outputs_v7/checkpoints/best.pt` (Epoch 31, Seed 42)
- Val balanced accuracy: 0.652 | Val ROC-AUC: 0.705
- Inference: clips scored with a sliding window (3s window, 1.5s stride, threshold 0.5)

---

## Known Limitations

- FFmpeg must be installed and available on PATH for clip extraction and video re-encoding
- The AI pipeline is slow on CPU — a dedicated GPU is recommended for live inference
- The foul model was trained on the SoccerNet dataset which is heavily skewed toward fouls (~90%), so false positive rates may be high on clean footage
- RTSP stream support requires the server to be on the same network as the camera source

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
