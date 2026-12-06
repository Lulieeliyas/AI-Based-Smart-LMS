from django.conf import settings
from django.db import models


class Notification(models.Model):
    NOTIFICATION_TYPES = (
        ('borrow_due', 'Borrow Due Reminder'),
        ('overdue', 'Overdue Alert'),
        ('return_confirmation', 'Return Confirmation'),
        ('new_resource', 'New Resource Available'),
        ('system', 'System Notification'),

        ('new_registration', 'New User Registration'),
        ('book_added', 'New Book Added'),
        ('book_updated', 'Book Updated'),
        ('book_deleted', 'Book Deleted'),
        ('book_available', 'Book Available'),
        ('borrow_activity', 'Borrowing Activity'),

        ('fine_update', 'Fine Update'),
        ('fine_issued', 'Fine Issued'),
        ('fine_waived', 'Fine Waived'),
        ('fine_payment_successful', 'Fine Payment Successful'),
        ('fine_payment_received', 'Fine Payment Received'),
        ('payment_confirmation', 'Payment Confirmation'),
        ('payment_received', 'Payment Received'),
        ('fine_extension_request', 'Fine Extension Request'),
        ('fine_extension_update', 'Fine Extension Update'),
        ('damage_report', 'Damage Report'),

        ('digital_resource_added', 'Digital Resource Added'),
        ('digital_resource_updated', 'Digital Resource Updated'),
        ('digital_resource_deleted', 'Digital Resource Deleted'),
        ('digital_resource_status', 'Digital Resource Status Changed'),
    )

    PRIORITY_CHOICES = (
        ('low', 'Low'),
        ('medium', 'Medium'),
        ('high', 'High'),
        ('urgent', 'Urgent'),
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='notifications',
    )
    type = models.CharField(max_length=50, choices=NOTIFICATION_TYPES)
    title = models.CharField(max_length=200)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    link = models.CharField(max_length=500, blank=True, default='')
    priority = models.CharField(
        max_length=20,
        choices=PRIORITY_CHOICES,
        default='medium',
    )
    data = models.JSONField(default=dict, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(
                fields=['user', 'is_read', '-created_at'],
                name='notif_user_read_idx',
            ),
            models.Index(
                fields=['user', '-created_at'],
                name='notif_user_created_idx',
            ),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.title}"

    def resolve_link(self):
        """Return an internal frontend route for this notification."""
        if self.link and isinstance(self.link, str) and self.link.startswith('/'):
            return self.link

        payload = self.data if isinstance(self.data, dict) else {}
        explicit = payload.get('link') or payload.get('url')
        if explicit and isinstance(explicit, str) and explicit.startswith('/'):
            return explicit

        notif_type = (self.type or '').strip()
        kind = payload.get('kind', '')

        if notif_type == 'book_deleted' or payload.get('event') == 'deleted' and payload.get('book_id'):
            return '/books/manage'

        if notif_type == 'digital_resource_deleted' or (payload.get('event') == 'deleted' and payload.get('resource_id')):
            return '/digital-officer/dashboard'

        if kind in ('report_submission', 'report_reviewed', 'report_forwarded', 'report_received') or payload.get('submission_id'):
            submission_id = payload.get('submission_id')
            return f'/reports?submission_id={submission_id}' if submission_id else '/reports'

        if notif_type == 'new_registration' or kind == 'new_registration' or (payload.get('user_id') and payload.get('role') and not payload.get('fine_id')):
            user_id = payload.get('user_id')
            return f'/users?user_id={user_id}' if user_id else '/users'

        if notif_type in ('damage_report',):
            report_id = payload.get('report_id')
            return f'/fines?tab=reports&report_id={report_id}' if report_id else '/fines?tab=reports'

        if notif_type in ('fine_extension_request', 'fine_extension_update'):
            params = ['tab=extensions']
            if payload.get('fine_id'):
                params.append(f"fine_id={payload['fine_id']}")
            if payload.get('extension_request_id'):
                params.append(f"extension_id={payload['extension_request_id']}")
            return f"/fines?{'&'.join(params)}"

        if notif_type in ('fine_payment_successful', 'fine_payment_received', 'payment_confirmation', 'payment_received'):
            fine_id = payload.get('fine_id')
            return f'/fines?tab=payments&fine_id={fine_id}' if fine_id else '/fines?tab=payments'

        if notif_type in ('fine_update', 'fine_issued', 'fine_waived') or payload.get('fine_id'):
            fine_id = payload.get('fine_id')
            if fine_id:
                return f'/fines?fine_id={fine_id}'
            if payload.get('report_id'):
                return f"/fines?tab=reports&report_id={payload['report_id']}"
            return '/fines'

        if notif_type in ('digital_resource_added', 'digital_resource_updated', 'digital_resource_status') or payload.get('resource_id'):
            resource_id = payload.get('resource_id')
            if payload.get('target') == 'digital_officer':
                return f'/digital-officer/dashboard?resource_id={resource_id}' if resource_id else '/digital-officer/dashboard'
            return f'/digital?resource_id={resource_id}' if resource_id else '/digital'

        if notif_type in ('borrow_due', 'overdue', 'return_confirmation', 'borrow_activity') or payload.get('borrow_id'):
            borrow_id = payload.get('borrow_id')
            if payload.get('audience') == 'librarian' or payload.get('target') == 'librarian_dashboard':
                return f'/librarian/dashboard?borrow_id={borrow_id}' if borrow_id else '/librarian/dashboard'
            return f'/borrowings?borrow_id={borrow_id}' if borrow_id else '/borrowings'

        if payload.get('section_id'):
            return f"/books?section={payload['section_id']}"

        if payload.get('shelf_id'):
            return f"/books?shelf={payload['shelf_id']}"

        if payload.get('book_id'):
            return f"/books/{payload['book_id']}"

        if notif_type in ('book_added', 'book_updated', 'book_available', 'new_resource'):
            return '/books'

        return '/notifications'

    def resolve_priority(self):
        """Return effective priority level for display."""
        payload = self.data if isinstance(self.data, dict) else {}
        explicit = payload.get('priority')
        if explicit in ('low', 'medium', 'high', 'urgent'):
            return explicit

        if self.priority and self.priority != 'medium':
            return self.priority

        urgent_types = {'overdue', 'damage_report'}
        high_types = {
            'borrow_due',
            'fine_update',
            'fine_issued',
            'fine_extension_request',
            'fine_payment_received',
            'payment_received',
        }
        low_types = {'book_updated', 'digital_resource_updated'}

        if self.type in urgent_types:
            return 'urgent'
        if self.type in high_types:
            return 'high'
        if self.type in low_types:
            return 'low'
        return self.priority or 'medium'

    def resolve_category(self):
        """Return logical UI filter category for this notification."""
        payload = self.data if isinstance(self.data, dict) else {}
        notif_type = (self.type or '').strip()
        kind = payload.get('kind', '')

        if kind in ('report_submission', 'report_reviewed', 'report_forwarded', 'report_received') or payload.get('submission_id'):
            return 'reports'
        if notif_type == 'new_registration' or kind == 'new_registration':
            return 'users'
        if notif_type in ('book_added', 'book_updated', 'book_deleted', 'book_available') or (notif_type == 'new_resource' and payload.get('book_id')):
            return 'books'
        if notif_type in ('digital_resource_added', 'digital_resource_updated', 'digital_resource_deleted', 'digital_resource_status') or (notif_type == 'new_resource' and payload.get('resource_id')):
            return 'digital'
        if notif_type in ('borrow_due', 'overdue', 'return_confirmation', 'borrow_activity') or payload.get('borrow_id'):
            return 'borrowing'
        if notif_type in (
            'fine_update', 'fine_issued', 'fine_waived',
            'fine_payment_successful', 'fine_payment_received',
            'payment_confirmation', 'payment_received',
            'fine_extension_request', 'fine_extension_update',
            'damage_report',
        ) or payload.get('fine_id') or payload.get('report_id'):
            return 'fines'
        if payload.get('book_id'):
            return 'books'
        if payload.get('resource_id'):
            return 'digital'
        return 'system'
