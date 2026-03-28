"""
Invoice generation service — creates Invoice records and PDF files.
"""
import io
import logging
import os
from datetime import datetime

from django.conf import settings
from django.core.files.base import ContentFile
from django.utils import timezone

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Spacer, Paragraph
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

from apps.subscriptions.models import Invoice, PaymentRecord

logger = logging.getLogger(__name__)


def _next_invoice_number():
    """Generate the next sequential invoice number: FP-INV-YYYYMM-XXXX."""
    now = timezone.now()
    prefix = f"FP-INV-{now.strftime('%Y%m')}-"
    last = (
        Invoice.objects.filter(invoice_number__startswith=prefix)
        .order_by("-invoice_number")
        .values_list("invoice_number", flat=True)
        .first()
    )
    if last:
        try:
            seq = int(last.split("-")[-1]) + 1
        except (ValueError, IndexError):
            seq = 1
    else:
        seq = 1
    return f"{prefix}{seq:04d}"


def _resolve_billing_email(organization):
    """Return org contact email, or fallback to org admin (owner) email."""
    if organization.contact_email:
        return organization.contact_email
    if organization.owner_user and organization.owner_user.email:
        return organization.owner_user.email
    return ""


def generate_invoice_pdf(invoice):
    """Generate a branded PDF for the given Invoice and save it to the pdf_file field."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=25 * mm, rightMargin=25 * mm,
                            topMargin=20 * mm, bottomMargin=20 * mm)

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("InvTitle", parent=styles["Title"], fontSize=22,
                                 textColor=colors.HexColor("#1e293b"), spaceAfter=4)
    subtitle_style = ParagraphStyle("InvSub", parent=styles["Normal"], fontSize=10,
                                    textColor=colors.HexColor("#64748b"), spaceAfter=12)
    label_style = ParagraphStyle("Label", parent=styles["Normal"], fontSize=9,
                                 textColor=colors.HexColor("#94a3b8"))
    value_style = ParagraphStyle("Value", parent=styles["Normal"], fontSize=11,
                                 textColor=colors.HexColor("#1e293b"))
    brand_style = ParagraphStyle("Brand", parent=styles["Title"], fontSize=26,
                                 textColor=colors.HexColor("#1e293b"), alignment=0, spaceAfter=2)

    elements = []

    # Brand header
    brand_text = '<font color="#1e293b"><b>Foul</b></font><font color="#EC8864"><b>praisal</b></font>'
    elements.append(Paragraph(brand_text, brand_style))
    elements.append(Paragraph("Football Analysis Platform", subtitle_style))
    elements.append(Spacer(1, 6 * mm))

    # Invoice title + number
    elements.append(Paragraph("INVOICE", title_style))
    elements.append(Spacer(1, 2 * mm))

    # Invoice details table
    amount_display = f"Rs. {invoice.amount / 100:,.2f}"
    fmt = "%B %d, %Y"

    details = [
        ["Invoice Number", invoice.invoice_number],
        ["Invoice Date", invoice.issued_at.strftime(fmt) if invoice.issued_at else timezone.now().strftime(fmt)],
        ["Organization", invoice.organization.name],
        ["Billed To", invoice.billed_to_email],
        ["Plan", invoice.plan_name],
        ["Duration", "1 Year"],
        ["Amount Paid", amount_display],
        ["Currency", invoice.currency],
        ["Payment Method", invoice.payment_method.capitalize()],
        ["Transaction Reference", invoice.transaction_reference or "N/A"],
        ["Activation Date", invoice.subscription_start.strftime(fmt)],
        ["Expiry Date", invoice.subscription_end.strftime(fmt)],
        ["Status", invoice.get_status_display()],
    ]

    # Convert to Paragraph for styling
    styled_details = []
    for label, value in details:
        styled_details.append([
            Paragraph(label, label_style),
            Paragraph(str(value), value_style),
        ])

    table = Table(styled_details, colWidths=[55 * mm, 100 * mm])
    table.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LINEBELOW", (0, 0), (-1, -2), 0.5, colors.HexColor("#e2e8f0")),
        ("LINEBELOW", (0, -1), (-1, -1), 1, colors.HexColor("#1e293b")),
    ]))
    elements.append(table)
    elements.append(Spacer(1, 15 * mm))

    # Footer
    footer_style = ParagraphStyle("Footer", parent=styles["Normal"], fontSize=9,
                                  textColor=colors.HexColor("#94a3b8"), alignment=1)
    elements.append(Paragraph("Thank you for your subscription!", footer_style))
    elements.append(Spacer(1, 3 * mm))
    elements.append(Paragraph("Foulpraisal &mdash; Football Analysis Platform", footer_style))

    doc.build(elements)
    buf.seek(0)

    filename = f"{invoice.invoice_number}.pdf"
    invoice.pdf_file.save(filename, ContentFile(buf.read()), save=True)
    logger.info("Generated invoice PDF: %s", invoice.pdf_file.name)
    return invoice


def create_invoice_for_payment(*, payment, subscription, organization):
    """
    Create an Invoice record and generate its PDF after a successful payment.

    Returns the Invoice instance, or None if an invoice already exists for this payment.
    """
    # Idempotency: don't create duplicate invoices for the same payment
    existing = Invoice.objects.filter(payment=payment).first()
    if existing:
        logger.info("Invoice already exists for payment %s: %s", payment.pk, existing.invoice_number)
        return existing

    billing_email = _resolve_billing_email(organization)
    invoice_number = _next_invoice_number()

    invoice = Invoice.objects.create(
        organization=organization,
        subscription=subscription,
        payment=payment,
        invoice_number=invoice_number,
        billed_to_email=billing_email,
        plan_name=subscription.plan.display_name,
        amount=payment.amount,
        currency="NPR",
        payment_method=payment.gateway,
        transaction_reference=payment.transaction_id,
        subscription_start=subscription.updated_at,
        subscription_end=subscription.expires_at,
        status=Invoice.Status.PAID,
    )

    try:
        generate_invoice_pdf(invoice)
    except Exception as exc:
        logger.error("Failed to generate invoice PDF for %s: %s", invoice.invoice_number, exc)
        # Invoice record still exists — PDF can be regenerated later

    logger.info("Invoice created: %s for org=%s payment=%s", invoice_number, organization.name, payment.pk)
    return invoice
