import sys
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

from django.conf import settings
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.books.models import Book
from apps.users.models import AuthorizedUser
from apps.notifications.models import Notification
from apps.notifications.services import (
    NotificationService,
    dispatch_email_and_sms_alerts,
    send_email_and_sms_alert,
)
from apps.fines.models import Fine, FinePayment

from .models import BorrowRecord, BookWaitlist


def _user_has_active_borrow(user):
    """Return True if the user already has any unreturned/active borrowing record."""
    return BorrowRecord.objects.filter(
        user=user,
        status__in=[
            BorrowRecord.Status.PENDING,
            BorrowRecord.Status.ISSUED,
            BorrowRecord.Status.OVERDUE,
            BorrowRecord.Status.RETURN_REQUESTED,
            BorrowRecord.Status.AWAITING_PAYMENT,
            BorrowRecord.Status.READY_TO_RETURN,
        ],
    ).exists()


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

    if getattr(user, 'role', None) == 'guest' and getattr(book, 'is_private', False):
        raise ValueError("Private books are restricted to registered members only.")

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


@transaction.atomic
def online_borrow_book(
    user,
    book_id,
    *,
    full_name="",
    id_number="",
    email="",
    phone="",
    selfie_photo=None,
    id_photo=None,
    require_identity=True,
):
    """
    Self-service online borrowing:
    - Enforces single-book limit (cannot borrow another book until current one is returned).
    - Requires identity details + selfie photo + ID photo.
    - If book is available: borrows immediately (ISSUED) without librarian approval.
    - If book is unavailable: places user in BookWaitlist queue to auto-borrow on return.
    """
    if not user.is_approved_member():
        raise ValueError("Your account is not approved to borrow books.")

    if _user_has_active_borrow(user):
        raise ValueError(
            "You already have an active borrowed book. Please return it before borrowing another book."
        )

    clean_id = (id_number or getattr(user, "student_id", "") or "").strip()
    clean_email = (email or getattr(user, "email", "") or "").strip()
    clean_phone = (phone or getattr(user, "phone", "") or "").strip()
    clean_name = (full_name or user.get_full_name() or user.username).strip()

    if require_identity:
        if not clean_id or not clean_email or not clean_phone:
            raise ValueError("ID number, email, and phone number are required to borrow online.")
        if not selfie_photo or not id_photo:
            raise ValueError("Both selfie photo and ID photo are required to borrow online.")

    try:
        book = Book.objects.select_for_update().get(id=book_id)
    except Book.DoesNotExist:
        raise ValueError("Book not found.")

    if getattr(user, "role", None) == "guest" and getattr(book, "is_private", False):
        raise ValueError("Private books are restricted to registered members only.")

    if getattr(book, "access_type", None) == Book.AccessType.PUBLIC:
        raise ValueError("Public open access books are for online reading only and cannot be borrowed.")

    book_code = (getattr(book, "isbn", "") or f"BK-{book.id}").strip()

    # Keep user's profile identity fields synced when missing
    user_updates = []
    if clean_id and not getattr(user, "student_id", ""):
        user.student_id = clean_id
        user_updates.append("student_id")
    if clean_phone and not getattr(user, "phone", ""):
        user.phone = clean_phone
        user_updates.append("phone")
    if user_updates:
        user.save(update_fields=user_updates)

    if book.available_copies > 0:
        days = get_borrowing_period(user)
        today = timezone.localdate()
        due_date = today + timedelta(days=days)

        book.available_copies -= 1
        book.save(update_fields=["available_copies"])

        record = BorrowRecord.objects.create(
            user=user,
            book=book,
            due_date=due_date,
            status=BorrowRecord.Status.ISSUED,
            borrow_mode=BorrowRecord.BorrowMode.ONLINE,
            borrower_full_name=clean_name,
            borrower_id_number=clean_id,
            borrower_email=clean_email,
            borrower_phone=clean_phone,
            book_code=book_code,
            selfie_photo=selfie_photo,
            id_photo=id_photo,
        )

        msg = f"You have borrowed '{book.title}' online. Due date: {due_date}."
        _notify(
            user,
            "Book Borrowed Online",
            msg,
            notif_type="borrow_activity",
            link=f"/borrowings?borrow_id={record.id}",
            data={
                "borrow_id": record.id,
                "book_id": book.id,
                "due_date": str(due_date),
            },
        )
        send_email_and_sms_alert(
            user,
            subject=f"Book Borrowed: {book.title}",
            message=msg,
            email_override=clean_email,
            phone_override=clean_phone,
        )
        return {"queued": False, "record": record}

    # Book is currently unavailable -> add to waitlist queue
    existing_wait = BookWaitlist.objects.filter(
        user=user,
        book=book,
        status=BookWaitlist.Status.WAITING,
    ).first()
    if existing_wait:
        position = BookWaitlist.objects.filter(
            book=book,
            status=BookWaitlist.Status.WAITING,
            created_at__lte=existing_wait.created_at,
        ).count()
        return {"queued": True, "waitlist": existing_wait, "position": position}

    waitlist = BookWaitlist.objects.create(
        user=user,
        book=book,
        borrower_full_name=clean_name,
        borrower_id_number=clean_id,
        borrower_email=clean_email,
        borrower_phone=clean_phone,
        selfie_photo=selfie_photo,
        id_photo=id_photo,
        status=BookWaitlist.Status.WAITING,
    )
    position = BookWaitlist.objects.filter(
        book=book,
        status=BookWaitlist.Status.WAITING,
        created_at__lte=waitlist.created_at,
    ).count()

    _notify(
        user,
        "Added to Book Waitlist",
        f"'{book.title}' is currently borrowed. You are #{position} in the waitlist and will borrow it automatically once returned.",
        notif_type="borrow_activity",
        link=f"/books/{book.id}",
        data={"book_id": book.id, "waitlist_id": waitlist.id, "position": position},
    )
    return {"queued": True, "waitlist": waitlist, "position": position}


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


