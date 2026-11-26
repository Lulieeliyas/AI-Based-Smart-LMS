
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.books.models import Book
from apps.users.models import AuthorizedUser
from apps.notifications.models import Notification
from apps.fines.models import Fine, FinePayment

from .models import BorrowRecord
from django.utils import timezone


def get_borrowing_period(user):
    """
    Return the borrowing period according to the approved
    role and trusted department in AuthorizedUser.

    Academic staff: 30 days
    Health students: 30 days
    Law students: 30 days
    Everyone else: 14 days
    """

    if not user.is_approved_member():
        raise ValueError(
            "Your account is not approved to borrow books."
        )

    # Academic staff receive 30 days.
    if user.role == "academic_staff":
        return settings.BORROW_DAYS_ACADEMIC_STAFF

    # Only students are eligible for the Health/Law exception.
    if user.role == "student" and user.student_id:
        authorized_user = AuthorizedUser.objects.filter(
            student_id__iexact=user.student_id,
            is_authorized=True,
        ).only("department").first()

        if authorized_user:
            trusted_department = (
                authorized_user.department or ""
            ).strip().casefold()

            if "health" in trusted_department:
                return settings.BORROW_DAYS_HEALTH_STUDENT

            if "law" in trusted_department:
                return settings.BORROW_DAYS_LAW_STUDENT

    # All other users receive the standard borrowing period.
    return settings.BORROW_DAYS_OTHER


def calculate_overdue_fine(due_date, calculation_date=None):
    """
    Calculate overdue fine using the configured daily rate.

    Fine = overdue days * daily fine rate.
    Currency: ETB.
    """

    calculation_date = calculation_date or date.today()

    if calculation_date <= due_date:
        return Decimal("0.00")

    days_late = (calculation_date - due_date).days
    daily_rate = Decimal(str(settings.FINE_PER_DAY))

    return (daily_rate * days_late).quantize(Decimal("0.01"))


# ==========================================
# NOTIFICATION HELPER
# ==========================================

def _notify(user, title, message):
    if user:
        Notification.objects.create(
            user=user,
            type="system",
            title=title,
            message=message,
        )


# ==========================================
# STUDENT: REQUEST A BOOK
# ==========================================

@transaction.atomic
def issue_book(user, book_id):

    if not user.is_approved_member():
        raise ValueError(
            "Your account is not approved to borrow books."
        )

    if not user.can_borrow():
         raise ValueError(
        "You have reached your borrowing limit."
    )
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

    existing = BorrowRecord.objects.filter(
        user=user,
        book=book,
        status__in=active_statuses,
    ).exists()

    if existing:
        raise ValueError(
            "You already have an active request or borrowing for this book."
        )

    record = BorrowRecord.objects.create(
        user=user,
        book=book,
        due_date=date.today() + timedelta(
            days=settings.BORROW_DAYS
        ),
        status=BorrowRecord.Status.PENDING,
    )

    # Available copies are decreased only after librarian approval.

    _notify(
        user,
        "Borrowing Request Submitted",
        f"Your request for '{book.title}' is waiting for librarian approval.",
    )

    return record


# ==========================================
# LIBRARIAN: APPROVE BORROW REQUEST
# ==========================================

@transaction.atomic
def approve_borrow(record_id, librarian):

    record = BorrowRecord.objects.select_for_update().get(
        id=record_id
    )

    if record.status != BorrowRecord.Status.PENDING:
        raise ValueError(
            "Only pending requests can be approved."
        )

    if not record.user.is_approved_member():
        raise ValueError(
            "This student's account is not approved."
        )

    if (
        record.user.get_active_borrowings_count()
        >= record.user.max_books_allowed
    ):
         raise ValueError(
            "This student has reached their borrowing limit."
        )

    book = Book.objects.select_for_update().get(
        id=record.book_id
    )

    if book.available_copies <= 0:
        raise ValueError(
            "No available copies. Cannot approve this request."
        )

    book.available_copies -= 1
    book.save(update_fields=["available_copies"])

    today = date.today()

    record.status = BorrowRecord.Status.ISSUED
    record.issue_date = today
    record.due_date = today + timedelta(
        days=settings.BORROW_DAYS
    )

    record.save(
        update_fields=[
            "status",
            "issue_date",
            "due_date",
        ]
    )

    _notify(
        record.user,
        "Borrowing Request Approved",
        f"Your request for '{book.title}' was approved. Due date: {record.due_date}.",
    )

    return record


