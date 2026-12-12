from django.conf import settings
from django.db import models
from django.utils.text import slugify


def _unique_slug(model_cls, value, instance_pk=None, max_length=120, fallback='item'):
    base = slugify(value or '') or fallback
    candidate = base[:max_length]
    counter = 1
    while model_cls.objects.filter(slug=candidate).exclude(pk=instance_pk).exists():
        suffix = f'-{counter}'
        candidate = f'{base[: max_length - len(suffix)]}{suffix}'
        counter += 1
    return candidate


class RbacCategory(models.Model):
    SCOPE_CHOICES = (
        ('role', 'Role Category'),
        ('module', 'Module Category'),
        ('both', 'Both Roles & Modules'),
    )

    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=100, unique=True, blank=True)
    scope = models.CharField(max_length=20, choices=SCOPE_CHOICES, default='both')
    description = models.TextField(blank=True)
    color = models.CharField(max_length=30, default='secondary')
    is_system = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_system', 'name']

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(
                RbacCategory, self.name, self.pk, max_length=100, fallback='category'
            )
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name} ({self.scope})'


class Role(models.Model):
    CATEGORY_CHOICES = (
        ('system', 'System'),
        ('library', 'Library Operations'),
        ('academic', 'Academic & Research'),
        ('administrative', 'Administrative'),
        ('technical', 'Technical & Digital'),
        ('custom', 'Custom'),
    )

    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=120, unique=True, blank=True)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=60, default='custom')
    responsibilities = models.JSONField(default=list, blank=True)
    access_level = models.PositiveIntegerField(default=10)
    is_system = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    default_route = models.CharField(max_length=255, blank=True, default='')
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_roles_created',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-is_system', 'name']

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(Role, self.name, self.pk, max_length=120, fallback='role')
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name} ({self.slug})'


class Module(models.Model):
    CATEGORY_CHOICES = (
        ('core', 'Core Library'),
        ('operations', 'Operations'),
        ('digital', 'Digital & Media'),
        ('analytics', 'Analytics & Reports'),
        ('administration', 'Administration'),
        ('workspace', 'Dynamic Workspace'),
    )

    key = models.SlugField(max_length=80, unique=True)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=60, default='operations')
    icon = models.CharField(max_length=60, default='bi-grid')
    route_prefix = models.CharField(max_length=120, blank=True, default='')
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['display_order', 'name']

    def __str__(self):
        return f'{self.name} ({self.key})'


class ModuleFeature(models.Model):
    module = models.ForeignKey(Module, on_delete=models.CASCADE, related_name='features')
    key = models.SlugField(max_length=80)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        unique_together = ('module', 'key')
        ordering = ['module__display_order', 'name']

    def __str__(self):
        return f'{self.module.key}.{self.key}'


class Permission(models.Model):
    ACTION_CHOICES = (
        ('view', 'View and Access'),
        ('create', 'Create and Add'),
        ('edit', 'Edit and Update'),
        ('delete', 'Delete and Remove'),
        ('upload', 'Upload and Import'),
        ('download', 'Download and Export'),
        ('approve', 'Approve and Reject'),
        ('publish', 'Publish and Unpublish'),
        ('assign', 'Assign and Reassign'),
        ('manage', 'Manage and Configure'),
        ('archive', 'Archive and Restore'),
        ('report', 'Print and Generate Reports'),
    )

    code = models.CharField(max_length=120, unique=True)
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    module = models.ForeignKey(Module, on_delete=models.CASCADE, related_name='permissions')
    feature = models.ForeignKey(
        ModuleFeature,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='permissions',
    )
    action = models.CharField(max_length=30, choices=ACTION_CHOICES)
    is_system = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['module__display_order', 'module__key', 'action', 'code']

    def __str__(self):
        return f'{self.code} ({self.name})'