# STUDENT: REQUEST OR AUTO-COMPLETE BOOK RETURN

def _restore_inventory_and_fulfill_waitlist(book):
    """Increment available copies and auto-issue to the first eligible waitlist entry."""
    became_available = book.available_copies == 0
    book.available_copies += 1
    book.save(update_fields=["available_copies"])

    auto_issued_waitlist = None
    waiting_entries = BookWaitlist.objects.select_for_update().select_related("user").filter(
        book=book,
        status=BookWaitlist.Status.WAITING,
    ).order_by("created_at")

    for entry in waiting_entries:
        if not entry.user.is_approved_member() or _user_has_active_borrow(entry.user):
            continue
        if book.available_copies <= 0:
            break

        days = get_borrowing_period(entry.user)
        due_date = timezone.localdate() + timedelta(days=days)
        book.available_copies -= 1
        book.save(update_fields=["available_copies"])
        became_available = False

        new_borrow = BorrowRecord.objects.create(
            user=entry.user,
            book=book,
            due_date=due_date,
            status=BorrowRecord.Status.ISSUED,
            borrow_mode=BorrowRecord.BorrowMode.ONLINE,
            borrower_full_name=entry.borrower_full_name or entry.user.get_full_name() or entry.user.username,
            borrower_id_number=entry.borrower_id_number or getattr(entry.user, "student_id", ""),
            borrower_email=entry.borrower_email or entry.user.email,
            borrower_phone=entry.borrower_phone or getattr(entry.user, "phone", ""),
            book_code=(getattr(book, "isbn", "") or f"BK-{book.id}"),
            selfie_photo=entry.selfie_photo,
            id_photo=entry.id_photo,
        )
        entry.status = BookWaitlist.Status.FULFILLED
        entry.fulfilled_at = timezone.now()
        entry.save(update_fields=["status", "fulfilled_at"])
        auto_issued_waitlist = (entry, new_borrow)
        break

    if auto_issued_waitlist:
        wait_entry, new_borrow = auto_issued_waitlist
        wait_msg = (
            f"Good news! '{book.title}' was returned and has been automatically issued to you from the waitlist. "
            f"Due date: {new_borrow.due_date}."
        )
        _notify(
            wait_entry.user,
            "Book Automatically Borrowed from Waitlist",
            wait_msg,
            notif_type="borrow_activity",
            link=f"/borrowings?borrow_id={new_borrow.id}",
            priority="high",
            data={"borrow_id": new_borrow.id, "book_id": book.id},
        )
        send_email_and_sms_alert(
            wait_entry.user,
            subject=f"Book Issued from Waitlist: {book.title}",
            message=wait_msg,
            email_override=wait_entry.borrower_email,
            phone_override=wait_entry.borrower_phone,
        )

    if became_available:
        NotificationService.notify_members_book_available(
            book,
            event="available",
        )