# ==========================================
# LIBRARIAN: REJECT BORROW REQUEST
# ==========================================

@transaction.atomic
def reject_borrow(record_id, librarian):

    record = BorrowRecord.objects.select_for_update().get(
        id=record_id
    )

    if record.status != BorrowRecord.Status.PENDING:
        raise ValueError(
            "Only pending requests can be rejected."
        )

    record.status = BorrowRecord.Status.REJECTED
    record.save(update_fields=["status"])

    _notify(
        record.user,
        "Borrowing Request Rejected",
        f"Your request for '{record.book.title}' was rejected by the librarian.",
    )

    return record


# ==========================================
# STUDENT: REQUEST BOOK RETURN
# ==========================================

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
        raise ValueError(
            "Only issued or overdue books can be returned."
        )

    record.status = BorrowRecord.Status.RETURN_REQUESTED
    record.return_requested_at = timezone.now()

    record.save(
        update_fields=[
            "status",
            "return_requested_at",
        ]
    )

    _notify(
        user,
        "Return Request Submitted",
        f"Your return request for '{record.book.title}' was sent to the librarian.",
    )

    return record


# ==========================================
# LIBRARIAN: INSPECT RETURNED BOOK
# ==========================================

@transaction.atomic
def inspect_return(
    record_id,
    librarian,
    damage_status="none",
    damage_notes="",
    damage_fine="0",
):

    record = BorrowRecord.objects.select_for_update().get(
        id=record_id
    )

    allowed_statuses = [
        BorrowRecord.Status.RETURN_REQUESTED,
        BorrowRecord.Status.ISSUED,
        BorrowRecord.Status.OVERDUE,
        BorrowRecord.Status.AWAITING_PAYMENT,
        BorrowRecord.Status.READY_TO_RETURN,
    ]

    if record.status not in allowed_statuses:
        raise ValueError(
            f"Cannot inspect a borrowing record with status '{record.status}'."
        )

    if damage_status not in BorrowRecord.DamageStatus.values:
        raise ValueError("Invalid damage condition.")

    try:
        damage_amount = Decimal(str(damage_fine))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError(
            "Damage fine must be a valid amount."
        )

    if not damage_amount.is_finite() or damage_amount < 0:
        raise ValueError(
            "Damage fine must be a non-negative valid amount."
        )

    today = date.today()

    overdue_days = max(
        (today - record.due_date).days,
        0,
    )

    overdue_amount = (
        Decimal(overdue_days)
        * Decimal(str(settings.FINE_PER_DAY))
    )

    total_fine = overdue_amount + damage_amount

    record.damage_status = damage_status
    record.damage_notes = damage_notes
    record.damage_fine = damage_amount
    record.fine = total_fine
    record.inspected_at = timezone.now()

    if total_fine > 0:
        record.status = BorrowRecord.Status.AWAITING_PAYMENT
    else:
        record.status = BorrowRecord.Status.READY_TO_RETURN

    record.save(
        update_fields=[
            "damage_status",
            "damage_notes",
            "damage_fine",
            "fine",
            "inspected_at",
            "status",
        ]
    )

    # Create or update a Fine record in apps.fines only when total_fine > 0.
    if total_fine > 0:
        if damage_status == BorrowRecord.DamageStatus.LOST:
            fine_reason = Fine.Reason.LOST
        elif damage_amount > 0:
            fine_reason = Fine.Reason.DAMAGED
        else:
            fine_reason = Fine.Reason.OVERDUE

        description = (
            f"Return inspection fine for '{record.book.title}' "
            f"(Overdue: ETB {overdue_amount}, Damage [{damage_status}]: ETB {damage_amount})."
        )
        if damage_notes:
            description += f" Notes: {damage_notes}"

        existing_fine = (
            Fine.objects
            .select_for_update()
            .filter(borrow_record=record)
            .exclude(status__in=[Fine.Status.PAID, Fine.Status.WAIVED])
            .first()
        )
        if existing_fine:
            existing_fine.reason = fine_reason
            existing_fine.description = description
            existing_fine.amount = total_fine
            if existing_fine.paid_amount >= total_fine:
                existing_fine.paid_amount = total_fine
                existing_fine.status = Fine.Status.PAID
            elif existing_fine.paid_amount > 0:
                existing_fine.status = Fine.Status.PARTIALLY_PAID
            else:
                existing_fine.status = Fine.Status.UNPAID
            existing_fine.save(
                update_fields=["reason", "description", "amount", "paid_amount", "status", "updated_at"]
            )
        else:
            Fine.objects.create(
                user=record.user,
                borrow_record=record,
                overdue_borrow_record=record if fine_reason == Fine.Reason.OVERDUE else None,
                reason=fine_reason,
                description=description,
                amount=total_fine,
                status=Fine.Status.UNPAID,
                payment_due_date=today + timedelta(days=7),
            )
    else:
        # Waive any open fine if re-inspection reduced the fine to zero.
        Fine.objects.filter(borrow_record=record).exclude(
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED]
        ).update(status=Fine.Status.WAIVED)

    _notify(
        record.user,
        "Return Inspection Completed",
        f"Inspection completed for '{record.book.title}'. Total fine: ETB {total_fine}.",
    )

    return record


