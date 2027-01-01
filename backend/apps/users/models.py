
from django.utils.text import slugify
from django.db import models
from django.contrib.auth.models import AbstractUser
from django.utils import timezone
import uuid
from django.conf import settings


class User(AbstractUser):
    ROLE_CHOICES = (
        ("student", "Student"),
        ("academic_staff", "Academic Staff"),
        ("librarian", "Librarian"),
        ("admin", "System Administrator"),
        ("digital_officer", "Digital Library Officer"),
        ("guest", "Guest"),
    )

    LANGUAGE_CHOICES = (
        ("en", "English"),
        ("am", "Amharic"),
        ("om", "Afaan Oromoo"),
    )

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False,
    )

    email = models.EmailField(
        unique=True,
        error_messages={
            "unique": "A user with this email already exists."
        },
    )

    role = models.CharField(
        max_length=120,
        default="student",
    )

    phone = models.CharField(
        max_length=15,
        blank=True,
        null=True,
    )

    profile_picture = models.ImageField(
        upload_to="profiles/",
        null=True,
        blank=True,
    )

    department = models.CharField(
        max_length=100,
        blank=True,
        null=True,
    )

    student_id = models.CharField(
        max_length=20,
        blank=True,
        null=True,
    )

    max_books_allowed = models.IntegerField(default=5)
    is_email_verified = models.BooleanField(default=False)
    preferred_language = models.CharField(
        max_length=10,
        choices=LANGUAGE_CHOICES,
        default="en",
    )

    last_login_ip = models.GenericIPAddressField(
        null=True,
        blank=True,
    )

    active_session_id = models.UUIDField(
        null=True,
        blank=True,
        help_text="Tracks the current active login session so signing in elsewhere logs out older sessions.",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "users"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["role"]),
            models.Index(fields=["email"]),
            models.Index(fields=["department"]),
        ]

    def get_role_display(self):
        role_map = dict(self.ROLE_CHOICES)
        if self.role in role_map:
            return role_map[self.role]
        if self.role:
            try:
                from apps.rbac.models import Role as RbacRole

                rbac_name = (
                    RbacRole.objects.filter(slug=self.role)
                    .values_list("name", flat=True)
                    .first()
                )
                if rbac_name:
                    return rbac_name
            except Exception:
                pass
        return (self.role or "").replace("_", " ").replace("-", " ").title()

    def __str__(self):
        return f"{self.username} - {self.get_role_display()}"

    def get_full_name(self):
        full_name = f"{self.first_name} {self.last_name}".strip()
        return full_name or self.username

    def get_active_borrowings_count(self):
        """Count books currently issued or still being returned."""
        from apps.borrowing.models import BorrowRecord

        return BorrowRecord.objects.filter(
            user=self,
            status__in=[
                BorrowRecord.Status.ISSUED,
                BorrowRecord.Status.OVERDUE,
                BorrowRecord.Status.RETURN_REQUESTED,
                BorrowRecord.Status.AWAITING_PAYMENT,
                BorrowRecord.Status.READY_TO_RETURN,
            ],
        ).count()

    def get_borrowing_limit_count(self):
        """Count active books plus pending requests."""
        from apps.borrowing.models import BorrowRecord

        return BorrowRecord.objects.filter(
            user=self,
            status__in=[
                BorrowRecord.Status.PENDING,
                BorrowRecord.Status.ISSUED,
                BorrowRecord.Status.OVERDUE,
                BorrowRecord.Status.RETURN_REQUESTED,
                BorrowRecord.Status.AWAITING_PAYMENT,
                BorrowRecord.Status.READY_TO_RETURN,
            ],
        ).count()

    def can_borrow(self):
        return (
            self.get_borrowing_limit_count()
            < self.max_books_allowed
        )

    def is_approved_member(self):
        return (
            self.is_active
            and self.is_email_verified
            and self.role in {
                "student",
                "academic_staff",
                "librarian",
                "digital_officer",
                "admin",
            }
        )

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = 'admin'
            self.is_email_verified = True
            self.is_active = True
        super().save(*args, **kwargs)


class EmailVerification(models.Model):
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="email_verification",
    )

    token = models.UUIDField(
        default=uuid.uuid4,
        editable=False,
        unique=True,
    )

    otp = models.CharField(
        max_length=6,
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()

    def save(self, *args, **kwargs):
        if not self.expires_at:

            self.expires_at = (
                timezone.now()
                + timezone.timedelta(
                    minutes=settings.OTP_EXPIRY_MINUTES
                )
            )

        super().save(*args, **kwargs)

    def is_valid(self):
        return self.expires_at >= timezone.now()

    def verify_otp(self, otp):
        return self.otp == otp and self.is_valid()

    def __str__(self):
        return f"Email verification for {self.user.username}"


class PasswordResetToken(models.Model):
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="password_resets",
    )

    token = models.UUIDField(
        default=uuid.uuid4,
        editable=False,
        unique=True,
    )

    otp = models.CharField(
        max_length=6,
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used = models.BooleanField(default=False)

    def save(self, *args, **kwargs):
        if not self.expires_at:
            self.expires_at = (
                timezone.now() + timezone.timedelta(hours=24)
            )
        super().save(*args, **kwargs)

    def is_valid(self):
        return self.expires_at >= timezone.now() and not self.used

    def __str__(self):
        return f"Password reset for {self.user.username}"


class UserActivityLog(models.Model):
    ACTION_CHOICES = (
        ("login", "Login"),
        ("logout", "Logout"),
        ("borrow", "Borrow Book"),
        ("return", "Return Book"),
        ("search", "Search"),
        ("view", "View"),
        ("update", "Update"),
        ("delete", "Delete"),
        ("create", "Create"),
        ("export", "Export"),
    )

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name="user_activities",
    )

    action = models.CharField(
        max_length=50,
        choices=ACTION_CHOICES,
    )

    description = models.TextField(
        blank=True,
        null=True,
    )

    ip_address = models.GenericIPAddressField(
        null=True,
        blank=True,
    )

    user_agent = models.TextField(
        blank=True,
        null=True,
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "user_activity_logs"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["user", "action"]),
            models.Index(fields=["created_at"]),
        ]

    def __str__(self):
        return (
            f"{self.user.username} - {self.action} "
            f"at {self.created_at}"
        )


