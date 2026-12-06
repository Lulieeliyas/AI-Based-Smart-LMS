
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
        max_length=20,
        choices=ROLE_CHOICES,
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


class ExternalDashboard(models.Model):
    """
    Admin-created standalone external dashboard that lives outside the main
    librarian dashboard and has its own route, manager, roles, and restrictions.
    """
    name = models.CharField(max_length=120, unique=True)
    slug = models.SlugField(max_length=140, unique=True)
    description = models.TextField(blank=True)
    dashboard_type = models.CharField(max_length=50, default="custom")
    modules = models.JSONField(default=list, blank=True)
    manager = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="managed_external_dashboards",
    )
    is_default_template = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    manager_can_manage_roles = models.BooleanField(default=True)
    restrict_members_from_main_librarian = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_external_dashboards",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(self.name) or "external-dashboard"
            candidate = base[:130]
            counter = 1
            while ExternalDashboard.objects.filter(slug=candidate).exclude(pk=self.pk).exists():
                candidate = f"{base[:120]}-{counter}"
                counter += 1
            self.slug = candidate
        super().save(*args, **kwargs)

    def get_external_url(self):
        return f"/external-dashboard/{self.slug}"

    def __str__(self):
        return f"{self.name} ({self.slug})"


class ExternalDashboardRole(models.Model):
    """Role definition scoped to an external dashboard with module/action permissions and working flag."""
    dashboard = models.ForeignKey(
        ExternalDashboard,
        on_delete=models.CASCADE,
        related_name="roles",
    )
    name = models.CharField(max_length=100)
    description = models.TextField(blank=True)
    modules = models.JSONField(default=list, blank=True)
    can_view = models.BooleanField(default=True)
    can_create = models.BooleanField(default=True)
    can_edit = models.BooleanField(default=True)
    can_delete = models.BooleanField(default=False)
    can_manage_team = models.BooleanField(default=False)
    is_working = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_external_dashboard_roles",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("dashboard", "name")
        ordering = ["name"]

    def __str__(self):
        return f"{self.dashboard.name} :: {self.name}"


