"""
Test SMTP email delivery.
Usage: python manage.py test_smtp recipient@example.com
"""
from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand, CommandError


class Command(BaseCommand):
    help = "Send a test email via the configured SMTP backend to verify delivery."

    def add_arguments(self, parser):
        parser.add_argument("recipient", help="Email address to send the test email to.")

    def handle(self, *args, **options):
        recipient = options["recipient"]
        host_user = getattr(settings, "EMAIL_HOST_USER", "")
        if not host_user:
            raise CommandError(
                "EMAIL_HOST_USER is not configured. "
                "Set it in backend/.env (e.g. your-email@gmail.com)."
            )

        self.stdout.write(f"SMTP host:     {settings.EMAIL_HOST}")
        self.stdout.write(f"SMTP port:     {settings.EMAIL_PORT}")
        self.stdout.write(f"Use TLS:       {settings.EMAIL_USE_TLS}")
        self.stdout.write(f"From:          {settings.DEFAULT_FROM_EMAIL}")
        self.stdout.write(f"Host user:     {host_user}")
        self.stdout.write(f"Sending to:    {recipient}")
        self.stdout.write("")

        try:
            send_mail(
                subject="Foulpraisal SMTP Test",
                message="This is a test email from Foulpraisal. If you see this, SMTP is working.",
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[recipient],
                fail_silently=False,
            )
        except Exception as exc:
            raise CommandError(f"SMTP send failed: {exc}")

        self.stdout.write(self.style.SUCCESS(f"✓ Test email sent to {recipient}"))
