from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.books.models import Book
from apps.users.models import AuthorizedUser
from apps.notifications.models import Notification
from apps.notifications.services import NotificationService
from apps.fines.models import Fine, FinePayment

from .models import BorrowRecord


# ==========================================
# BORROWING PERIOD
# ==========================================

def get_borrowing_period(user):
    """
    Determine the borrowing period from the approved role
    and trusted admin-managed AuthorizedUser department.

    Academic staff: BORROW_DAYS_ACADEMIC_STAFF (default 30)
    Health students: BORROW_DAYS_HEALTH_STUDENT (default 30)
    Law students: BORROW_DAYS_LAW_STUDENT (default 30)
    Everyone else: BORROW_DAYS_OTHER (default 14)
    """
    if not user.is_approved_member():
        raise ValueError("Your account is not approved to borrow books.")

    if user.role == "academic_staff":
        return getattr(settings, "BORROW_DAYS_ACADEMIC_STAFF", 30)

    if user.role == "student" and user.student_id:
        authorized_user = AuthorizedUser.objects.filter(
            student_id__iexact=user.student_id,
            is_authorized=True,
        ).only("department").first()

        if authorized_user:
            department = (authorized_user.department or "").strip().casefold()

            if "health" in department:
                return getattr(settings, "BORROW_DAYS_HEALTH_STUDENT", 30)

            if "law" in department:
                return getattr(settings, "BORROW_DAYS_LAW_STUDENT", 30)

    # All other users receive the standard borrowing period.
    return getattr(settings, "BORROW_DAYS_OTHER", 14)


def calculate_overdue_fine(due_date, calculation_date=None):
    calculation_date = calculation_date or timezone.localdate()

    if calculation_date <= due_date:
        return Decimal("0.00")

    days_late = (calculation_date - due_date).days
    daily_rate = Decimal(str(settings.FINE_PER_DAY))

    return (daily_rate * days_late).quantize(Decimal("0.01"))


def _notify(
    user,
    title,
    message,
    notif_type="borrow_activity",
    link="/borrowings",
    priority="medium",
    data=None,
):
    if user:
        payload = dict(data or {})
        if link and "link" not in payload:
            payload["link"] = link
        Notification.objects.create(
            user=user,
            type=notif_type,
            title=title,
            message=message,
            link=link,
            priority=priority,
            data=payload,
        )


# STUDENT: SUBMIT A BORROWING REQUEST

@transaction.atomic
def issue_book(user, book_id):
    if not user.is_approved_member():
        raise ValueError("Your account is not approved to borrow books.")
    if not user.can_borrow():
        raise ValueError("You have reached your borrowing limit.")

    try:
        book = Book.objects.select_for_update().get(id=book_id)
    except Book.DoesNotExist:
        raise ValueError("Book not found.")

    if getattr(book, 'access_type', None) == Book.AccessType.PUBLIC:
        raise ValueError("Public open access books are for online reading only and cannot be borrowed.")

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

    days = get_borrowing_period(user)
    today = timezone.localdate()

    record = BorrowRecord.objects.create(
        user=user,
        book=book,
        due_date=today + timedelta(days=days),
        status=BorrowRecord.Status.PENDING,
    )

    # Inventory is reduced only after librarian approval.
    _notify(
        user,
        "Borrowing Request Submitted",
        f"Your request for '{book.title}' is waiting for librarian approval.",
        notif_type="borrow_activity",
        link=f"/borrowings?borrow_id={record.id}",
        data={
            "borrow_id": record.id,
            "book_id": book.id,
            "i18n": {
                "key": "borrow_request_submitted",
                "params": {"title": book.title},
            },
        },
    )
    NotificationService.notify_librarians_borrow_event(record, event="requested")
    return record


# LIBRARIAN: APPROVE A BORROWING REQUEST

