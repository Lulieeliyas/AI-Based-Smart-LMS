from .models import Notification
from apps.borrowing.models import BorrowRecord
from django.utils import timezone


class NotificationService:

    @staticmethod
    def create_notification(user, type, title, message, data=None):
        """Create a notification for a user."""
        return Notification.objects.create(
            user=user,
            type=type,
            title=title,
            message=message,
            data=data or {}
        )

    @staticmethod
    def send_borrow_due_reminders():
        """Send reminders for books due soon (3 days)."""
        from datetime import date, timedelta

        due_date = date.today() + timedelta(days=3)
        upcoming_due_borrowings = BorrowRecord.objects.filter(
            due_date=due_date,
            status='borrowed'
        ).select_related('user', 'book')

        notifications_created = 0
        for borrow in upcoming_due_borrowings:
            message = (
                f"Your borrowed book '{borrow.book.title}' "
                f"is due on {borrow.due_date}. Please return it on time."
            )
            NotificationService.create_notification(
                user=borrow.user,
                type='borrow_due',
                title='Book Due Soon',
                message=message,
                data={'borrow_id': borrow.id, 'book_id': borrow.book.id}
            )
            notifications_created += 1

        return notifications_created

    @staticmethod
    def send_overdue_alert():
        """Send alerts for overdue books."""
        overdue_borrowings = BorrowRecord.objects.filter(
            status='overdue'
        ).select_related('user', 'book')

        notifications_created = 0
        for borrow in overdue_borrowings:
            days_overdue = (timezone.now().date() - borrow.due_date).days
            message = (
                f"Your borrowed book '{borrow.book.title}' "
                f"is {days_overdue} days overdue. Please return it immediately."
            )
            NotificationService.create_notification(
                user=borrow.user,
                type='overdue',
                title='Book Overdue',
                message=message,
                data={
                    'borrow_id': borrow.id,
                    'book_id': borrow.book.id,
                    'days_overdue': days_overdue}
            )
            notifications_created += 1

        return notifications_created

    @staticmethod
    def send_return_confirmation(user, book_title, borrow_id):
        """Send confirmation when a book is returned."""
        return NotificationService.create_notification(
            user=user,
            type='return_confirmation',
            title='Book Returned',
            message=f"You have successfully returned '{book_title}'.",
            data={'borrow_id': borrow_id}
        )

    @staticmethod
    def notify_librarians_book_event(book, event='added'):
        """Notify library staff when a book is added, updated, or deleted."""
        from django.contrib.auth import get_user_model
        User = get_user_model()
        librarians = User.objects.filter(role__in=['librarian', 'admin'])
        book_title = getattr(book, 'title', 'Book')
        book_author = getattr(book, 'author', '')
        author_text = f" by {book_author}" if book_author else ""
        notifications = []
        for librarian in librarians:
            notifications.append(
                Notification(
                    user=librarian,
                    type='system',
                    title=f"Book {event.capitalize()}: {book_title}",
                    message=f"'{book_title}'{author_text} was {event} in the library catalog.",
                    data={'book_id': getattr(book, 'id', None), 'event': event}
                )
            )
        if notifications:
            Notification.objects.bulk_create(notifications)
        return len(notifications)

    @staticmethod
    def notify_roles(roles, type, title, message, data=None):
        """Notify all active users matching the given role(s)."""
        from django.contrib.auth import get_user_model
        User = get_user_model()
        recipients = User.objects.filter(role__in=list(roles), is_active=True)
        notifications = [
            Notification(
                user=recipient,
                type=type,
                title=title,
                message=message,
                data=data or {},
            )
            for recipient in recipients
        ]
        if notifications:
            Notification.objects.bulk_create(notifications)
        return len(notifications)

    @staticmethod
    def notify_user_fine_payment_successful(payment):
        """Notify the user when their fine payment is verified."""
        fine = payment.fine
        return NotificationService.create_notification(
            user=payment.user,
            type="payment_confirmation",
            title="Fine Payment Confirmed",
            message=(
                f"Your payment of ETB {payment.amount} for Fine #{fine.pk} "
                f"(Ref: {payment.tx_ref}) was verified."
            ),
            data={
                "fine_id": fine.pk,
                "payment_id": payment.pk,
                "tx_ref": payment.tx_ref,
                "amount": str(payment.amount),
            },
        )

    @staticmethod
    def notify_librarians_fine_payment_received(payment):
        """Notify active librarians when a fine payment is received."""
        fine = payment.fine
        return NotificationService.notify_roles(
            roles=["librarian", "admin"],
            type="payment_received",
            title="Fine Payment Received",
            message=(
                f"{payment.user.username} paid ETB {payment.amount} "
                f"for Fine #{fine.pk} (Ref: {payment.tx_ref})."
            ),
            data={
                "fine_id": fine.pk,
                "payment_id": payment.pk,
                "user_id": str(payment.user_id),
                "tx_ref": payment.tx_ref,
                "amount": str(payment.amount),
            },
        )

    @staticmethod
    def notify_digital_officers_resource_event(resource, event="added"):
        """Notify digital officers and librarians about digital resource changes."""
        title_text = getattr(resource, "title", "Digital Resource")
        return NotificationService.notify_roles(
            roles=["digital_officer", "librarian", "admin"],
            type="system",
            title=f"Digital Resource {str(event).capitalize()}: {title_text}",
            message=f"Digital resource '{title_text}' was {event}.",
            data={"resource_id": getattr(resource, "id", None), "event": event},
        )

    @staticmethod
    def notify_admins_new_registration(user):
        """Notify admins and librarians when a new user registers."""
        return NotificationService.notify_roles(
            roles=["admin", "librarian"],
            type="system",
            title="New User Registration",
            message=f"New {user.role} registration: {user.username} ({user.email}).",
            data={"user_id": str(user.pk), "role": user.role},
        )