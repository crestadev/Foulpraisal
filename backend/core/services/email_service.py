# core/services/email_service.py
"""
Email service for sending notifications.
"""
from django.conf import settings
from django.core.mail import send_mail
from django.template.loader import render_to_string
import logging

logger = logging.getLogger(__name__)


class EmailService:
    """Service for sending emails."""

    @staticmethod
    def send_invite_email(invite):
        """
        Send organisation invite email.
        
        Args:
            invite: OrganisationInvite instance
        """
        try:
            frontend_url = getattr(settings, "FRONTEND_URL", "http://localhost:5173")
            accept_url = f"{frontend_url}/accept-invite?token={invite.token}"
            
            subject = f"You've been invited to join {invite.organisation.name}"
            message = f"""
Hello,

You have been invited to join {invite.organisation.name} as a {invite.get_role_display()}.

Click the link below to accept the invitation:
{accept_url}

This invitation will expire on {invite.expires_at.strftime('%Y-%m-%d %H:%M')}.

If you did not expect this invitation, please ignore this email.

Best regards,
The Match Analysis Team
            """.strip()

            send_mail(
                subject=subject,
                message=message,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[invite.email],
                fail_silently=False,
            )
            logger.info(f"Invite email sent to {invite.email}")
            return True
        except Exception as e:
            logger.error(f"Failed to send invite email to {invite.email}: {e}")
            return False

    @staticmethod
    def send_incident_alert(incident, recipients):
        """
        Send incident alert to specified recipients.
        
        Args:
            incident: Incident instance
            recipients: List of email addresses
        """
        try:
            subject = f"[{incident.priority}] New Incident: {incident.label}"
            message = f"""
A new incident has been flagged:

Match: {incident.match}
Label: {incident.label}
Priority: {incident.priority}
Source: {incident.source}
Status: {incident.status}

Notes: {incident.notes or 'No notes provided'}

Please review this incident in the Match Analysis platform.

Best regards,
The Match Analysis Team
            """.strip()

            send_mail(
                subject=subject,
                message=message,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=recipients,
                fail_silently=False,
            )
            logger.info(f"Incident alert sent to {len(recipients)} recipients")
            return True
        except Exception as e:
            logger.error(f"Failed to send incident alert: {e}")
            return False

    @staticmethod
    def send_processing_complete_notification(job, recipient_email):
        """
        Send notification when processing job completes.
        
        Args:
            job: ProcessingJob instance
            recipient_email: Email address to notify
        """
        try:
            status_text = "completed successfully" if job.status == "SUCCESS" else "failed"
            subject = f"Processing Job {status_text}"
            message = f"""
Your processing job has {status_text}.

Job Type: {job.job_type}
Status: {job.status}
Media: {job.media.original_filename if job.media else 'N/A'}

{f"Error: {job.error_message}" if job.error_message else ""}

Please check the Match Analysis platform for details.

Best regards,
The Match Analysis Team
            """.strip()

            send_mail(
                subject=subject,
                message=message,
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[recipient_email],
                fail_silently=False,
            )
            logger.info(f"Processing notification sent to {recipient_email}")
            return True
        except Exception as e:
            logger.error(f"Failed to send processing notification: {e}")
            return False
