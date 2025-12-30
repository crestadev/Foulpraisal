from django.test import TestCase
from django.contrib.auth.models import User, Group
from django.urls import reverse
from accounts.models import Organisation
from accounts.roles import ROLE_ANALYST, ROLE_REFEREE

class FeatureGateTests(TestCase):
    def setUp(self):
        self.org_free = Organisation.objects.create(name="Free Org", plan="FREE")
        self.org_premium = Organisation.objects.create(name="Premium Org", plan="PREMIUM")

        self.g_analyst = Group.objects.get_or_create(name=ROLE_ANALYST)[0]
        self.g_referee = Group.objects.get_or_create(name=ROLE_REFEREE)[0]

        self.analyst_free = User.objects.create_user("analyst_free2", password="pass123")
        self.analyst_free.profile.organisation = self.org_free
        self.analyst_free.profile.save()
        self.analyst_free.groups.add(self.g_analyst)

        self.analyst_premium = User.objects.create_user("analyst_premium2", password="pass123")
        self.analyst_premium.profile.organisation = self.org_premium
        self.analyst_premium.profile.save()
        self.analyst_premium.groups.add(self.g_analyst)

        self.referee_free = User.objects.create_user("ref_free", password="pass123")
        self.referee_free.profile.organisation = self.org_free
        self.referee_free.profile.save()
        self.referee_free.groups.add(self.g_referee)

        self.referee_premium = User.objects.create_user("ref_premium", password="pass123")
        self.referee_premium.profile.organisation = self.org_premium
        self.referee_premium.profile.save()
        self.referee_premium.groups.add(self.g_referee)

    def test_free_cannot_start_live(self):
        self.client.login(username="analyst_free2", password="pass123")
        resp = self.client.get(reverse("live_start"))
        self.assertEqual(resp.status_code, 403)

    def test_premium_can_start_live(self):
        self.client.login(username="analyst_premium2", password="pass123")
        resp = self.client.get(reverse("live_start"))
        self.assertEqual(resp.status_code, 200)

    def test_free_referee_cannot_manual_trigger(self):
        self.client.login(username="ref_free", password="pass123")
        resp = self.client.get(reverse("manual_trigger"))
        self.assertEqual(resp.status_code, 403)

    def test_premium_referee_can_manual_trigger(self):
        self.client.login(username="ref_premium", password="pass123")
        resp = self.client.get(reverse("manual_trigger"))
        self.assertEqual(resp.status_code, 200)

    def test_free_analyst_cannot_export_reports(self):
        self.client.login(username="analyst_free2", password="pass123")
        resp = self.client.get(reverse("export_reports"))
        self.assertEqual(resp.status_code, 403)

    def test_premium_analyst_can_export_reports(self):
        self.client.login(username="analyst_premium2", password="pass123")
        resp = self.client.get(reverse("export_reports"))
        self.assertEqual(resp.status_code, 200)
