# Futsal Foul Review System - Backend

Django REST Framework backend for the Futsal Foul Review System.

## Quick Start

### 1. Prerequisites

- Python 3.11+
- MySQL (or use SQLite for development)
- pip

### 2. Setup Virtual Environment

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate

# Linux/Mac
source venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment

Create a `.env` file in the `backend/` directory:

```env
SECRET_KEY=your-secret-key-here
DEBUG=True

# Database (MySQL)
DB_NAME=fyp_db
DB_USER=root
DB_PASSWORD=yourpassword
DB_HOST=localhost
DB_PORT=3306

# For SQLite (development only), comment out MySQL and use:
# DATABASE_URL=sqlite:///db.sqlite3
```

### 5. Run Migrations

```bash
python manage.py migrate
```

### 6. Create Superuser (optional)

```bash
python manage.py createsuperuser
```

### 7. Run Development Server

```bash
python manage.py runserver
```

The API will be available at `http://localhost:8000/api/`

---

## API Endpoints

### Authentication
- `POST /api/auth/register/` - Register organisation with admin user
- `POST /api/auth/login/` - Get JWT tokens
- `POST /api/auth/refresh/` - Refresh JWT token
- `GET /api/auth/me/` - Get current user

### Dashboard
- `GET /api/dashboard/` - Dashboard stats

### Teams & Players
- `GET/POST /api/teams/` - List/create teams
- `GET/POST /api/teams/<team_id>/players/` - List/create players

### Matches
- `GET/POST /api/matches/` - List/create matches

### Media
- `GET /api/matches/<match_id>/media/` - List media
- `POST /api/matches/<match_id>/media/upload/` - Upload video
- `POST /api/matches/<match_id>/media/import-url/` - Import from URL

### Processing
- `POST /api/matches/<match_id>/process/start/` - Start processing
- `GET /api/matches/<match_id>/process/status/` - Get status

### Live Mode
- `POST /api/matches/<match_id>/live/start/` - Start live session
- `POST /api/matches/<match_id>/live/stop/` - Stop live session
- `GET/POST /api/matches/<match_id>/live/events/` - Live events

### Stream
- `GET/POST /api/matches/<match_id>/stream/config/` - Stream configuration
- `POST /api/matches/<match_id>/stream/connect/` - Connect stream
- `GET /api/matches/<match_id>/stream/status/` - Stream status

### Incidents
- `GET /api/incidents/` - **Org-wide incidents** (with optional filters)
- `GET /api/matches/<match_id>/incidents/` - Match-specific incidents
- `POST /api/matches/<match_id>/incidents/manual/` - Create manual incident
- `PATCH /api/incidents/<incident_id>/override/` - Override incident (decision)
- `PATCH /api/incidents/<incident_id>/clip/` - Update clip window

### Results & Stats
- `GET /api/matches/<match_id>/results/` - Match results
- `GET /api/matches/<match_id>/player-stats/` - Player statistics

### Invites
- `POST /api/org/invite/` - Send invite
- `POST /api/org/invite/accept/` - Accept invite

---

## User Roles

| Role | Permissions |
|------|-------------|
| ORG_ADMIN | Full access |
| MANAGER | Team/match management |
| COACH | View only |
| REFEREE | Live mode, incidents |
| ANALYST | Upload mode, analysis |

---

## Troubleshooting

### "Failed to load incidents"
Make sure you're calling the correct endpoint:
- For all org incidents: `GET /api/incidents/`
- For specific match: `GET /api/matches/<match_id>/incidents/`

### MySQL connection issues
Ensure MySQL is running and credentials in `.env` are correct:
```bash
mysql -u root -p
CREATE DATABASE fyp_db;
```

### CORS issues
Check `CORS_ALLOWED_ORIGINS` in settings.py matches your frontend URL.
