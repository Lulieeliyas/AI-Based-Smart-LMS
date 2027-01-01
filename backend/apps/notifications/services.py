import logging
import sys
import threading
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone

from apps.borrowing.models import BorrowRecord

from .models import Notification
from .realtime import publish_notifications_created

logger = logging.getLogger(__name__)


def send_email_and_sms_alert(user, subject, message, email_override="", phone_override=""):
    """Best-effort email and SMS delivery for due-date and overdue alerts."""
    recipient_email = (email_override or getattr(user, "email", "") or "").strip()
    if recipient_email:
        try:
            send_mail(
                subject=subject,
                message=message,
                from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "noreply@library.local"),
                recipient_list=[recipient_email],
                fail_silently=True,
            )
        except Exception:
            logger.exception("Failed to send alert email to %s", recipient_email)

    recipient_phone = (phone_override or getattr(user, "phone", "") or "").strip()
    if recipient_phone:
        try:
            twilio_sid = getattr(settings, "TWILIO_ACCOUNT_SID", "")
            twilio_token = getattr(settings, "TWILIO_AUTH_TOKEN", "")
            twilio_from = getattr(settings, "TWILIO_PHONE_NUMBER", "")
            at_api_key = getattr(settings, "AT_API_KEY", "")
            if twilio_sid and twilio_token and twilio_from:
                from twilio.rest import Client as TwilioClient
                TwilioClient(twilio_sid, twilio_token).messages.create(
                    body=message,
                    from_=twilio_from,
                    to=recipient_phone,
                )
            elif at_api_key:
                import africastalking
                africastalking.initialize(
                    getattr(settings, "AT_USERNAME", "sandbox"),
                    at_api_key,
                )
                africastalking.SMS.send(message, [recipient_phone])
            else:
                logger.info("SMS alert queued (provider not configured) for %s: %s", recipient_phone, subject)
        except Exception:
            logger.exception("Failed to send SMS alert to %s", recipient_phone)


def dispatch_email_and_sms_alerts(alerts):
    """Send queued email/SMS alerts asynchronously outside the request cycle."""
    if not alerts:
        return

    def _run():
        for user, subject, message, email_override, phone_override in alerts:
            send_email_and_sms_alert(
                user,
                subject=subject,
                message=message,
                email_override=email_override,
                phone_override=phone_override,
            )

    if "test" in sys.argv:
        _run()
    else:
        threading.Thread(target=_run, daemon=True).start()


def _bulk_create_and_broadcast(notifications):
    """Bulk create Notification rows and broadcast them after commit."""
    if not notifications:
        return 0

    created = Notification.objects.bulk_create(notifications)
    # In SQLite/Postgres, bulk_create populates primary keys.
    # In MySQL, pk may be None, so we fall back to querying recent IDs if needed.
    created_ids = [item.pk for item in created if item.pk is not None]
    user_ids = list({item.user_id for item in notifications})

    def _emit():
        if len(created_ids) == len(notifications):
            items = list(Notification.objects.filter(pk__in=created_ids))
        else:
            items = list(
                Notification.objects.filter(user_id__in=user_ids)
                .order_by('-id')[: len(notifications)]
            )
        publish_notifications_created(items)

    transaction.on_commit(_emit)
    return len(created)


