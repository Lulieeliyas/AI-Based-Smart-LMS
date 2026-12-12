from django.db import models
from django.conf import settings
from apps.books.models import Book


class BorrowRecord(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending approval"
        ISSUED = "issued", "Issued"
        OVERDUE = "overdue", "Overdue"
        RETURN_REQUESTED = "return_requested", "Return requested"
        AWAITING_PAYMENT = "awaiting_payment", "Awaiting fine payment"
        READY_TO_RETURN = "ready_to_return", "Ready to finalize return"
        RETURNED = "returned", "Returned"
        REJECTED = "rejected", "Rejected"

    class DamageStatus(models.TextChoices):
        NONE = "none", "No damage"
        MINOR = "minor", "Minor"
        MODERATE = "moderate", "Moderate"
        SEVERE = "severe", "Severe"
        LOST = "lost", "Lost"

    class BorrowMode(models.TextChoices):
        ONLINE = "online", "Online Borrow"
        PHYSICAL = "physical", "Physical Borrow"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="borrows")
    book = models.ForeignKey(Book, on_delete=models.CASCADE, related_name="borrows")
    issue_date = models.DateField(auto_now_add=True)
    due_date = models.DateField()
    return_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.ISSUED)
    fine = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    return_requested_at = models.DateTimeField(null=True, blank=True)
    inspected_at = models.DateTimeField(null=True, blank=True)
    damage_status = models.CharField(
        max_length=16,
        choices=DamageStatus.choices,
        default=DamageStatus.NONE)
    damage_notes = models.TextField(blank=True)
    damage_fine = models.DecimalField(max_digits=8, decimal_places=2, default=0)
    return_confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="confirmed_book_returns",
    )
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="issued_book_borrows",
    )
    borrow_mode = models.CharField(
        max_length=16,
        choices=BorrowMode.choices,
        default=BorrowMode.ONLINE,
    )
    borrower_full_name = models.CharField(max_length=255, blank=True)
    borrower_id_number = models.CharField(max_length=100, blank=True)
    borrower_email = models.EmailField(blank=True)
    borrower_phone = models.CharField(max_length=32, blank=True)
    book_code = models.CharField(max_length=100, blank=True)
    selfie_photo = models.ImageField(
        upload_to="borrowings/selfies/",
        null=True,
        blank=True,
    )
    id_photo = models.ImageField(
        upload_to="borrowings/id_photos/",
        null=True,
        blank=True,
    )

    class Meta:
        ordering = ["-issue_date"]

    def __str__(self):
        return f"{self.user} -> {self.book} ({self.status})"


class BookWaitlist(models.Model):
    class Status(models.TextChoices):
        WAITING = "waiting", "Waiting"
        FULFILLED = "fulfilled", "Fulfilled"
        CANCELLED = "cancelled", "Cancelled"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="book_waitlists",
    )
    book = models.ForeignKey(
        Book,
        on_delete=models.CASCADE,
        related_name="waitlist_entries",
    )
    borrower_full_name = models.CharField(max_length=255, blank=True)
    borrower_id_number = models.CharField(max_length=100, blank=True)
    borrower_email = models.EmailField(blank=True)
    borrower_phone = models.CharField(max_length=32, blank=True)
    selfie_photo = models.ImageField(
        upload_to="waitlist/selfies/",
        null=True,
        blank=True,
    )
    id_photo = models.ImageField(
        upload_to="waitlist/id_photos/",
        null=True,
        blank=True,
    )
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.WAITING,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    fulfilled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at"]

    def __str__(self):
        return f"Waitlist: {self.user} -> {self.book} ({self.status})"
