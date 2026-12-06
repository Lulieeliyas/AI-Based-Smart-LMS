from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import Notification
from .realtime import publish_notification_created


@receiver(post_save, sender=Notification)
def broadcast_created_notification(sender, instance, created, **kwargs):
    """Deliver newly created notifications to active SSE streams once committed."""
    if not created:
        return

    notification_id = instance.pk

    def _emit():
        try:
            fresh = Notification.objects.get(pk=notification_id)
        except Notification.DoesNotExist:
            return
        publish_notification_created(fresh)

    transaction.on_commit(_emit)