@transaction.atomic
def approve_borrow(record_id, librarian):
    record = BorrowRecord.objects.select_for_update().get(id=record_id)

    if record.status != BorrowRecord.Status.PENDING:
        raise ValueError("Only pending requests can be approved.")
    if not record.user.is_approved_member():
        raise ValueError("This user's account is not approved.")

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
    record.issued_by = librarian
    record.save(update_fields=["status", "issue_date", "due_date", "issued_by"])

    _notify(
        record.user,
        "Borrowing Request Approved",
        f"Your request for '{book.title}' was approved. Due date: {record.due_date}.",
        notif_type="borrow_activity",
        link=f"/borrowings?borrow_id={record.id}",
        priority="high",
        data={
            "borrow_id": record.id,
            "book_id": book.id,
            "due_date": str(record.due_date),
            "i18n": {
                "key": "borrow_request_approved",
                "params": {"title": book.title, "due_date": str(record.due_date)},
            },
        },
    )
    return record


# ==========================================
# LIBRARIAN: REJECT BORROW REQUEST
# ==========================================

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
        notif_type="borrow_activity",
        link=f"/borrowings?borrow_id={record.id}",
        priority="high",
        data={
            "borrow_id": record.id,
            "book_id": record.book_id,
            "i18n": {
                "key": "borrow_request_rejected",
                "params": {"title": record.book.title},
            },
        },
    )

    return record


# STUDENT: REQUEST BOOK RETURN

