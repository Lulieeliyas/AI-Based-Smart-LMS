from django.conf import settings
from django.db import models

from apps.books.models import Book
from apps.digital_resources.models import DigitalResource


class UserBookInteraction(models.Model):
    INTERACTION_TYPES = (
        ("view", "View"),
        ("borrow", "Borrow"),
        ("reserve", "Reserve"),
        ("favorite", "Favorite"),
        ("rate", "Rate"),
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="book_interactions",
    )

    book = models.ForeignKey(
        Book,
        on_delete=models.CASCADE,
        related_name="user_interactions",
    )

    interaction_type = models.CharField(
        max_length=20,
        choices=INTERACTION_TYPES,
    )

    rating = models.IntegerField(
        null=True,
        blank=True,
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return (
            f"{self.user.username} - "
            f"{self.book.title} - "
            f"{self.interaction_type}"
        )


class UserDigitalInteraction(models.Model):
    INTERACTION_TYPES = (
        ("view", "View / Watch / Listen"),
        ("favorite", "Favorite / Like"),
        ("share", "Share"),
        ("download", "Download"),
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="digital_interactions",
    )
    resource = models.ForeignKey(
        DigitalResource,
        on_delete=models.CASCADE,
        related_name="user_interactions",
    )
    interaction_type = models.CharField(
        max_length=20,
        choices=INTERACTION_TYPES,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "interaction_type"]),
            models.Index(fields=["resource", "interaction_type"]),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.resource.title} - {self.interaction_type}"