class AuthorizedUser(models.Model):
    """
    People approved by an administrator to register for the library.
    Their trusted details are imported from an administrator's CSV file.
    """

    ALLOWED_ROLES = (
        ("student", "Student"),
        ("academic_staff", "Academic Staff"),
        ("digital_officer", "Digital Library Officer"),
        ("librarian", "Librarian"),
    )

    student_id = models.CharField(max_length=50, unique=True)
    first_name = models.CharField(max_length=150)
    last_name = models.CharField(max_length=150)
    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=20, blank=True)
    department = models.CharField(max_length=100, blank=True)
    role = models.CharField(
        max_length=20,
        choices=ALLOWED_ROLES,
        default="student",
    )
    rbac_role_slug = models.SlugField(max_length=120, blank=True, default="")
    is_authorized = models.BooleanField(default=True)
    imported_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["student_id"]

    def __str__(self):
        return f"{self.student_id} - {self.first_name} {self.last_name}"


class AuthorizedUserCSVUpload(models.Model):
    """Retain uploaded authorized-user CSV files and import reports."""

    original_filename = models.CharField(max_length=255)
    file = models.FileField(upload_to="authorized_user_csvs/")
    uploaded_by = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="authorized_user_csv_uploads",
    )
    imported_count = models.PositiveIntegerField(default=0)
    rejected_count = models.PositiveIntegerField(default=0)
    errors = models.JSONField(default=list, blank=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-uploaded_at"]

    def __str__(self):
        return self.original_filename


LIBRARIAN_RESPONSIBILITY_CHOICES = [
    ("book_management", "Book Catalog & Public/Private Books"),
    ("shelving", "Structured Shelving & Categories"),
    ("circulation", "Physical Book Borrowing & Returning"),
    ("overdue_fines", "Overdue Books & Fine Management"),
    ("reports", "Librarian Reports & Monitoring"),
    ("seal_management", "University Seal Management"),
]
VALID_LIBRARIAN_RESPONSIBILITIES = {key for key, _ in LIBRARIAN_RESPONSIBILITY_CHOICES}

EXTERNAL_DASHBOARD_MODULE_CHOICES = [
    ("agenda_management", "Agenda & Schedule Management"),
    ("seating_management", "Seated / Reading Room & Seat Assignments"),
    ("custom_tasks", "Dashboard Tasks & Operations"),
    ("book_management", "Book Catalog & Public/Private Books"),
    ("shelving", "Structured Shelving & Categories"),
    ("circulation", "Physical Book Borrowing & Returning"),
    ("overdue_fines", "Overdue Books & Fine Management"),
    ("reports", "Librarian Reports & Monitoring"),
    ("seal_management", "University Seal Management"),
    ("team_management", "Dashboard Roles, Team & User Restrictions"),
]
VALID_EXTERNAL_MODULES = {key for key, _ in EXTERNAL_DASHBOARD_MODULE_CHOICES}

DEFAULT_DASHBOARD_PRESETS = [
    {
        "key": "agenda_seated",
        "name": "Agenda Seated Dashboard",
        "description": "External dashboard for managing library agendas, schedules, and seated reading room allocations.",
        "modules": ["agenda_management", "seating_management", "custom_tasks", "team_management"],
    },
    {
        "key": "circulation_desk",
        "name": "Physical Circulation Desk",
        "description": "External dashboard focused on book borrowing, returns, and overdue fine collection.",
        "modules": ["circulation", "overdue_fines", "custom_tasks", "team_management"],
    },
    {
        "key": "catalog_shelving",
        "name": "Catalog & Shelving Desk",
        "description": "External dashboard focused on book cataloging, shelf layout, and university seals.",
        "modules": ["book_management", "shelving", "seal_management", "team_management"],
    },
    {
        "key": "reports_monitoring",
        "name": "Reports & Monitoring Desk",
        "description": "External dashboard for monitoring circulation analytics, overdue trends, and fines.",
        "modules": ["reports", "overdue_fines", "custom_tasks", "team_management"],
    },
]


class LibrarianRole(models.Model):
    """Named librarian role template with a set of assigned responsibilities."""
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True)
    responsibilities = models.JSONField(default=list, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_librarian_roles",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class LibrarianAssignment(models.Model):
    """Assigns a librarian role and/or specific responsibilities to a staff member."""
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="librarian_assignment",
    )
    role = models.ForeignKey(
        LibrarianRole,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assignments",
    )
    custom_responsibilities = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_librarians",
    )
    assigned_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]

    def get_effective_responsibilities(self):
        if not self.is_active:
            return []
        combined = set()
        if self.role and isinstance(self.role.responsibilities, list):
            combined.update(str(r).strip() for r in self.role.responsibilities if str(r).strip())
        if isinstance(self.custom_responsibilities, list):
            combined.update(str(r).strip() for r in self.custom_responsibilities if str(r).strip())
        return sorted(combined)

    def __str__(self):
        role_name = self.role.name if self.role else "Custom"
        return f"{self.user.username} -> {role_name}"
