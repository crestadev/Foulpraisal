# config/celery.py
"""
Celery configuration for the FYP backend.

Usage:
    # Start Celery worker (from backend directory):
    celery -A config worker -l INFO
    
    # Start Celery beat (for scheduled tasks):
    celery -A config beat -l INFO
"""
import os
from celery import Celery

# Set default Django settings
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

app = Celery('config')

# Load config from Django settings
app.config_from_object('django.conf:settings', namespace='CELERY')

# Auto-discover tasks in installed apps
app.autodiscover_tasks()


@app.task(bind=True, ignore_result=True)
def debug_task(self):
    """Debug task for testing Celery setup."""
    print(f'Request: {self.request!r}')
