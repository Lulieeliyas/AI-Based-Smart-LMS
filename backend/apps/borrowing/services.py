from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.books.models import Book
from apps.users.models import AuthorizedUser
from apps.notifications.models import Notification
from apps.fines.models import Fine

from .models import BorrowRecord


def get_borrowing_period(user):
    """
    Determine the borrowing period from the approved role
    and trusted admin-managed AuthorizedUser department.

    Academic staff: 30 days
    Health students: 30 days
    Law students: 30 days
    Other users: 14 days
    """
    if not user.is_approved_member():
        raise ValueError("Your account is not approved to borrow books.")

    if user.role == "academic_staff":
        return settings.BORROW_DAYS_ACADEMIC_STAFF

    if user.role == "student" and user.student_id:
        authorized_user = AuthorizedUser.objects.filter(
            student_id__iexact=user.student_id,
            is_authorized=True,
        ).only("department").first()

        if authorized_user:
            department = (authorized_user.department or "").strip().casefold()

            if "health" in department:
                return settings.BORROW_DAYS_HEALTH_STUDENT

            if "law" in department:
                return settings.BORROW_DAYS_LAW_STUDENT

    return settings.BORROW_DAYS_OTHER


def calculate_overdue_fine(due_date, calculation_date=None):
    calculation_date = calculation_date or timezone.localdate()

    if calculation_date <= due_date:
        return Decimal("0.00")

    days_late = (calculation_date - due_date).days
    daily_rate = Decimal(str(settings.FINE_PER_DAY))

    return (daily_rate * days_late).quantize(Decimal("0.01"))


def _notify(user, title, message):
    if user:
        Notification.objects.create(
            user=user,
            type="system",
            title=title,
            message=message,
        )


# STUDENT: SUBMIT A BORROWING REQUEST

@transaction.atomic
def issue_book(user, book_id):
    borrowing_days = get_borrowing_period(user)

    if not user.can_borrow():
        raise ValueError("You have reached your maximum borrowing limit.")

    try:
        book = Book.objects.select_for_update().get(id=book_id)
    except Book.DoesNotExist:
        raise ValueError("Book not found.")

    if book.available_copies <= 0:
        raise ValueError("No copies available.")

    active_statuses = [
        BorrowRecord.Status.PENDING,
        BorrowRecord.Status.ISSUED,
        BorrowRecord.Status.OVERDUE,
        BorrowRecord.Status.RETURN_REQUESTED,
        BorrowRecord.Status.AWAITING_PAYMENT,
        BorrowRecord.Status.READY_TO_RETURN,
    ]

    if BorrowRecord.objects.filter(
        user=user,
        book=book,
        status__in=active_statuses,
    ).exists():
        raise ValueError(
            "You already have an active request or borrowing for this book."
        )

    today = timezone.localdate()

    record = BorrowRecord.objects.create(
        user=user,
        book=book,
        due_date=today + timedelta(days=borrowing_days),
        status=BorrowRecord.Status.PENDING,
    )

    # Inventory is reduced only after librarian approval.
    _notify(
        user,
        "Borrowing Request Submitted",
        f"Your request for '{book.title}' is waiting for librarian approval.",
    )

    return record


# LIBRARIAN: APPROVE A BORROWING REQUEST

@transaction.atomic
def approve_borrow(record_id, librarian):
    record = BorrowRecord.objects.select_for_update().get(id=record_id)

    if record.status != BorrowRecord.Status.PENDING:
        raise ValueError("Only pending requests can be approved.")

    borrowing_days = get_borrowing_period(record.user)

    if (
        record.user.get_active_borrowings_count()
        >= record.user.max_books_allowed
    ):
        raise ValueError("This user has reached their borrowing limit.")

    book = Book.objects.select_for_update().get(id=record.book_id)

    if book.available_copies <= 0:
        raise ValueError("No available copies. Cannot approve this request.")

    today = timezone.localdate()

    book.available_copies -= 1
    book.save(update_fields=["available_copies"])

    record.status = BorrowRecord.Status.ISSUED
    record.issue_date = today
    record.due_date = today + timedelta(days=borrowing_days)
    record.save(update_fields=["status", "issue_date", "due_date"])

    _notify(
        record.user,
        "Borrowing Request Approved",
        (
            f"Your request for '{book.title}' was approved. "
            f"Your borrowing period is {borrowing_days} days. "
            f"Due date: {record.due_date}."
        ),
    )

    return record


# LIBRARIAN: REJECT A BORROWING REQUEST

@transaction.atomic
def reject_borrow(record_id, librarian):
    record = BorrowRecord.objects.select_for_update().get(id=record_id)

    if record.status != BorrowRecord.Status.PENDING:
        raise ValueError("Only pending requests can be rejected.")

    record.status = BorrowRecord.Status.REJECTED
    record.save(update_fields=["status"])

    _notify(
        record.user,
        "Borrowing Request Rejected",
        f"Your request for '{record.book.title}' was rejected by the librarian.",
    )

    return record


