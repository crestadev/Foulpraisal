from django.contrib.auth.models import Group
from .roles import ALL_ROLES

def ensure_roles_exist():
    for role in ALL_ROLES:
        Group.objects.get_or_create(name=role)