class PermissionGroup(models.Model):
    name = models.CharField(max_length=120, unique=True)
    description = models.TextField(blank=True)
    permissions = models.ManyToManyField(Permission, blank=True, related_name='groups')
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_permission_groups_created',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class RolePermission(models.Model):
    SCOPE_CHOICES = (
        ('all', 'All Records'),
        ('own', 'Own Records Only'),
        ('assigned', 'Assigned Records Only'),
        ('department', 'Department Records Only'),
    )

    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name='role_permissions')
    permission = models.ForeignKey(Permission, on_delete=models.CASCADE, related_name='role_permissions')
    scope = models.CharField(max_length=20, choices=SCOPE_CHOICES, default='all')
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_permissions_granted',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ('role', 'permission')
        ordering = ['role__name', 'permission__code']

    def __str__(self):
        return f'{self.role.slug} -> {self.permission.code} [{self.scope}]'


class UserRole(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='rbac_user_roles',
    )
    role = models.ForeignKey(Role, on_delete=models.CASCADE, related_name='user_assignments')
    is_primary = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_roles_assigned',
    )
    assigned_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        unique_together = ('user', 'role')
        ordering = ['-is_primary', 'role__name']

    def __str__(self):
        return f'{self.user.username} -> {self.role.slug}'


class DashboardConfig(models.Model):
    LAYOUT_CHOICES = (
        ('grid', 'Responsive Grid'),
        ('columns', 'Multi-Column'),
        ('tabs', 'Tabbed Sections'),
    )

    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=140, unique=True, blank=True)
    title = models.CharField(max_length=150, blank=True)
    description = models.TextField(blank=True)
    role = models.ForeignKey(
        Role,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='dashboards',
    )
    layout_type = models.CharField(max_length=20, choices=LAYOUT_CHOICES, default='grid')
    columns = models.PositiveSmallIntegerField(default=12)
    theme = models.JSONField(default=dict, blank=True)
    is_default = models.BooleanField(default=False)
    is_published = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    version = models.PositiveIntegerField(default=1)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_dashboards_created',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(
                DashboardConfig,
                self.name,
                self.pk,
                max_length=140,
                fallback='dashboard',
            )
        if not self.title:
            self.title = self.name
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name} ({self.slug})'


class DashboardWidget(models.Model):
    WIDGET_TYPES = (
        ('stats_card', 'Statistics Card'),
        ('chart', 'Chart / Graph'),
        ('data_table', 'Data Table'),
        ('reports_summary', 'Reports & Analytics'),
        ('recent_activities', 'Recent Activities'),
        ('notifications', 'Notifications'),
        ('search_bar', 'Search Component'),
        ('submission_form', 'Form & Upload Submission'),
        ('books_widget', 'Books Catalog Widget'),
        ('digital_resources_widget', 'Digital Resources Widget'),
        ('users_widget', 'User Management Widget'),
        ('tasks_widget', 'Tasks & Assignments Widget'),
        ('approvals_widget', 'Approvals & Verification Widget'),
        ('navigation_widget', 'Quick Navigation Widget'),
        ('custom_banner', 'Welcome / Info Banner'),
        ('drawing_canvas', 'Design & Drawing Studio'),
        ('team_chat', 'Team Chat & Collaboration'),
        ('platform_links', 'Platform & Tool Connections'),
    )

    dashboard = models.ForeignKey(
        DashboardConfig,
        on_delete=models.CASCADE,
        related_name='widgets',
    )
    widget_type = models.CharField(max_length=40, choices=WIDGET_TYPES)
    title = models.CharField(max_length=150)
    section = models.CharField(max_length=60, default='main')
    column_span = models.PositiveSmallIntegerField(default=6)
    row_span = models.PositiveSmallIntegerField(default=1)
    order = models.PositiveIntegerField(default=0)
    config = models.JSONField(default=dict, blank=True)
    required_permission = models.ForeignKey(
        Permission,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='widgets',
    )
    is_visible = models.BooleanField(default=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return f'{self.dashboard.slug} :: {self.title} ({self.widget_type})'


class DashboardPage(models.Model):
    TEMPLATE_CHOICES = (
        ('standard', 'Standard Page'),
        ('split', 'Split Two-Column'),
        ('analytics', 'Analytics & Reports'),
        ('workspace', 'Operations Workspace'),
        ('form_centric', 'Form & Submission Page'),
    )

    dashboard = models.ForeignKey(
        DashboardConfig,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='pages',
    )
    title = models.CharField(max_length=150)
    slug = models.SlugField(max_length=140, unique=True, blank=True)
    description = models.TextField(blank=True)
    template = models.CharField(max_length=30, choices=TEMPLATE_CHOICES, default='standard')
    layout_config = models.JSONField(default=dict, blank=True)
    is_landing_page = models.BooleanField(default=False)
    is_published = models.BooleanField(default=True)
    is_visible = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)
    required_permissions = models.ManyToManyField(
        Permission,
        blank=True,
        related_name='pages',
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_pages_created',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['title']

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = _unique_slug(
                DashboardPage,
                self.title,
                self.pk,
                max_length=140,
                fallback='page',
            )
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.title} (/p/{self.slug})'