@transaction.atomic
def request_return(user, record_id, damage_status="none", damage_notes=""):
    if damage_status not in BorrowRecord.DamageStatus.values:
        raise ValueError("Invalid damage condition.")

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
        update_fields = ["fine", "status", "return_requested_at"]
        if damage_status != BorrowRecord.DamageStatus.NONE:
            record.damage_status = damage_status
            record.damage_notes = damage_notes or ""
            update_fields.extend(["damage_status", "damage_notes"])
        record.save(update_fields=update_fields)

        fine_msg = (
            f"A fine of ETB {fine_amount} applies to '{record.book.title}'. "
            "Please pay and upload your receipt to complete the return."
        )
        _notify(
            user,
            "Fine Payment Required for Return",
            fine_msg,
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
        send_email_and_sms_alert(
            user,
            subject=f"Fine Payment Required: {record.book.title}",
            message=fine_msg,
            email_override=getattr(record, "borrower_email", ""),
            phone_override=getattr(record, "borrower_phone", ""),
        )
        return record

    # If the user reported damage or lost book, send a return request for inspection & punishment payment
    if damage_status != BorrowRecord.DamageStatus.NONE:
        record.damage_status = damage_status
        record.damage_notes = damage_notes or ""
        record.status = BorrowRecord.Status.RETURN_REQUESTED
        record.return_requested_at = timezone.now()
        record.save(update_fields=["damage_status", "damage_notes", "status", "return_requested_at"])

        dmg_msg = (
            f"Your return request for '{record.book.title}' ({damage_status}) "
            "was sent to the librarian for inspection and fine assessment."
        )
        _notify(
            user,
            "Return Request Submitted",
            dmg_msg,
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
        send_email_and_sms_alert(
            user,
            subject=f"Return Inspection Required: {record.book.title}",
            message=dmg_msg,
            email_override=getattr(record, "borrower_email", ""),
            phone_override=getattr(record, "borrower_phone", ""),
        )
        NotificationService.notify_librarians_borrow_event(
            record,
            event="return_requested",
        )
        return record

    # Book is fine (no overdue fine, no open fine, no damage) -> return automatically without sending a request
    record.damage_status = BorrowRecord.DamageStatus.NONE
    record.status = BorrowRecord.Status.RETURNED
    record.return_date = today
    record.return_requested_at = timezone.now()
    record.save(update_fields=["damage_status", "status", "return_date", "return_requested_at"])

    _restore_inventory_and_fulfill_waitlist(record.book)

    _notify(
        user,
        "Book Returned",
        f"'{record.book.title}' was returned automatically with no fine.",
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

    inspection_msg = (
        f"Inspection completed for '{record.book.title}' "
        f"(Condition: {damage_status}). Total fine: ETB {total_fine}."
    )
    _notify(
        record.user,
        "Return Inspection Completed",
        inspection_msg,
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

    if damage_status != BorrowRecord.DamageStatus.NONE or total_fine > Decimal("0.00"):
        alert_subject = (
            f"Lost Book Notice: {record.book.title}"
            if damage_status == BorrowRecord.DamageStatus.LOST
            else f"Damaged Book / Fine Notice: {record.book.title}"
        )
        send_email_and_sms_alert(
            record.user,
            subject=alert_subject,
            message=inspection_msg,
            email_override=getattr(record, "borrower_email", ""),
            phone_override=getattr(record, "borrower_phone", ""),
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

    if record.damage_status == BorrowRecord.DamageStatus.LOST or fine.reason == Fine.Reason.LOST:
        record.status = BorrowRecord.Status.RETURNED
        record.return_date = timezone.localdate()
        record.return_confirmed_by = librarian
        record.save(update_fields=["status", "return_date", "return_confirmed_by"])
    else:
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
        unpaid_details = ", ".join(
            f"#{f.pk} ({f.get_reason_display()}: ETB {f.outstanding_balance})"
            for f in _record_fines(record)
            if f.status not in (Fine.Status.PAID, Fine.Status.WAIVED)
            and f.outstanding_balance > Decimal("0.00")
        )
        raise ValueError(
            f"The fine must be paid and verified before finalizing the return. Unpaid fine(s): {unpaid_details}"
            if unpaid_details
            else "The fine must be paid and verified before finalizing the return."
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
    auto_issued_waitlist = None
    if record.damage_status != BorrowRecord.DamageStatus.LOST:
        became_available = record.book.available_copies == 0
        record.book.available_copies += 1
        record.book.save(update_fields=["available_copies"])

        # Auto-issue immediately to the first eligible waiting user in BookWaitlist
        waiting_entries = BookWaitlist.objects.select_for_update().select_related("user").filter(
            book=record.book,
            status=BookWaitlist.Status.WAITING,
        ).order_by("created_at")

        for entry in waiting_entries:
            if not entry.user.is_approved_member() or _user_has_active_borrow(entry.user):
                continue
            if record.book.available_copies <= 0:
                break

            days = get_borrowing_period(entry.user)
            due_date = timezone.localdate() + timedelta(days=days)
            record.book.available_copies -= 1
            record.book.save(update_fields=["available_copies"])
            became_available = False

            new_borrow = BorrowRecord.objects.create(
                user=entry.user,
                book=record.book,
                due_date=due_date,
                status=BorrowRecord.Status.ISSUED,
                borrow_mode=BorrowRecord.BorrowMode.ONLINE,
                borrower_full_name=entry.borrower_full_name or entry.user.get_full_name() or entry.user.username,
                borrower_id_number=entry.borrower_id_number or getattr(entry.user, "student_id", ""),
                borrower_email=entry.borrower_email or entry.user.email,
                borrower_phone=entry.borrower_phone or getattr(entry.user, "phone", ""),
                book_code=(getattr(record.book, "isbn", "") or f"BK-{record.book.id}"),
                selfie_photo=entry.selfie_photo,
                id_photo=entry.id_photo,
            )
            entry.status = BookWaitlist.Status.FULFILLED
            entry.fulfilled_at = timezone.now()
            entry.save(update_fields=["status", "fulfilled_at"])
            auto_issued_waitlist = (entry, new_borrow)
            break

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

    if auto_issued_waitlist:
        wait_entry, new_borrow = auto_issued_waitlist
        wait_msg = (
            f"Good news! '{record.book.title}' was returned and has been automatically issued to you from the waitlist. "
            f"Due date: {new_borrow.due_date}."
        )
        _notify(
            wait_entry.user,
            "Book Automatically Borrowed from Waitlist",
            wait_msg,
            notif_type="borrow_activity",
            link=f"/borrowings?borrow_id={new_borrow.id}",
            priority="high",
            data={"borrow_id": new_borrow.id, "book_id": record.book_id},
        )
        send_email_and_sms_alert(
            wait_entry.user,
            subject=f"Book Issued from Waitlist: {record.book.title}",
            message=wait_msg,
            email_override=wait_entry.borrower_email,
            phone_override=wait_entry.borrower_phone,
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
def librarian_direct_issue(
    librarian,
    target_user,
    book_id,
    custom_due_date=None,
    due_days=None,
    issue_date=None,
    full_name="",
    id_number="",
    email="",
    phone="",
    book_code="",
):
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

    if getattr(target_user, 'role', None) == 'guest' and getattr(book, 'is_private', False):
        raise ValueError("Private books are restricted to registered members only.")

    if getattr(book, 'access_type', None) == Book.AccessType.PUBLIC:
        raise ValueError("Public open access books are reserved for online reading and cannot be checked out for physical borrowing.")

    if book.available_copies <= 0:
        raise ValueError("No available copies of this book in stock.")

    resolved_name = (full_name or target_user.get_full_name() or target_user.username or "").strip()
    resolved_id = (id_number or getattr(target_user, "student_id", "") or "").strip()
    resolved_email = (email or getattr(target_user, "email", "") or "").strip()
    resolved_phone = (phone or getattr(target_user, "phone", "") or "").strip()
    resolved_code = (book_code or getattr(book, "isbn", "") or f"BK-{book.id}").strip()

    if not resolved_name or not resolved_id or not resolved_email or not resolved_phone:
        raise ValueError(
            "Student/Borrower ID, full name, email, and phone number are required for physical borrowing registration."
        )

    try:
        validate_email(resolved_email)
    except DjangoValidationError:
        raise ValueError("Please provide a valid email address.")

    # Resolve borrowing date (issue_date)
    if issue_date:
        if isinstance(issue_date, str):
            try:
                resolved_issue_date = date.fromisoformat(issue_date)
            except ValueError:
                raise ValueError("Invalid borrowing date format. Use YYYY-MM-DD.")
        else:
            resolved_issue_date = issue_date
    else:
        resolved_issue_date = timezone.localdate()

    # Calculate due date
    if custom_due_date:
        if isinstance(custom_due_date, str):
            try:
                due_date = date.fromisoformat(custom_due_date)
            except ValueError:
                raise ValueError("Invalid expected return date format. Use YYYY-MM-DD.")
        else:
            due_date = custom_due_date
    elif due_days:
        due_date = resolved_issue_date + timedelta(days=int(due_days))
    else:
        try:
            days = get_borrowing_period(target_user)
        except Exception:
            days = getattr(settings, "BORROW_DAYS", 14)
        due_date = resolved_issue_date + timedelta(days=days)

    if due_date < resolved_issue_date:
        raise ValueError("Expected return date cannot be earlier than the borrowing date.")

    active_statuses = [
        BorrowRecord.Status.PENDING,
        BorrowRecord.Status.ISSUED,
        BorrowRecord.Status.OVERDUE,
        BorrowRecord.Status.RETURN_REQUESTED,
        BorrowRecord.Status.AWAITING_PAYMENT,
        BorrowRecord.Status.READY_TO_RETURN,
    ]
    duplicate_filter = Q(user=target_user)
    if resolved_id:
        duplicate_filter |= Q(borrower_id_number__iexact=resolved_id)

    if BorrowRecord.objects.filter(
        duplicate_filter,
        book=book,
        status__in=active_statuses,
    ).exists():
        raise ValueError(
            "Duplicate registration prevented: this borrower already has an active borrowing record for this book."
        )

    # Keep user profile fields synchronized if missing
    user_updates = []
    if resolved_id and not getattr(target_user, "student_id", None):
        target_user.student_id = resolved_id
        user_updates.append("student_id")
    if resolved_phone and not getattr(target_user, "phone", None):
        target_user.phone = resolved_phone[:15]
        user_updates.append("phone")
    if user_updates:
        target_user.save(update_fields=user_updates)

    book.available_copies -= 1
    book.save(update_fields=["available_copies"])

    record = BorrowRecord.objects.create(
        user=target_user,
        book=book,
        due_date=due_date,
        status=BorrowRecord.Status.ISSUED,
        issued_by=librarian,
        borrow_mode=BorrowRecord.BorrowMode.PHYSICAL,
        borrower_full_name=resolved_name,
        borrower_id_number=resolved_id,
        borrower_email=resolved_email,
        borrower_phone=resolved_phone,
        book_code=resolved_code,
    )

    # BorrowRecord.issue_date uses auto_now_add=True; persist explicit borrowing date if provided
    if issue_date and record.issue_date != resolved_issue_date:
        BorrowRecord.objects.filter(pk=record.pk).update(issue_date=resolved_issue_date)
        record.refresh_from_db(fields=["issue_date"])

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

def mark_overdue_records(force=False):
    cache_key = "mark_overdue_records:last_run"
    if not force and "test" not in sys.argv:
        if cache.get(cache_key):
            return 0
        cache.set(cache_key, True, timeout=300)

    return _run_mark_overdue_records()


@transaction.atomic
def _run_mark_overdue_records():
    today = timezone.localdate()

    overdue_records = (
        BorrowRecord.objects.select_for_update()
        .select_related("book", "user")
        .filter(
            status__in=[
                BorrowRecord.Status.ISSUED,
                BorrowRecord.Status.OVERDUE,
            ],
            due_date__lt=today,
        )
    )

    count = 0
    queued_alerts = []

    for record in overdue_records:
        overdue_amount = calculate_overdue_fine(record.due_date, today)
        existing_fine = (
            Fine.objects.select_for_update()
            .filter(overdue_borrow_record=record)
            .first()
        )

        if existing_fine is None and overdue_amount > Decimal("0.00"):
            Fine.objects.create(
                user=record.user,
                borrow_record=record,
                overdue_borrow_record=record,
                reason=Fine.Reason.OVERDUE,
                description=(
                    f"Overdue fine for '{record.book.title}' "
                    f"(Due: {record.due_date})."
                ),
                amount=overdue_amount,
                paid_amount=Decimal("0.00"),
                status=Fine.Status.UNPAID,
                payment_due_date=today + timedelta(days=7),
            )
            synced_fine_balance = overdue_amount
        elif existing_fine is not None:
            if existing_fine.status not in (Fine.Status.PAID, Fine.Status.WAIVED):
                if overdue_amount > existing_fine.amount:
                    existing_fine.amount = overdue_amount
                    existing_fine.status = (
                        Fine.Status.PARTIALLY_PAID
                        if existing_fine.paid_amount > Decimal("0.00")
                        else Fine.Status.UNPAID
                    )
                    existing_fine.save(update_fields=["amount", "status", "updated_at"])
                synced_fine_balance = existing_fine.outstanding_balance
            else:
                synced_fine_balance = Decimal("0.00")
        else:
            synced_fine_balance = overdue_amount

        record.status = BorrowRecord.Status.OVERDUE
        record.fine = synced_fine_balance
        record.save(update_fields=["status", "fine"])

        today_overdue_qs = Notification.objects.filter(
            user=record.user,
            type="overdue",
            created_at__date=today,
            data__borrow_id=record.id,
        ).order_by("-created_at")
        sent_today_count = today_overdue_qs.count()
        last_sent = today_overdue_qs.first()
        can_send_now = (
            sent_today_count == 0
            or (
                sent_today_count == 1
                and last_sent is not None
                and (timezone.now() - last_sent.created_at) >= timedelta(hours=6)
            )
        )

        if can_send_now:
            days_overdue = (today - record.due_date).days
            reminder_num = sent_today_count + 1
            overdue_msg = (
                f"Overdue Notice (Day {days_overdue} · Alert {reminder_num}/2): "
                f"Your borrowed book '{record.book.title}' was due on {record.due_date} "
                f"({days_overdue} day(s) overdue). Current debt: ETB {synced_fine_balance}. "
                f"Please return it promptly."
            )
            _notify(
                record.user,
                "Book Overdue & Debt Notice",
                overdue_msg,
                notif_type="overdue",
                link=f"/borrowings?borrow_id={record.id}",
                priority="urgent",
                data={
                    "borrow_id": record.id,
                    "book_id": record.book_id,
                    "days_overdue": days_overdue,
                    "fine": str(synced_fine_balance),
                    "daily_alert_number": reminder_num,
                },
            )
            queued_alerts.append((
                record.user,
                f"Overdue Book Alert ({days_overdue}d): {record.book.title}",
                overdue_msg,
                getattr(record, "borrower_email", ""),
                getattr(record, "borrower_phone", ""),
            ))

        count += 1

    if queued_alerts:
        if "test" in sys.argv:
            dispatch_email_and_sms_alerts(queued_alerts)
        else:
            transaction.on_commit(lambda: dispatch_email_and_sms_alerts(queued_alerts))

    # Also trigger daily due-date reminders (3 days left, 1 day left, due today)
    NotificationService.send_borrow_due_reminders()

    return count