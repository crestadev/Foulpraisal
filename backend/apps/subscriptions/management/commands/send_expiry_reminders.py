"""
Management command: send_expiry_reminders
=========================================
Sends email reminders to organizations whose Premium subscription
is expiring within the next N days (default: 7).

Usage:
  python manage.py send_expiry_reminders            # 7-day default
  python manage.py send_expiry_reminders --days 3   # 3-day lookahead
"""
import logging

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from apps.subscriptions.models import OrganizationSubscription
from apps.subscriptions.services.notification_service import _resolve_recipient_email
from services.email import build_branded_email, send_mail_with_log

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Send expiry reminder emails to organizations with subscriptions expiring soon."

    def add_arguments(self, parser):
        parser.add_argument(
            "--days",
            type=int,
            default=7,
            help="Send reminders for subscriptions expiring within this many days (default: 7).",
        )

    def handle(self, *args, **options):
        days = options["days"]
        now = timezone.now()
        cutoff = now + timezone.timedelta(days=days)

        expiring = OrganizationSubscription.objects.filter(
            status=OrganizationSubscription.Status.ACTIVE,
            plan__name="premium",
            expires_at__isnull=False,
            expires_at__gt=now,
            expires_at__lte=cutoff,
        ).select_related("organization", "plan")

        total = expiring.count()
        self.stdout.write(f"Found {total} subscription(s) expiring within {days} day(s).")

        sent = 0
        skipped = 0

        for sub in expiring:
            org = sub.organization
            recipient = _resolve_recipient_email(org)
            if not recipient:
                self.stdout.write(self.style.WARNING(f"  SKIP {org.name} — no email"))
                skipped += 1
                continue

            days_left = (sub.expires_at - now).days
            expiry_str = sub.expires_at.strftime("%B %d, %Y")
            frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173")

            body_html = f"""
            <div style="text-align:center;margin-bottom:24px;">
                <div style="display:inline-block;background:#fef3c7;border-radius:50%;padding:16px;margin-bottom:12px;">
                    <span style="font-size:32px;">&#9888;</span>
                </div>
                <h2 style="color:#1e293b;margin:0 0 4px;font-size:20px;">Subscription Expiring Soon</h2>
                <p style="color:#64748b;margin:0;font-size:14px;">
                    Your Premium plan expires in <strong>{days_left} day{"s" if days_left != 1 else ""}</strong>.
                </p>
            </div>

            <table style="width:100%;border-collapse:collapse;font-size:14px;">
                <tr>
                    <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;width:40%;">Organization</td>
                    <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{org.name}</td>
                </tr>
                <tr>
                    <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Current Plan</td>
                    <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{sub.plan.display_name}</td>
                </tr>
                <tr>
                    <td style="padding:10px 0;color:#64748b;border-bottom:1px solid #e2e8f0;">Expires On</td>
                    <td style="padding:10px 0;color:#1e293b;border-bottom:1px solid #e2e8f0;font-weight:600;">{expiry_str}</td>
                </tr>
            </table>

            <p style="margin-top:20px;color:#64748b;font-size:14px;">
                To avoid losing access to Premium features, please renew your subscription before the expiry date.
            </p>

            <div style="text-align:center;margin:28px 0 12px;">
                <a href="{frontend_url}/subscription"
                   style="display:inline-block;background:#2563eb;color:#ffffff;padding:12px 32px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">
                    Renew Subscription
                </a>
            </div>
            """

            html = build_branded_email(body_html)

            try:
                send_mail_with_log(
                    subject=f"Your Foulpraisal Premium subscription expires in {days_left} day{'s' if days_left != 1 else ''}",
                    body="",
                    html_body=html,
                    recipient_list=[recipient],
                    fail_silently=False,
                )
                sent += 1
                self.stdout.write(self.style.SUCCESS(f"  SENT {org.name} → {recipient}"))
            except Exception as exc:
                skipped += 1
                self.stdout.write(self.style.ERROR(f"  FAIL {org.name}: {exc}"))
                logger.error("Expiry reminder email failed for org=%s: %s", org.name, exc)

        self.stdout.write(
            self.style.SUCCESS(f"\nDone. Sent: {sent}, Skipped: {skipped}, Total: {total}")
        )
