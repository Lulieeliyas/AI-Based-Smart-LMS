from django.db import models
from django.conf import settings


class LibrarySection(models.Model):
    name = models.CharField(
        max_length=100, unique=True,
        help_text="e.g., Section A – Programming, Section B – Computer Science"
    )
    code = models.CharField(
        max_length=30, blank=True,
        help_text="Optional section code, e.g., Section A, Section B"
    )
    description = models.TextField(blank=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class LibraryShelf(models.Model):
    section = models.ForeignKey(
        LibrarySection, on_delete=models.CASCADE, related_name='shelves'
    )
    shelf_number = models.CharField(max_length=20, help_text="e.g., Shelf 1, A3")
    label = models.CharField(
        max_length=100, blank=True,
        help_text="e.g., Programming Books, Database Management"
    )

    class Meta:
        unique_together = ('section', 'shelf_number')
        ordering = ['section__name', 'shelf_number']

    def __str__(self):
        label_part = f" ({self.label})" if self.label else ""
        return f"{self.section.name} - {self.shelf_number}{label_part}"


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    shelf = models.ForeignKey(
        LibraryShelf, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='categories',
        help_text="Designated shelf where books in this category are organized"
    )

    class Meta:
        verbose_name_plural = "Categories"
        ordering = ['name']

    def __str__(self):
        return self.name


class Book(models.Model):
    class AccessType(models.TextChoices):
        PUBLIC = "public", "Public Access — Open Access (Read Only)"
        PRIVATE = "private", "Private Access — Registered Users Only"

    title = models.CharField(max_length=255)
    author = models.CharField(max_length=255)
    isbn = models.CharField(max_length=20, unique=True, blank=True, null=True)
    category = models.ForeignKey(
        Category, on_delete=models.SET_NULL, null=True, related_name="books"
    )
    description = models.TextField(blank=True)
    cover = models.ImageField(upload_to="book_covers/", blank=True, null=True)
    pdf_file = models.FileField(upload_to="books/pdfs/", blank=True, null=True)
    watermarked_pdf = models.FileField(
        upload_to="books/watermarked/", blank=True, null=True,
        help_text="Auto-generated PDF with MAU seal watermark on every page"
    )
    is_watermarked = models.BooleanField(default=False)
    watermarked_at = models.DateTimeField(blank=True, null=True)
    pdf_page_count = models.PositiveIntegerField(default=0)
    pdf_sha256 = models.CharField(max_length=64, blank=True)
    allow_download = models.BooleanField(
        default=True,
        help_text="Allow users to download the digital PDF copy"
    )
    sample_text = models.TextField(blank=True)
    publisher = models.CharField(max_length=255, blank=True)
    published_year = models.PositiveIntegerField(blank=True, null=True)
    total_copies = models.PositiveIntegerField(default=1)
    available_copies = models.PositiveIntegerField(default=1)
    access_type = models.CharField(
        max_length=20,
        choices=AccessType.choices,
        default=AccessType.PUBLIC,
    )
    shelf = models.ForeignKey(
        LibraryShelf, on_delete=models.SET_NULL,
        null=True, blank=True, related_name='books'
    )
    location = models.CharField(max_length=100, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["title"]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        # Auto-assign shelf from category if shelf is not explicitly set
        if not self.shelf and self.category and getattr(self.category, 'shelf_id', None):
            self.shelf = self.category.shelf

        if self._state.adding and self.available_copies == 1 and self.total_copies != 1:
            self.available_copies = self.total_copies
        super().save(*args, **kwargs)

    @property
    def is_available(self):
        return self.available_copies > 0

    @property
    def is_public(self):
        return self.access_type == self.AccessType.PUBLIC

    @property
    def is_private(self):
        return self.access_type == self.AccessType.PRIVATE


class Rating(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="ratings"
    )
    book = models.ForeignKey(
        Book, on_delete=models.CASCADE, related_name="ratings"
    )
    score = models.PositiveSmallIntegerField()
    review = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "book")

    def __str__(self):
        return f"{self.user} -> {self.book} ({self.score})"


class UniversitySeal(models.Model):
    """Official university seal/emblem used for PDF watermarking and the online reader."""
    name = models.CharField(max_length=150, default="Mekdela Amba University")
    short_label = models.CharField(max_length=32, default="MAU")
    image = models.ImageField(upload_to="seals/")
    is_active = models.BooleanField(default=True, db_index=True)
    notes = models.CharField(max_length=255, blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="uploaded_seals",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        status = "Active" if self.is_active else "Archived"
        return f"{self.name} ({self.short_label}) [{status}]"