@transaction.atomic
def request_return(user, record_id):
    record = (
        BorrowRecord.objects
        .select_for_update()
        .select_related("book")
        .get(id=record_id, user=user)
    )

    if record.status == BorrowRecord.Status.RETURNED:
        raise ValueError("This book has already been returned.")

    if record.status == BorrowRecord.Status.REJECTED:
        raise ValueError("Rejected borrowing requests cannot be returned.")

    today = timezone.localdate()

    # Pending requests were never physically issued (copies were not decremented),
    # so returning/cancelling them closes the record immediately with no fine.
    if record.status == BorrowRecord.Status.PENDING:
        record.status = BorrowRecord.Status.RETURNED
        record.return_date = today
        record.return_requested_at = timezone.now()
        record.save(update_fields=["status", "return_date", "return_requested_at"])
        _notify(
            user,
            "Borrowing Request Closed",
            f"Your pending request for '{record.book.title}' was returned/closed.",
            notif_type="borrow_activity",
            link=f"/borrowings?borrow_id={record.id}",
            data={
                "borrow_id": record.id,
                "book_id": record.book_id,
                "i18n": {
                    "key": "borrow_request_closed",
                    "params": {"title": record.book.title},
                },
            },
        )
        return record

    if record.status == BorrowRecord.Status.READY_TO_RETURN:
        return record

    overdue_amount = calculate_overdue_fine(record.due_date, today)

    existing_open_fine = (
        Fine.objects
        .select_for_update()
        .filter(borrow_record=record)
        .exclude(status__in=[Fine.Status.PAID, Fine.Status.WAIVED])
        .first()
    )

    if overdue_amount > Decimal("0.00") or existing_open_fine is not None:
        fine_amount = existing_open_fine.amount if existing_open_fine else overdue_amount
        if existing_open_fine is None:
            Fine.objects.create(
                user=user,
                borrow_record=record,
                overdue_borrow_record=record,
                reason=Fine.Reason.OVERDUE,
                description=(
                    f"Overdue fine for '{record.book.title}' "
                    f"({max((today - record.due_date).days, 0)} days late)."
                ),
                amount=fine_amount,
                status=Fine.Status.UNPAID,
                payment_due_date=today + timedelta(days=7),
            )
        elif overdue_amount > existing_open_fine.amount:
            existing_open_fine.amount = overdue_amount
            existing_open_fine.save(update_fields=["amount", "updated_at"])
            fine_amount = overdue_amount

        record.fine = fine_amount
        record.status = BorrowRecord.Status.AWAITING_PAYMENT
        record.return_requested_at = record.return_requested_at or timezone.now()
        record.save(
            update_fields=[
                "fine",
                "status",
                "return_requested_at",
            ]
        )

        _notify(
            user,
            "Fine Payment Required for Return",
            f"A fine of ETB {fine_amount} applies to '{record.book.title}'. Please pay and upload your receipt to complete the return.",
            notif_type="fine_update",
            link="/fines",
            priority="high",
            data={
                "borrow_id": record.id,
                "book_id": record.book_id,
                "amount": str(fine_amount),
                "i18n": {
                    "key": "return_fine_required",
                    "params": {
                        "title": record.book.title,
                        "amount": str(fine_amount),
                    },
                },
            },
        )
        return record

    record.status = BorrowRecord.Status.RETURN_REQUESTED
    record.return_requested_at = timezone.now()
    record.save(update_fields=["status", "return_requested_at"])

    _notify(
        user,
        "Return Request Submitted",
        f"Your return request for '{record.book.title}' was sent to the librarian.",
        notif_type="borrow_activity",
        link=f"/borrowings?borrow_id={record.id}",
        data={
            "borrow_id": record.id,
            "book_id": record.book_id,
            "i18n": {
                "key": "return_request_submitted",
                "params": {"title": record.book.title},
            },
        },
    )
    NotificationService.notify_librarians_borrow_event(
        record,
        event="return_requested",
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
        damage_amount = Decimal(str(damage_fine)).quantize(
            Decimal("0.01")
        )
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("Damage fine must be a valid amount.")

    if not damage_amount.is_finite() or damage_amount < Decimal("0.00"):
        raise ValueError("Damage fine must be a non-negative valid amount.")

    today = timezone.localdate()
    overdue_amount = calculate_overdue_fine(record.due_date, today)
    total_fine = (overdue_amount + damage_amount).quantize(
        Decimal("0.01")
    )

    record.damage_status = damage_status
    record.damage_notes = damage_notes
    record.damage_fine = damage_amount
    record.fine = total_fine
    record.inspected_at = timezone.now()

    # Create or update a Fine record in apps.fines only when total_fine > 0.
    if total_fine > Decimal("0.00"):
        if damage_status == BorrowRecord.DamageStatus.LOST:
            fine_reason = Fine.Reason.LOST
        elif damage_amount > Decimal("0.00"):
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
                paid_amount=Decimal("0.00"),
                status=Fine.Status.UNPAID,
                payment_due_date=today + timedelta(days=7),
            )
    else:
        # Waive any open fine if re-inspection reduced the fine to zero.
        Fine.objects.filter(borrow_record=record).exclude(
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED]
        ).update(status=Fine.Status.WAIVED)

    record.status = (
        BorrowRecord.Status.AWAITING_PAYMENT
        if _has_unsettled_fines(record)
        else BorrowRecord.Status.READY_TO_RETURN
    )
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

    _notify(
        record.user,
        "Return Inspection Completed",
        (
            f"Inspection completed for '{record.book.title}'. "
            f"Inspection fine: ETB {total_fine}."
        ),
        notif_type="fine_update" if total_fine > Decimal("0.00") else "return_confirmation",
        link="/fines" if total_fine > Decimal("0.00") else f"/borrowings?borrow_id={record.id}",
        priority="high" if total_fine > Decimal("0.00") else "medium",
        data={
            "borrow_id": record.id,
            "book_id": record.book_id,
            "fine": str(total_fine),
            "i18n": {
                "key": "return_inspection_completed",
                "params": {
                    "title": record.book.title,
                    "fine": str(total_fine),
                },
            },
        },
    )

    return record


# LIBRARIAN: VERIFY FINE PAYMENT THROUGH CHAPA

