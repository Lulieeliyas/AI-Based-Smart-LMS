import io
import logging
from django.core.files.base import ContentFile
from django.utils import timezone

logger = logging.getLogger(__name__)


def build_payment_receipt_pdf_bytes(payment) -> bytes:
    """Build a formatted PDF payment receipt for a verified FinePayment."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import inch
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "ReceiptTitle",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#1e3a8a"),
        spaceAfter=4,
    )
    subtitle_style = ParagraphStyle(
        "ReceiptSubtitle",
        parent=styles["Normal"],
        fontSize=10,
        textColor=colors.HexColor("#475569"),
        spaceAfter=16,
    )
    section_style = ParagraphStyle(
        "ReceiptSection",
        parent=styles["Heading3"],
        fontSize=11,
        textColor=colors.HexColor("#0f172a"),
        spaceBefore=10,
        spaceAfter=6,
    )

    fine = payment.fine
    user = payment.user
    provider_resp = payment.provider_response if isinstance(payment.provider_response, dict) else {}
    verified_dt = payment.verified_at or timezone.now()
    verified_str = timezone.localtime(verified_dt).strftime("%Y-%m-%d %H:%M:%S %Z")
    payer_name = (user.get_full_name() or "").strip() or user.username

    elements = [
        Paragraph("MAU Library Management System", title_style),
        Paragraph("Official Fine Payment Receipt (Verified)", subtitle_style),
    ]

    meta_rows = [
        ["Receipt No.", f"RCPT-{payment.pk:06d}"],
        ["Transaction Ref (tx_ref)", payment.tx_ref or "—"],
        ["Provider Reference", payment.provider_reference or "—"],
        ["Provider", payment.get_provider_display()],
        ["Payment Method", str(provider_resp.get("payment_method") or "Chapa")],
        ["Payment Status", payment.get_status_display()],
        ["Verified At", verified_str],
    ]
    elements.append(Paragraph("Transaction Details", section_style))
    meta_table = Table(meta_rows, colWidths=[2.3 * inch, 4.7 * inch])
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0f172a")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(meta_table)
    elements.append(Spacer(1, 10))

    payer_rows = [
        ["Payer Name", payer_name],
        ["Username", user.username],
        ["Email", user.email or "—"],
    ]
    elements.append(Paragraph("Payer Information", section_style))
    payer_table = Table(payer_rows, colWidths=[2.3 * inch, 4.7 * inch])
    payer_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0f172a")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(payer_table)
    elements.append(Spacer(1, 10))

    fine_rows = [
        ["Fine ID", f"#{fine.pk}"],
        ["Reason", fine.get_reason_display()],
        ["Description", Paragraph(fine.description or "—", styles["Normal"])],
        ["Total Fine Amount", f"{payment.currency} {fine.amount}"],
        ["Amount Paid (This Receipt)", f"{payment.currency} {payment.amount}"],
        ["Total Paid to Date", f"{payment.currency} {fine.paid_amount}"],
        ["Remaining Balance", f"{payment.currency} {fine.outstanding_balance}"],
        ["Fine Status", fine.get_status_display()],
    ]
    elements.append(Paragraph("Fine & Payment Summary", section_style))
    fine_table = Table(fine_rows, colWidths=[2.3 * inch, 4.7 * inch])
    fine_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                ("BACKGROUND", (0, 4), (-1, 4), colors.HexColor("#ecfdf5")),
                ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#0f172a")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (1, 4), (1, 4), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(fine_table)
    elements.append(Spacer(1, 18))
    elements.append(
        Paragraph(
            "This receipt was automatically generated upon successful payment verification.",
            subtitle_style,
        )
    )

    doc.build(elements)
    return buffer.getvalue()


def attach_payment_receipt_pdf(payment) -> bool:
    """
    Generate and attach a PDF receipt to `payment.receipt` if not already attached.
    Returns True if a receipt was generated and saved, False otherwise.
    """
    if payment.receipt:
        return False

    try:
        pdf_bytes = build_payment_receipt_pdf_bytes(payment)
        safe_ref = "".join(ch for ch in (payment.tx_ref or str(payment.pk)) if ch.isalnum() or ch in ("-", "_"))
        filename = f"chapa-receipt-{safe_ref or payment.pk}.pdf"
        payment.receipt.save(filename, ContentFile(pdf_bytes), save=True)
        return True
    except Exception:
        logger.exception("Failed to generate PDF receipt for payment %s", payment.pk)
        return False