# STUDENT: REQUEST BOOK RETURN

@transaction.atomic
def request_return(user, record_id):
    record = BorrowRecord.objects.select_for_update().get(
        id=record_id,
        user=user,
    )

    allowed_statuses = [
        BorrowRecord.Status.ISSUED,
        BorrowRecord.Status.OVERDUE,
    ]

    if record.status not in allowed_statuses:
        raise ValueError("Only issued or overdue books can be returned.")

    record.status = BorrowRecord.Status.RETURN_REQUESTED
    record.return_requested_at = timezone.now()
    record.save(update_fields=["status", "return_requested_at"])

    _notify(
        user,
        "Return Request Submitted",
        f"Your return request for '{record.book.title}' was sent to the librarian.",
    )

    return record


def _record_fines(record):
    """Return all fines linked to this borrowing record without duplicates."""
    fines = list(Fine.objects.filter(borrow_record_id=record.pk))
    overdue_fine = Fine.objects.filter(
        overdue_borrow_record_id=record.pk
    ).first()

    if overdue_fine and all(item.pk != overdue_fine.pk for item in fines):
        fines.append(overdue_fine)

    return fines


def _has_unsettled_fines(record):
    """A waived fine is settled; other fines require a zero balance."""
    return any(
        fine.status not in (Fine.Status.PAID, Fine.Status.WAIVED)
        and fine.outstanding_balance > Decimal("0.00")
        for fine in _record_fines(record)
    )


# LIBRARIAN: INSPECT RETURNED BOOK

@transaction.atomic
def inspect_return(
    record_id,
    librarian,
    damage_status="none",
    damage_notes="",
    damage_fine="0",
):
    record = BorrowRecord.objects.select_for_update().select_related(
        "book", "user"
    ).get(id=record_id)

    if record.status != BorrowRecord.Status.RETURN_REQUESTED:
        raise ValueError("Only requested returns can be inspected.")

    if damage_status not in BorrowRecord.DamageStatus.values:
        raise ValueError("Invalid damage condition.")

    try:
        damage_amount = Decimal(str(damage_fine)).quantize(
            Decimal("0.01")
        )
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("Damage fine must be a valid amount.")

    if not damage_amount.is_finite() or damage_amount < Decimal("0.00"):
        raise ValueError("Damage fine must be a non-negative valid amount.")

    overdue_amount = calculate_overdue_fine(record.due_date)
    total_fine = (overdue_amount + damage_amount).quantize(
        Decimal("0.01")
    )

    record.damage_status = damage_status
    record.damage_notes = damage_notes
    record.damage_fine = damage_amount
    record.fine = total_fine
    record.inspected_at = timezone.now()

    # Only create a Fine when the inspection produces a positive amount.
    # Never overwrite an existing Fine or its payment history.
    if total_fine > Decimal("0.00"):
        if damage_status == BorrowRecord.DamageStatus.LOST:
            reason = Fine.Reason.LOST
        elif damage_amount > Decimal("0.00"):
            reason = Fine.Reason.DAMAGED
        else:
            reason = Fine.Reason.OVERDUE

        description = (
            f"Return inspection for '{record.book.title}'. "
            f"Overdue amount: ETB {overdue_amount}. "
            f"Damage amount: ETB {damage_amount}. "
            f"Damage condition: {record.get_damage_status_display()}."
        )

        Fine.objects.create(
            user=record.user,
            borrow_record=record,
            reason=reason,
            description=description,
            amount=total_fine,
            paid_amount=Decimal("0.00"),
            status=Fine.Status.UNPAID,
        )

    record.status = (
        BorrowRecord.Status.AWAITING_PAYMENT
        if _has_unsettled_fines(record)
        else BorrowRecord.Status.READY_TO_RETURN
    )

    record.save(update_fields=[
        "damage_status",
        "damage_notes",
        "damage_fine",
        "fine",
        "inspected_at",
        "status",
    ])

    _notify(
        record.user,
        "Return Inspection Completed",
        (
            f"Inspection completed for '{record.book.title}'. "
            f"Inspection fine: ETB {total_fine}."
        ),
    )

    return record


# LIBRARIAN: VERIFY FINE PAYMENT THROUGH CHAPA

