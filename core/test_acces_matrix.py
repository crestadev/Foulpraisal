from django.test import TestCase
from django.contrib.auth.models import User, Group
from django.urls import reverse

from accounts.models import Organisation
from accounts.roles import ROLE_ANALYST, ROLE_REFEREE, ROLE_COACH

class AccessMatrixTests(TestCase):
    def setUp(self):
        # Orgs
        self.org_free = Organisation.objects.create(name="Org Free", plan="FREE")
        self.org_premium = Organisation.objects.create(name="Org Premium", plan="PREMIUM")

        # Groups
        self.g_analyst, _ = Group.objects.get_or_create(name=ROLE_ANALYST)
        self.g_referee, _ = Group.objects.get_or_create(name=ROLE_REFEREE)
        self.g_coach, _ = Group.objects.get_or_create(name=ROLE_COACH)

        # Users
        self.analyst_free = self._mk_user("analyst_free", self.org_free, self.g_analyst)
        self.analyst_premium = self._mk_user("analyst_premium", self.org_premium, self.g_analyst)
        self.referee_free = self._mk_user("ref_free", self.org_free, self.g_referee)
        self.referee_premium = self._mk_user("ref_premium", self.org_premium, self.g_referee)
        self.coach_free = self._mk_user("coach_free", self.org_free, self.g_coach)
        self.coach_premium = self._mk_user("coach_premium", self.org_premium, self.g_coach)

    def _mk_user(self, username, org, group):
        u = User.objects.create_user(username=username, password="pass123")
        u.profile.organisation = org
        u.profile.save()
        u.groups.add(group)
        return u

    def _get(self, username, url_name):
        self.client.logout()
        self.client.login(username=username, password="pass123")
        return self.client.get(reverse(url_name))

    def test_matrix(self):
        # Endpoints
        DASH = "dashboard"
        UPLOAD = "upload"
        LIVE = "live_start"
        MANUAL = "manual_trigger"
        OVERRIDE = "override"
        EXPORT = "export_reports"
        ANALYTICS = "player_analytics"

        # Dashboard: everyone logged-in can access
        self.assertEqual(self._get("analyst_free", DASH).status_code, 200)
        self.assertEqual(self._get("ref_premium", DASH).status_code, 200)
        self.assertEqual(self._get("coach_free", DASH).status_code, 200)

        # Upload: Analyst-only, Free and Premium both allowed
        self.assertEqual(self._get("analyst_free", UPLOAD).status_code, 200)
        self.assertEqual(self._get("analyst_premium", UPLOAD).status_code, 200)
        self.assertEqual(self._get("coach_premium", UPLOAD).status_code, 403)
        self.assertEqual(self._get("ref_premium", UPLOAD).status_code, 403)

        # Live: Analyst + Premium feature
        self.assertEqual(self._get("analyst_free", LIVE).status_code, 403)
        self.assertEqual(self._get("analyst_premium", LIVE).status_code, 200)
        self.assertEqual(self._get("ref_premium", LIVE).status_code, 403)

        # Manual trigger: Referee + Premium feature
        self.assertEqual(self._get("ref_free", MANUAL).status_code, 403)
        self.assertEqual(self._get("ref_premium", MANUAL).status_code, 200)
        self.assertEqual(self._get("coach_premium", MANUAL).status_code, 403)

        # Override: Referee-only (no subscription gate)
        self.assertEqual(self._get("ref_free", OVERRIDE).status_code, 200)
        self.assertEqual(self._get("ref_premium", OVERRIDE).status_code, 200)
        self.assertEqual(self._get("analyst_premium", OVERRIDE).status_code, 403)

        # Export: Analyst + Premium feature
        self.assertEqual(self._get("analyst_free", EXPORT).status_code, 403)
        self.assertEqual(self._get("analyst_premium", EXPORT).status_code, 200)
        self.assertEqual(self._get("coach_premium", EXPORT).status_code, 403)

        # Player analytics: Coach-only (as per our current demo)
        self.assertEqual(self._get("coach_free", ANALYTICS).status_code, 200)
        self.assertEqual(self._get("coach_premium", ANALYTICS).status_code, 200)
        self.assertEqual(self._get("analyst_premium", ANALYTICS).status_code, 403)