@transaction.atomic
def verify_fine_payment(
    record_id,
    librarian,
    transaction_reference="",
    tx_ref="",
):
    record = BorrowRecord.objects.select_for_update().select_related(
        "book", "user"
    ).get(id=record_id)

    if record.status != BorrowRecord.Status.AWAITING_PAYMENT:
        raise ValueError("This borrowing record is not awaiting payment.")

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
    reference = (transaction_reference or tx_ref or "").strip()
    resolved_tx_ref = reference or (
        f"MANUAL-BR-{record.id}-{int(timezone.now().timestamp())}"
    )

    if remaining > Decimal("0.00"):
        provider = (
            FinePayment.Provider.MANUAL
            if not reference
            else FinePayment.Provider.CHAPA
        )

        FinePayment.objects.create(
            fine=fine,
            user=record.user,
            amount=remaining,
            currency="ETB",
            provider=provider,
            tx_ref=resolved_tx_ref,
            provider_reference=resolved_tx_ref,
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
        (
            f"Your payment (reference: {resolved_tx_ref}) was verified. "
            "All fines for this borrowing record are settled. "
            "Please complete the return with the librarian."
        ),
        notif_type="fine_payment_successful",
        link=f"/borrowings?borrow_id={record.id}",
        priority="medium",
        data={
            "borrow_id": record.id,
            "book_id": record.book_id,
            "tx_ref": resolved_tx_ref,
            "i18n": {
                "key": "borrow_fine_payment_verified",
                "params": {"tx_ref": resolved_tx_ref},
            },
        },
    )

    return record


# LIBRARIAN: FINALIZE BOOK RETURN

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

    if _has_unsettled_fines(record):
        raise ValueError(
            "The fine must be paid and verified before finalizing the return."
        )

    record.status = BorrowRecord.Status.RETURNED
    record.return_date = timezone.localdate()
    record.return_confirmed_by = librarian

    record.save(
        update_fields=[
            "status",
            "return_date",
            "return_confirmed_by",
        ]
    )

    # A lost book must not be added back to available inventory.
    became_available = False
    if record.damage_status != BorrowRecord.DamageStatus.LOST:
        became_available = record.book.available_copies == 0
        record.book.available_copies += 1
        record.book.save(update_fields=["available_copies"])

    _notify(
        record.user,
        "Book Return Confirmed",
        f"The return of '{record.book.title}' has been finalized.",
        notif_type="return_confirmation",
        link=f"/borrowings?borrow_id={record.id}",
        data={
            "borrow_id": record.id,
            "book_id": record.book_id,
            "i18n": {
                "key": "return_confirmed",
                "params": {"title": record.book.title},
            },
        },
    )

    if became_available:
        NotificationService.notify_members_book_available(
            record.book,
            event="available",
        )

    return record


# ==========================================
# LIBRARIAN: DIRECT ISSUE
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

    if getattr(book, 'access_type', None) == Book.AccessType.PUBLIC:
        raise ValueError("Public open access books are reserved for online reading and cannot be checked out for physical borrowing.")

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
        issue_date=timezone.localdate(),
        due_date=due_date,
        status=BorrowRecord.Status.ISSUED,
        issued_by=librarian,
    )

    _notify(
        target_user,
        "Book Issued by Librarian",
        f"'{book.title}' has been issued to you. Due date: {due_date}.",
        notif_type="borrow_activity",
        link=f"/borrowings?borrow_id={record.id}",
        data={
            "borrow_id": record.id,
            "book_id": book.id,
            "due_date": str(due_date),
            "i18n": {
                "key": "book_issued_by_librarian",
                "params": {"title": book.title, "due_date": str(due_date)},
            },
        },
    )

    return record


# ==========================================
# LIBRARIAN: RENEW BORROWING
# ==========================================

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
        f"Borrowing for '{record.book.title}' has been extended to {new_due_date}.",
        notif_type="borrow_activity",
        link=f"/borrowings?borrow_id={record.id}",
        data={
            "borrow_id": record.id,
            "book_id": record.book_id,
            "due_date": str(new_due_date),
            "i18n": {
                "key": "borrowing_renewed",
                "params": {
                    "title": record.book.title,
                    "due_date": str(new_due_date),
                },
            },
        },
    )

    return record


# ==========================================
# SYSTEM: MARK OVERDUE BORROWINGS
# ==========================================

@transaction.atomic
def mark_overdue_records():
    today = timezone.localdate()

    overdue_records = BorrowRecord.objects.filter(
        status__in=[
            BorrowRecord.Status.ISSUED,
            BorrowRecord.Status.OVERDUE,
        ],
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