from django.test import TestCase
from django.contrib.auth.models import User
from django.contrib.auth.tokens import default_token_generator
from django.urls import reverse
from django.utils.http import urlsafe_base64_encode
from django.utils.encoding import force_bytes


class InviteFlowTests(TestCase):
    def test_accept_invite_sets_password_and_activates(self):
        user = User.objects.create_user(username="invited_user", password="temp123")
        user.is_active = False
        user.save(update_fields=["is_active"])

        uidb64 = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)

        url = reverse("accept_invite", kwargs={"uidb64": uidb64, "token": token})

        resp_get = self.client.get(url)
        self.assertEqual(resp_get.status_code, 200)

        resp_post = self.client.post(url, {
            "new_password1": "StrongPass123!",
            "new_password2": "StrongPass123!",
        })
        self.assertEqual(resp_post.status_code, 302)  # redirect to login

        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertTrue(self.client.login(username="invited_user", password="StrongPass123!"))