class ExternalDashboardMember(models.Model):
    """Assigns a user to an external dashboard with a role, work status, and restrictions."""
    WORK_STATUS_CHOICES = [
        ("working", "Working"),
        ("not_working", "Not Working"),
        ("restricted", "Restricted"),
    ]

    dashboard = models.ForeignKey(
        ExternalDashboard,
        on_delete=models.CASCADE,
        related_name="members",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="external_dashboard_memberships",
    )
    role = models.ForeignKey(
        ExternalDashboardRole,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="members",
    )
    is_manager = models.BooleanField(default=False)
    is_default_dashboard = models.BooleanField(default=True)
    work_status = models.CharField(
        max_length=20,
        choices=WORK_STATUS_CHOICES,
        default="working",
    )
    restriction_reason = models.CharField(max_length=255, blank=True)
    custom_allowed_modules = models.JSONField(default=list, blank=True)
    denied_modules = models.JSONField(default=list, blank=True)
    can_view = models.BooleanField(null=True, blank=True)
    can_create = models.BooleanField(null=True, blank=True)
    can_edit = models.BooleanField(null=True, blank=True)
    can_delete = models.BooleanField(null=True, blank=True)
    can_manage_team = models.BooleanField(null=True, blank=True)
    restrict_main_librarian = models.BooleanField(default=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_external_dashboard_members",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("dashboard", "user")
        ordering = ["-is_manager", "user__username"]

    def get_block_reason(self):
        if not self.dashboard.is_active:
            return f"The external dashboard '{self.dashboard.name}' is currently paused by the administrator."
        if not self.user.is_active:
            return "Your user account is inactive."
        if self.work_status == "restricted":
            return self.restriction_reason or "Your access to this dashboard has been restricted."
        if self.work_status == "not_working":
            return self.restriction_reason or "Your status on this dashboard is currently set to Not Working."
        if self.role and not self.role.is_working and not self.is_manager:
            return f"The role '{self.role.name}' is currently marked as Not Working."
        return None

    def is_currently_working(self):
        return self.get_block_reason() is None

    def get_effective_modules(self):
        if not self.is_currently_working():
            return []

        dashboard_mods = [
            str(m).strip() for m in (self.dashboard.modules or []) if str(m).strip()
        ]
        if self.is_manager:
            base = set(dashboard_mods)
            if self.dashboard.manager_can_manage_roles:
                base.add("team_management")
        elif self.role and isinstance(self.role.modules, list) and len(self.role.modules) > 0:
            role_mods = {str(m).strip() for m in self.role.modules if str(m).strip()}
            base = set(dashboard_mods) & role_mods if dashboard_mods else role_mods
            if self.role.can_manage_team and self.dashboard.manager_can_manage_roles:
                base.add("team_management")
        elif self.role:
            base = set()
        else:
            base = set(dashboard_mods)

        if isinstance(self.custom_allowed_modules, list):
            base.update(str(m).strip() for m in self.custom_allowed_modules if str(m).strip())

        if isinstance(self.denied_modules, list):
            denied = {str(m).strip() for m in self.denied_modules if str(m).strip()}
            base -= denied

        return sorted(base)

    def get_effective_actions(self):
        if not self.is_currently_working():
            return {
                "can_view": False,
                "can_create": False,
                "can_edit": False,
                "can_delete": False,
                "can_manage_team": False,
            }

        def _pick(user_override, role_default, manager_default):
            if user_override is not None:
                return bool(user_override)
            if self.is_manager:
                return manager_default
            if self.role:
                return bool(role_default)
            return True

        manage_team = _pick(
            self.can_manage_team,
            self.role.can_manage_team if self.role else False,
            bool(self.dashboard.manager_can_manage_roles),
        )
        if not self.dashboard.manager_can_manage_roles and not self.user.is_superuser:
            manage_team = False

        return {
            "can_view": _pick(self.can_view, self.role.can_view if self.role else True, True),
            "can_create": _pick(self.can_create, self.role.can_create if self.role else True, True),
            "can_edit": _pick(self.can_edit, self.role.can_edit if self.role else True, True),
            "can_delete": _pick(self.can_delete, self.role.can_delete if self.role else False, True),
            "can_manage_team": manage_team,
        }

    def __str__(self):
        role_label = "Manager" if self.is_manager else (self.role.name if self.role else "Member")
        return f"{self.user.username} @ {self.dashboard.name} ({role_label} - {self.work_status})"


class AgendaItem(models.Model):
    """Scheduled agenda/session item managed within an external dashboard."""
    STATUS_CHOICES = [
        ("scheduled", "Scheduled"),
        ("in_progress", "In Progress"),
        ("completed", "Completed"),
        ("cancelled", "Cancelled"),
    ]
    PRIORITY_CHOICES = [
        ("low", "Low"),
        ("medium", "Medium"),
        ("high", "High"),
    ]

    dashboard = models.ForeignKey(
        ExternalDashboard,
        on_delete=models.CASCADE,
        related_name="agenda_items",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    scheduled_date = models.DateField(null=True, blank=True)
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    location = models.CharField(max_length=150, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="scheduled")
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES, default="medium")
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_agenda_items",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_agenda_items",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["scheduled_date", "start_time", "-created_at"]

    def __str__(self):
        return f"{self.title} ({self.dashboard.name})"


class SeatAllocation(models.Model):
    """Reading room / agenda seat record managed within an external seated dashboard."""
    STATUS_CHOICES = [
        ("available", "Available"),
        ("occupied", "Occupied"),
        ("reserved", "Reserved"),
        ("maintenance", "Maintenance"),
    ]

    dashboard = models.ForeignKey(
        ExternalDashboard,
        on_delete=models.CASCADE,
        related_name="seats",
    )
    seat_code = models.CharField(max_length=50)
    zone = models.CharField(max_length=100, blank=True)
    capacity = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="available")
    occupant_name = models.CharField(max_length=150, blank=True)
    occupant_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="seat_allocations",
    )
    agenda_item = models.ForeignKey(
        AgendaItem,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="seats",
    )
    notes = models.TextField(blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_seats",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("dashboard", "seat_code")
        ordering = ["zone", "seat_code"]

    def __str__(self):
        return f"{self.seat_code} ({self.dashboard.name})"


class DashboardTask(models.Model):
    """Operational task item for custom external dashboards."""
    STATUS_CHOICES = [
        ("todo", "To Do"),
        ("in_progress", "In Progress"),
        ("done", "Done"),
    ]
    PRIORITY_CHOICES = [
        ("low", "Low"),
        ("medium", "Medium"),
        ("high", "High"),
    ]

    dashboard = models.ForeignKey(
        ExternalDashboard,
        on_delete=models.CASCADE,
        related_name="tasks",
    )
    title = models.CharField(max_length=200)
    details = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="todo")
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES, default="medium")
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="dashboard_tasks",
    )
    due_date = models.DateField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_dashboard_tasks",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} ({self.dashboard.name})"