class NotificationService:

    @staticmethod
    def create_notification(
        user,
        type,
        title,
        message,
        data=None,
        link='',
        priority='medium',
    ):
        """Create a notification for a user."""
        payload = dict(data or {})
        if link and 'link' not in payload:
            payload['link'] = link

        return Notification.objects.create(
            user=user,
            type=type,
            title=title,
            message=message,
            link=link,
            priority=priority,
            data=payload,
        )

    @staticmethod
    def send_borrow_due_reminders():
        """Send email, SMS, and in-app reminders for books due in 1 day, due today, or due in 3 days."""
        from datetime import timedelta

        today = timezone.localdate()
        target_dates = [
            (today + timedelta(days=1), "1 day left", "Book Due Tomorrow"),
            (today, "due today", "Book Due Today"),
            (today + timedelta(days=3), "3 days left", "Book Due Soon"),
        ]

        notifications = []
        queued_alerts = []
        for target_date, label, title in target_dates:
            upcoming = BorrowRecord.objects.filter(
                due_date=target_date,
                status__in=[BorrowRecord.Status.ISSUED, BorrowRecord.Status.OVERDUE],
            ).select_related("user", "book")

            for borrow in upcoming:
                today_due_qs = Notification.objects.filter(
                    user=borrow.user,
                    type="borrow_due",
                    created_at__date=today,
                    data__borrow_id=borrow.id,
                ).order_by("-created_at")
                sent_today_count = today_due_qs.count()
                last_sent = today_due_qs.first()
                can_send_now = (
                    sent_today_count == 0
                    or (
                        sent_today_count == 1
                        and last_sent is not None
                        and (timezone.now() - last_sent.created_at) >= timedelta(hours=6)
                    )
                )
                if not can_send_now:
                    continue

                reminder_num = sent_today_count + 1
                message = (
                    f"Reminder ({label} · Alert {reminder_num}/2): Your borrowed book '{borrow.book.title}' "
                    f"is due on {borrow.due_date}. Please return it on time to avoid overdue fines."
                )
                queued_alerts.append((
                    borrow.user,
                    f"{title}: {borrow.book.title}",
                    message,
                    getattr(borrow, "borrower_email", ""),
                    getattr(borrow, "borrower_phone", ""),
                ))
                notifications.append(
                    Notification(
                        user=borrow.user,
                        type="borrow_due",
                        title=title,
                        message=message,
                        link=f"/borrowings?borrow_id={borrow.id}",
                        priority="high",
                        data={
                            "borrow_id": borrow.id,
                            "book_id": borrow.book.id,
                            "due_date": str(borrow.due_date),
                            "reminder_stage": label,
                            "i18n": {
                                "key": "borrow_due",
                                "params": {
                                    "title": borrow.book.title,
                                    "due_date": str(borrow.due_date),
                                },
                            },
                        },
                    )
                )

        if queued_alerts:
            if "test" in sys.argv:
                dispatch_email_and_sms_alerts(queued_alerts)
            else:
                transaction.on_commit(lambda: dispatch_email_and_sms_alerts(queued_alerts))

        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def send_overdue_alert():
        """Send alerts for overdue books."""
        overdue_borrowings = BorrowRecord.objects.filter(
            status='overdue'
        ).select_related('user', 'book')

        notifications = []
        for borrow in overdue_borrowings:
            days_overdue = (timezone.now().date() - borrow.due_date).days
            message = (
                f"Your borrowed book '{borrow.book.title}' "
                f"is {days_overdue} days overdue. Please return it immediately."
            )
            notifications.append(
                Notification(
                    user=borrow.user,
                    type='overdue',
                    title='Book Overdue',
                    message=message,
                    link=f'/borrowings?borrow_id={borrow.id}',
                    priority='urgent',
                    data={
                        'borrow_id': borrow.id,
                        'book_id': borrow.book.id,
                        'days_overdue': days_overdue,
                        'i18n': {
                            'key': 'overdue',
                            'params': {
                                'title': borrow.book.title,
                                'days': days_overdue,
                            },
                        },
                    },
                )
            )

        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def send_return_confirmation(user, book_title, borrow_id):
        """Send confirmation when a book is returned."""
        return NotificationService.create_notification(
            user=user,
            type='return_confirmation',
            title='Book Returned',
            message=f"You have successfully returned '{book_title}'.",
            link=f'/borrowings?borrow_id={borrow_id}',
            priority='medium',
            data={
                'borrow_id': borrow_id,
                'i18n': {
                    'key': 'return_confirmation',
                    'params': {'title': book_title},
                },
            },
        )

    @staticmethod
    def notify_librarians_book_event(book, event='added'):
        """Notify library staff when a book is added, updated, or deleted."""
        User = get_user_model()
        librarians = User.objects.filter(role__in=['librarian', 'admin'], is_active=True)
        book_title = getattr(book, 'title', 'Book')
        book_author = getattr(book, 'author', '')
        book_id = getattr(book, 'id', None)
        author_text = f" by {book_author}" if book_author else ""

        type_map = {
            'added': 'book_added',
            'updated': 'book_updated',
            'deleted': 'book_deleted',
        }
        notif_type = type_map.get(event, 'system')
        link = '/books/manage' if event == 'deleted' or not book_id else f'/books/{book_id}'

        notifications = [
            Notification(
                user=librarian,
                type=notif_type,
                title=f"Book {event.capitalize()}: {book_title}",
                message=f"'{book_title}'{author_text} was {event} in the library catalog.",
                link=link,
                priority='low' if event == 'updated' else 'medium',
                data={
                    'book_id': book_id,
                    'event': event,
                    'i18n': {
                        'key': f'book_{event}',
                        'params': {
                            'title': book_title,
                            'author': book_author,
                        },
                    },
                },
            )
            for librarian in librarians
        ]
        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def notify_members_book_available(book, event='available'):
        """Notify active students and academic staff when a book becomes available."""
        book_id = getattr(book, 'id', None)
        if not book_id or getattr(book, 'available_copies', 0) <= 0:
            return 0

        User = get_user_model()
        roles = ['student', 'academic_staff']
        if getattr(book, 'access_type', None) == 'public':
            roles.append('guest')

        recipients = User.objects.filter(role__in=roles, is_active=True)
        book_title = getattr(book, 'title', 'Book')
        book_author = getattr(book, 'author', '')
        author_text = f" by {book_author}" if book_author else ""
        i18n_key = 'book_newly_added_available' if event == 'added' else 'book_now_available'

        notifications = [
            Notification(
                user=recipient,
                type='book_available',
                title=f"Book Available: {book_title}",
                message=f"'{book_title}'{author_text} is now available in the library.",
                link=f'/books/{book_id}',
                priority='medium',
                data={
                    'book_id': book_id,
                    'event': event,
                    'i18n': {
                        'key': i18n_key,
                        'params': {
                            'title': book_title,
                            'author': book_author,
                        },
                    },
                },
            )
            for recipient in recipients
        ]
        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def notify_librarians_borrow_event(record, event='requested'):
        """Notify active librarians when a borrower requests a borrow or return."""
        User = get_user_model()
        librarians = User.objects.filter(role='librarian', is_active=True)
        book_title = getattr(getattr(record, 'book', None), 'title', 'Book')
        username = getattr(getattr(record, 'user', None), 'username', 'Member')
        is_return = event == 'return_requested'

        title = 'New Return Request' if is_return else 'New Borrowing Request'
        message = (
            f"{username} requested to return '{book_title}'."
            if is_return
            else f"{username} requested to borrow '{book_title}'."
        )
        i18n_key = 'librarian_return_requested' if is_return else 'librarian_borrow_requested'

        notifications = [
            Notification(
                user=librarian,
                type='borrow_activity',
                title=title,
                message=message,
                link=f'/librarian/dashboard?borrow_id={record.id}',
                priority='high',
                data={
                    'borrow_id': record.id,
                    'book_id': record.book_id,
                    'username': username,
                    'audience': 'librarian',
                    'event': event,
                    'i18n': {
                        'key': i18n_key,
                        'params': {
                            'username': username,
                            'title': book_title,
                        },
                    },
                },
            )
            for librarian in librarians
        ]
        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def notify_roles(
        roles,
        type,
        title,
        message,
        data=None,
        link='',
        priority='medium',
        exclude_user_ids=None,
    ):
        """Notify all active users matching the given role(s)."""
        User = get_user_model()
        recipients = User.objects.filter(role__in=list(roles), is_active=True)
        if exclude_user_ids:
            recipients = recipients.exclude(id__in=list(exclude_user_ids))

        payload = dict(data or {})
        if link and 'link' not in payload:
            payload['link'] = link

        notifications = [
            Notification(
                user=recipient,
                type=type,
                title=title,
                message=message,
                link=link,
                priority=priority,
                data=payload,
            )
            for recipient in recipients
        ]
        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def notify_user_fine_payment_successful(payment):
        """Notify the user when their fine payment is verified."""
        fine = payment.fine
        return NotificationService.create_notification(
            user=payment.user,
            type='fine_payment_successful',
            title='Fine Payment Confirmed',
            message=(
                f"Your payment of ETB {payment.amount} for Fine #{fine.pk} "
                f"(Ref: {payment.tx_ref}) was verified."
            ),
            link=f'/fines?tab=payments&fine_id={fine.pk}',
            priority='medium',
            data={
                'fine_id': fine.pk,
                'payment_id': payment.pk,
                'tx_ref': payment.tx_ref,
                'amount': str(payment.amount),
                'i18n': {
                    'key': 'fine_payment_confirmed',
                    'params': {
                        'amount': str(payment.amount),
                        'fine_id': fine.pk,
                        'tx_ref': payment.tx_ref,
                    },
                },
            },
        )

    @staticmethod
    def notify_librarians_fine_payment_received(payment):
        """Notify active librarians when a fine payment is received."""
        fine = payment.fine
        return NotificationService.notify_roles(
            roles=['librarian', 'admin'],
            type='fine_payment_received',
            title='Fine Payment Received',
            message=(
                f"{payment.user.username} paid ETB {payment.amount} "
                f"for Fine #{fine.pk} (Ref: {payment.tx_ref})."
            ),
            link=f'/fines?tab=payments&fine_id={fine.pk}',
            priority='high',
            data={
                'fine_id': fine.pk,
                'payment_id': payment.pk,
                'user_id': str(payment.user_id),
                'tx_ref': payment.tx_ref,
                'amount': str(payment.amount),
                'i18n': {
                    'key': 'fine_payment_received',
                    'params': {
                        'username': payment.user.username,
                        'amount': str(payment.amount),
                        'fine_id': fine.pk,
                        'tx_ref': payment.tx_ref,
                    },
                },
            },
        )

    @staticmethod
    def notify_digital_officers_resource_event(resource, event='added'):
        """Notify digital officers and librarians about digital resource changes."""
        title_text = getattr(resource, 'title', 'Digital Resource')
        resource_id = getattr(resource, 'id', None)
        type_map = {
            'added': 'digital_resource_added',
            'updated': 'digital_resource_updated',
            'deleted': 'digital_resource_deleted',
            'status': 'digital_resource_status',
        }
        notif_type = type_map.get(event, 'system')
        link = (
            '/digital-officer/dashboard'
            if event == 'deleted' or not resource_id
            else f'/digital-officer/dashboard?resource_id={resource_id}'
        )
        return NotificationService.notify_roles(
            roles=['digital_officer', 'librarian', 'admin'],
            type=notif_type,
            title=f"Digital Resource {str(event).capitalize()}: {title_text}",
            message=f"Digital resource '{title_text}' was {event}.",
            link=link,
            priority='low' if event == 'updated' else 'medium',
            data={
                'resource_id': resource_id,
                'event': event,
                'target': 'digital_officer',
                'i18n': {
                    'key': f'digital_resource_{event}',
                    'params': {
                        'title': title_text,
                        'status': getattr(resource, 'quality_status', ''),
                    },
                },
            },
        )

    @staticmethod
    def notify_members_digital_resource_available(resource):
        """Notify eligible users when a digital resource becomes verified & accessible."""
        resource_id = getattr(resource, 'id', None)
        if not resource_id or getattr(resource, 'quality_status', '') != 'verified':
            return 0

        access_level = getattr(resource, 'access_level', 'public')
        if access_level == 'restricted':
            return 0
        elif access_level == 'staff':
            roles = ['academic_staff']
        elif access_level == 'students':
            roles = ['student', 'academic_staff']
        elif access_level == 'registered':
            roles = ['student', 'academic_staff', 'guest']
        else:
            roles = ['student', 'academic_staff', 'guest']

        User = get_user_model()
        recipients = User.objects.filter(role__in=roles, is_active=True)
        title_text = getattr(resource, 'title', 'Digital Resource')

        notifications = [
            Notification(
                user=recipient,
                type='new_resource',
                title=f"New Digital Resource: {title_text}",
                message=f"Digital resource '{title_text}' is now available to access.",
                link=f'/digital?resource_id={resource_id}',
                priority='medium',
                data={
                    'resource_id': resource_id,
                    'i18n': {
                        'key': 'new_digital_resource',
                        'params': {'title': title_text},
                    },
                },
            )
            for recipient in recipients
        ]
        return _bulk_create_and_broadcast(notifications)

    @staticmethod
    def notify_admins_new_registration(user):
        """Notify admins and librarians when a new user registers."""
        return NotificationService.notify_roles(
            roles=['admin', 'librarian'],
            type='new_registration',
            title='New User Registration',
            message=f"New {user.role} registration: {user.username} ({user.email}).",
            link=f'/users?user_id={user.pk}',
            priority='medium',
            data={
                'user_id': str(user.pk),
                'role': user.role,
                'username': user.username,
                'kind': 'new_registration',
                'i18n': {
                    'key': 'new_registration',
                    'params': {
                        'role': user.role,
                        'username': user.username,
                        'email': user.email,
                    },
                },
            },
        )