# ==========================================
# LIBRARIAN: VERIFY FINE PAYMENT
# ==========================================

@transaction.atomic
def verify_fine_payment(
    record_id,
    librarian,
    transaction_reference="",
):

    record = BorrowRecord.objects.select_for_update().get(
        id=record_id
    )

    if record.status != BorrowRecord.Status.AWAITING_PAYMENT:
        raise ValueError(
            "This borrowing record is not awaiting payment."
        )

    fine = (
        Fine.objects
        .select_for_update()
        .filter(borrow_record=record)
        .exclude(status__in=[Fine.Status.PAID, Fine.Status.WAIVED])
        .first()
    )

    if fine is None:
        existing_paid = Fine.objects.filter(
            borrow_record=record,
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED],
        ).exists()
        if existing_paid:
            raise ValueError("This fine has already been paid.")
        raise ValueError("No payable fine record found for this borrowing.")

    remaining = fine.outstanding_balance
    if remaining > Decimal("0.00"):
        tx_ref = (transaction_reference or "").strip() or (
            f"MANUAL-BR-{record.id}-{int(timezone.now().timestamp())}"
        )
        FinePayment.objects.create(
            fine=fine,
            user=record.user,
            amount=remaining,
            currency="ETB",
            provider=FinePayment.Provider.CHAPA,
            tx_ref=tx_ref,
            provider_reference=tx_ref,
            status=FinePayment.Status.SUCCESSFUL,
            verified_at=timezone.now(),
            provider_response={
                "method": "librarian_manual_verification",
                "verified_by": getattr(librarian, "username", str(librarian.pk)),
            },
        )

    fine.paid_amount = fine.amount
    fine.status = Fine.Status.PAID
    fine.save(update_fields=["paid_amount", "status", "updated_at"])

    record.status = BorrowRecord.Status.READY_TO_RETURN
    record.save(update_fields=["status"])

    _notify(
        record.user,
        "Fine Payment Verified",
        f"Your payment of ETB {fine.amount} was verified. Please complete the return with the librarian.",
    )

    return record


# ==========================================
# LIBRARIAN: FINALIZE BOOK RETURN
# ==========================================