@transaction.atomic
def verify_fine_payment(record_id, librarian, tx_ref=""):
    record = BorrowRecord.objects.select_for_update().select_related(
        "book", "user"
    ).get(id=record_id)

    if record.status != BorrowRecord.Status.AWAITING_PAYMENT:
        raise ValueError("This borrowing record is not awaiting payment.")

    if not tx_ref:
        raise ValueError("tx_ref is required for Chapa payment verification.")

    from apps.fines.models import FinePayment
    from apps.fines.services.payments import (
        ChapaPaymentError,
        verify_fine_payment as verify_chapa_payment,
    )

    # Check ownership BEFORE contacting Chapa or applying the payment.
    candidate = FinePayment.objects.select_related("fine").filter(
        tx_ref=tx_ref,
        user=record.user,
        provider=FinePayment.Provider.CHAPA,
    ).first()

    if candidate is None:
        raise ValueError(
            "Payment transaction not found for this borrower."
        )

    if (
        candidate.fine.borrow_record_id != record.pk
        and candidate.fine.overdue_borrow_record_id != record.pk
    ):
        raise ValueError(
            "This payment does not belong to this borrowing record."
        )

    try:
        payment = verify_chapa_payment(
            tx_ref=tx_ref,
            user=record.user,
        )
    except ChapaPaymentError:
        raise

    if payment.status != FinePayment.Status.SUCCESSFUL:
        raise ValueError("Chapa has not confirmed a successful payment.")

    if (
        payment.fine.borrow_record_id != record.pk
        and payment.fine.overdue_borrow_record_id != record.pk
    ):
        raise ValueError(
            "The verified payment does not belong to this borrowing record."
        )

    # Partial payments remain awaiting payment.
    if _has_unsettled_fines(record):
        return record

    record.status = BorrowRecord.Status.READY_TO_RETURN
    record.save(update_fields=["status"])

    _notify(
        record.user,
        "Fine Payment Verified",
        (
            f"Your Chapa payment (reference: {tx_ref}) was verified. "
            "All fines for this borrowing record are settled. "
            "Please complete the return with the librarian."
        ),
    )

    return record


# LIBRARIAN: FINALIZE BOOK RETURN

@transaction.atomic
def finalize_return(record_id, librarian):
    record = BorrowRecord.objects.select_for_update().select_related(
        "book", "user"
    ).get(id=record_id)

    if record.status != BorrowRecord.Status.READY_TO_RETURN:
        raise ValueError(
            "Complete inspection and any required payment before finalizing the return."
        )

    linked_fines = _record_fines(record)

    if record.fine > Decimal("0.00") and not linked_fines:
        raise ValueError(
            "A payable fine is recorded, but no Fine payment record exists. "
            "Please ask an administrator to review this borrowing record."
        )

    if _has_unsettled_fines(record):
        raise ValueError(
            "All fines linked to this borrowing record must be fully paid "
            "or waived before finalizing the return."
        )

    record.status = BorrowRecord.Status.RETURNED
    record.return_date = timezone.localdate()
    record.return_confirmed_by = librarian

    record.save(update_fields=[
        "status",
        "return_date",
        "return_confirmed_by",
    ])

    if record.damage_status != BorrowRecord.DamageStatus.LOST:
        record.book.available_copies += 1
        record.book.save(update_fields=["available_copies"])

    _notify(
        record.user,
        "Book Return Confirmed",
        f"The return of '{record.book.title}' has been finalized.",
    )

    return record


# SYSTEM: MARK OVERDUE BORROWINGS

@transaction.atomic
def mark_overdue_records():
    today = timezone.localdate()

    overdue_records = BorrowRecord.objects.filter(
        status__in=[
            BorrowRecord.Status.ISSUED,
            BorrowRecord.Status.OVERDUE,
        ],
        due_date__lt=today,
    ).select_related("user", "book")

    count = 0

    for record in overdue_records:
        days_late = (today - record.due_date).days
        fine_amount = calculate_overdue_fine(record.due_date, today)

        record.status = BorrowRecord.Status.OVERDUE
        record.fine = fine_amount
        record.save(update_fields=["status", "fine"])

        notification, created = Notification.objects.get_or_create(
            user=record.user,
            type="overdue",
            data__borrow_id=record.id,
            defaults={
                "title": "Book Overdue",
                "message": (
                    f"Your borrowed book '{record.book.title}' "
                    f"is {days_late} days overdue. "
                    f"Current fine: ETB {fine_amount}. "
                    "Please return the book and review your fine."
                ),
                "data": {
                    "borrow_id": record.id,
                    "book_id": record.book.id,
                    "days_overdue": days_late,
                    "fine": str(fine_amount),
                    "currency": "ETB",
                    "reason": "overdue",
                },
            },
        )

        if not created:
            notification.title = "Book Overdue"
            notification.message = (
                f"Your borrowed book '{record.book.title}' "
                f"is {days_late} days overdue. "
                f"Current fine: ETB {fine_amount}. "
                "Please return the book and review your fine."
            )
            notification.data = {
                "borrow_id": record.id,
                "book_id": record.book.id,
                "days_overdue": days_late,
                "fine": str(fine_amount),
                "currency": "ETB",
                "reason": "overdue",
            }
            notification.save(update_fields=["title", "message", "data"])

        count += 1

    return count