class PageComponent(models.Model):
    SECTION_CHOICES = (
        ('header', 'Header'),
        ('main', 'Main Content'),
        ('sidebar', 'Sidebar'),
        ('footer', 'Footer'),
    )

    page = models.ForeignKey(DashboardPage, on_delete=models.CASCADE, related_name='components')
    component_type = models.CharField(max_length=40, choices=DashboardWidget.WIDGET_TYPES)
    title = models.CharField(max_length=150)
    section = models.CharField(max_length=30, choices=SECTION_CHOICES, default='main')
    column_span = models.PositiveSmallIntegerField(default=12)
    order = models.PositiveIntegerField(default=0)
    config = models.JSONField(default=dict, blank=True)
    required_permission = models.ForeignKey(
        Permission,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='page_components',
    )
    is_visible = models.BooleanField(default=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return f'{self.page.slug} :: {self.title}'


class NavigationItem(models.Model):
    label = models.CharField(max_length=100)
    icon = models.CharField(max_length=60, default='bi-grid')
    path = models.CharField(max_length=255)
    parent = models.ForeignKey(
        'self',
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='children',
    )
    role = models.ForeignKey(
        Role,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='navigation_items',
    )
    dashboard = models.ForeignKey(
        DashboardConfig,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='navigation_items',
    )
    page = models.ForeignKey(
        DashboardPage,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='navigation_items',
    )
    required_permission = models.ForeignKey(
        Permission,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='navigation_items',
    )
    order = models.PositiveIntegerField(default=0)
    is_visible = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return f'{self.label} -> {self.path}'


class ConfigurationVersion(models.Model):
    ENTITY_TYPES = (
        ('dashboard', 'Dashboard Configuration'),
        ('page', 'Page Configuration'),
        ('role', 'Role Configuration'),
    )

    entity_type = models.CharField(max_length=30, choices=ENTITY_TYPES)
    entity_id = models.PositiveIntegerField()
    version_number = models.PositiveIntegerField(default=1)
    snapshot = models.JSONField(default=dict)
    note = models.CharField(max_length=255, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rbac_config_versions',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-version_number', '-created_at']
        indexes = [
            models.Index(fields=['entity_type', 'entity_id', '-version_number']),
        ]

    def __str__(self):
        return f'{self.entity_type}#{self.entity_id} v{self.version_number}'


class WorkspaceRecord(models.Model):
    """
    Generic database-backed record for dynamic modules (e.g., design_studio,
    research, dormitory, custom_tasks) so newly created roles can perform real
    CRUD, file upload, approval, publishing, and archiving without new code.
    """

    STATUS_CHOICES = (
        ('draft', 'Draft'),
        ('pending', 'Pending Review'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
        ('published', 'Published'),
        ('archived', 'Archived'),
    )

    module_key = models.SlugField(max_length=80, db_index=True)
    record_type = models.CharField(max_length=60, default='item')
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    category = models.CharField(max_length=100, blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='draft')
    file = models.FileField(upload_to='workspace_records/', null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='workspace_records_created',
    )
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='workspace_records_assigned',
    )
    role_context = models.ForeignKey(
        Role,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='workspace_records',
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        indexes = [
            models.Index(fields=['module_key', 'status']),
            models.Index(fields=['created_by', 'module_key']),
        ]

    def __str__(self):
        return f'[{self.module_key}] {self.title} ({self.status})'