@transaction.atomic
def finalize_return(record_id, librarian):

    record = (
        BorrowRecord.objects
        .select_for_update()
        .select_related("book", "user")
        .get(id=record_id)
    )

    if record.status in (
        BorrowRecord.Status.RETURN_REQUESTED,
        BorrowRecord.Status.ISSUED,
        BorrowRecord.Status.OVERDUE,
    ) and record.fine == 0:
        record.damage_status = BorrowRecord.DamageStatus.NONE
        record.inspected_at = timezone.now()
        record.status = BorrowRecord.Status.READY_TO_RETURN
        record.save(update_fields=["damage_status", "inspected_at", "status"])

    if record.status != BorrowRecord.Status.READY_TO_RETURN:
        raise ValueError(
            "Complete inspection and any required payment before finalizing the return."
        )

    if record.fine > 0:

        unsettled = Fine.objects.filter(
            borrow_record=record,
        ).exclude(
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED]
        ).exists()

        if unsettled:
            raise ValueError(
                "The fine must be paid and verified before finalizing the return."
            )

    record.status = BorrowRecord.Status.RETURNED
    record.return_date = date.today()
    record.return_confirmed_by = librarian

    record.save(
        update_fields=[
            "status",
            "return_date",
            "return_confirmed_by",
        ]
    )

    # A lost book must not be added back to available inventory.

    if record.damage_status != BorrowRecord.DamageStatus.LOST:
        record.book.available_copies += 1
        record.book.save(
            update_fields=["available_copies"]
        )

    _notify(
        record.user,
        "Book Return Confirmed",
        f"The return of '{record.book.title}' has been finalized.",
    )

    return record


# ==========================================
# SYSTEM: MARK OVERDUE BORROWINGS
# ==========================================

@transaction.atomic
def librarian_direct_issue(librarian, target_user, book_id, custom_due_date=None, due_days=None):
    """
    Direct in-person physical issue by a librarian or admin.
    Immediately assigns the book to the target user and sets status to ISSUED.
    """
    if librarian.role not in ("librarian", "admin", "digital_officer"):
        raise ValueError("Only library staff can directly issue books.")

    try:
        book = Book.objects.select_for_update().get(id=book_id)
    except Book.DoesNotExist:
        raise ValueError("Book not found.")

    if book.available_copies <= 0:
        raise ValueError("No available copies of this book in stock.")

    # Calculate due date
    if custom_due_date:
        if isinstance(custom_due_date, str):
            due_date = date.fromisoformat(custom_due_date)
        else:
            due_date = custom_due_date
    elif due_days:
        due_date = date.today() + timedelta(days=int(due_days))
    else:
        try:
            days = get_borrowing_period(target_user)
        except Exception:
            days = getattr(settings, "BORROW_DAYS", 14)
        due_date = date.today() + timedelta(days=days)

    book.available_copies -= 1
    book.save(update_fields=["available_copies"])

    record = BorrowRecord.objects.create(
        user=target_user,
        book=book,
        issue_date=date.today(),
        due_date=due_date,
        status=BorrowRecord.Status.ISSUED,
    )

    _notify(
        target_user,
        "Book Issued by Librarian",
        f"'{book.title}' has been issued to you. Due date: {due_date}."
    )

    return record


@transaction.atomic
def renew_borrowing(record_id, user_or_staff, extra_days=14):
    """
    Extend the due date of an issued borrowing by extra_days.
    """
    record = BorrowRecord.objects.select_for_update().get(id=record_id)

    if record.status not in (BorrowRecord.Status.ISSUED, BorrowRecord.Status.OVERDUE):
        raise ValueError("Only currently issued or overdue records can be renewed.")

    base_date = max(record.due_date, date.today())
    new_due_date = base_date + timedelta(days=int(extra_days))

    record.due_date = new_due_date
    if record.status == BorrowRecord.Status.OVERDUE:
        record.status = BorrowRecord.Status.ISSUED
        record.fine = Decimal("0.00")

    record.save(update_fields=["due_date", "status", "fine"])

    _notify(
        record.user,
        "Borrowing Renewed",
        f"Borrowing for '{record.book.title}' has been extended to {new_due_date}."
    )

    return record


@transaction.atomic
def mark_overdue_records():

    today = date.today()

    overdue_records = BorrowRecord.objects.filter(
        status=BorrowRecord.Status.ISSUED,
        due_date__lt=today,
    )

    count = 0

    for record in overdue_records:

        days_late = (today - record.due_date).days

        record.status = BorrowRecord.Status.OVERDUE

        record.fine = (
            Decimal(days_late)
            * Decimal(str(settings.FINE_PER_DAY))
        )

        record.save(
            update_fields=[
                "status",
                "fine",
            ]
        )

        count += 1

    return count
