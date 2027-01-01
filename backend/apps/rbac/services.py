import threading
from django.db import transaction
from django.utils import timezone

from .models import (
    ConfigurationVersion,
    DashboardConfig,
    DashboardPage,
    DashboardWidget,
    Module,
    ModuleFeature,
    NavigationItem,
    PageComponent,
    Permission,
    RbacCategory,
    Role,
    RolePermission,
    UserRole,
)

SCOPE_RANK = {
    'own': 1,
    'assigned': 2,
    'department': 3,
    'all': 4,
}

ALL_ACTIONS = [
    'view',
    'create',
    'edit',
    'delete',
    'upload',
    'download',
    'approve',
    'publish',
    'assign',
    'manage',
    'archive',
    'report',
]

ACTION_LABELS = dict(Permission.ACTION_CHOICES)

MODULE_REGISTRY = [
    {
        'key': 'books',
        'name': 'Book Catalog & Shelving',
        'description': 'Manage library books, PDFs, watermarks, shelves, and physical locations.',
        'category': 'core',
        'icon': 'bi-book',
        'route_prefix': '/books',
        'display_order': 1,
        'actions': ['view', 'create', 'edit', 'delete', 'upload', 'download', 'manage', 'archive', 'report'],
        'features': [
            ('catalog', 'Book Catalog', 'Browse and search library books'),
            ('book_management', 'Book Management', 'Add, edit, and remove books'),
            ('shelving', 'Shelving & Locations', 'Configure library sections and shelves'),
            ('watermark', 'PDF Watermarking', 'Apply university seal to PDF books'),
        ],
    },
    {
        'key': 'borrowing',
        'name': 'Borrowing & Circulation',
        'description': 'Handle borrowing requests, approvals, renewals, returns, and inspections.',
        'category': 'operations',
        'icon': 'bi-arrow-left-right',
        'route_prefix': '/borrowings',
        'display_order': 2,
        'actions': ['view', 'create', 'edit', 'approve', 'assign', 'manage', 'report'],
        'features': [
            ('my_borrowings', 'My Borrowings', 'View and request personal borrowings'),
            ('circulation', 'Circulation Desk', 'Approve, issue, inspect, and finalize returns'),
        ],
    },
    {
        'key': 'digital_resources',
        'name': 'Digital Library & Media',
        'description': 'Manage digital documents, e-books, videos, audio, and electronic devices.',
        'category': 'digital',
        'icon': 'bi-file-earmark-pdf',
        'route_prefix': '/digital',
        'display_order': 3,
        'actions': ['view', 'create', 'edit', 'delete', 'upload', 'download', 'approve', 'publish', 'archive', 'manage'],
        'features': [
            ('digital_catalog', 'Digital Catalog', 'View and stream verified digital resources'),
            ('digital_upload', 'Resource Upload', 'Upload digital files and media'),
            ('digital_verify', 'Verification & Publishing', 'Verify and publish submitted resources'),
        ],
    },
    {
        'key': 'fines',
        'name': 'Fines & Payments',
        'description': 'Manage overdue/damage fines, receipts, extensions, and payment methods.',
        'category': 'operations',
        'icon': 'bi-cash-coin',
        'route_prefix': '/fines',
        'display_order': 4,
        'actions': ['view', 'create', 'edit', 'approve', 'manage', 'report', 'upload', 'download'],
        'features': [
            ('fine_records', 'Fine Records', 'View and issue fines'),
            ('fine_payments', 'Payments & Receipts', 'Upload and verify payment receipts'),
            ('fine_extensions', 'Deadline Extensions', 'Request and review payment extensions'),
        ],
    },
    {
        'key': 'reports',
        'name': 'Reports & Analytics',
        'description': 'Submit reports, review submissions, export PDF/CSV, and view analytics.',
        'category': 'analytics',
        'icon': 'bi-bar-chart',
        'route_prefix': '/reports',
        'display_order': 5,
        'actions': ['view', 'create', 'edit', 'delete', 'download', 'approve', 'assign', 'report'],
        'features': [
            ('submissions', 'Report Submissions', 'Submit and review library reports'),
            ('analytics', 'System Analytics', 'View charts and operational metrics'),
        ],
    },
    {
        'key': 'users',
        'name': 'User & Roster Management',
        'description': 'Manage registered users, authorized rosters, and member accounts.',
        'category': 'administration',
        'icon': 'bi-people',
        'route_prefix': '/users',
        'display_order': 6,
        'actions': ['view', 'create', 'edit', 'delete', 'upload', 'download', 'assign', 'manage'],
        'features': [
            ('user_directory', 'User Directory', 'Search and view registered users'),
            ('authorized_roster', 'Authorized Roster', 'Manage approved student and staff IDs'),
        ],
    },
    {
        'key': 'notifications',
        'name': 'Notifications & Alerts',
        'description': 'Real-time notifications, reading status, and alert history.',
        'category': 'core',
        'icon': 'bi-bell',
        'route_prefix': '/notifications',
        'display_order': 7,
        'actions': ['view', 'edit', 'delete', 'manage'],
        'features': [
            ('inbox', 'Notification Inbox', 'View and manage personal notifications'),
        ],
    },
    {
        'key': 'admin_panel',
        'name': 'System Administration & RBAC',
        'description': 'Backups, restores, audit logs, system settings, and No-Code RBAC Studio.',
        'category': 'administration',
        'icon': 'bi-shield-lock',
        'route_prefix': '/admin',
        'display_order': 8,
        'actions': ['view', 'create', 'edit', 'delete', 'manage', 'publish', 'archive', 'report', 'download'],
        'features': [
            ('rbac_studio', 'RBAC & Dashboard Builder', 'Manage roles, permissions, dashboards, and pages'),
            ('system_settings', 'System Settings', 'Configure global library settings'),
            ('backups', 'Backups & Restores', 'Create and manage database backups'),
            ('audit_logs', 'Audit Logs', 'Inspect administrative audit trail'),
        ],
    },
    {
        'key': 'design_studio',
        'name': 'Design & Creative Projects',
        'description': 'Dynamic workspace for graphic design projects, media assets, and publishing.',
        'category': 'workspace',
        'icon': 'bi-palette',
        'route_prefix': '/workspace',
        'display_order': 9,
        'actions': ALL_ACTIONS,
        'features': [
            ('design_projects', 'Design Projects', 'Create, edit, upload, and publish design assets'),
            ('brand_assets', 'Brand & Media Assets', 'Manage university visual media and templates'),
        ],
    },
    {
        'key': 'workspace',
        'name': 'Dynamic Operations Workspace',
        'description': 'Configurable workspace for custom university roles (dormitory, research, lab, tasks).',
        'category': 'workspace',
        'icon': 'bi-kanban',
        'route_prefix': '/workspace',
        'display_order': 10,
        'actions': ALL_ACTIONS,
        'features': [
            ('tasks', 'Tasks & Assignments', 'Manage role tasks and checklists'),
            ('reading_logs', 'Reading & Study Logs', 'Track dormitory or lab reading activities'),
            ('research_coordination', 'Research Coordination', 'Coordinate academic projects and reviews'),
        ],
    },
]

WIDGET_LIBRARY = [
    {
        'widget_type': 'custom_banner',
        'name': 'Welcome / Info Banner',
        'description': 'Role-tailored header banner with quick action button.',
        'default_column_span': 12,
        'default_config': {
            'subtitle': 'Welcome to your customized workspace.',
            'badge': 'Dynamic Workspace',
            'action_label': 'Browse Books',
            'action_path': '/books',
        },
    },
    {
        'widget_type': 'stats_card',
        'name': 'Statistics Cards',
        'description': 'Live KPI counters for books, borrowings, fines, users, or workspace records.',
        'default_column_span': 12,
        'default_config': {
            'source': 'workspace',
            'module_key': 'workspace',
        },
    },
    {
        'widget_type': 'chart',
        'name': 'Chart / Graph',
        'description': 'Interactive bar or pie chart powered by live database records.',
        'default_column_span': 6,
        'default_config': {
            'source': 'workspace',
            'module_key': 'workspace',
            'chart_type': 'bar',
        },
    },
    {
        'widget_type': 'data_table',
        'name': 'Data Table',
        'description': 'Searchable, permission-aware table with View, Edit, Publish, and Delete actions.',
        'default_column_span': 12,
        'default_config': {
            'source': 'workspace',
            'module_key': 'workspace',
            'limit': 10,
        },
    },
    {
        'widget_type': 'submission_form',
        'name': 'Form & File Upload',
        'description': 'Create records and upload files/images into any dynamic module.',
        'default_column_span': 6,
        'default_config': {
            'module_key': 'workspace',
            'record_type': 'item',
            'allow_file_upload': True,
        },
    },
    {
        'widget_type': 'approvals_widget',
        'name': 'Approvals & Publishing',
        'description': 'Review pending items with Approve, Reject, and Publish actions.',
        'default_column_span': 6,
        'default_config': {
            'source': 'workspace',
            'module_key': 'workspace',
        },
    },
    {
        'widget_type': 'tasks_widget',
        'name': 'Tasks & Assignments',
        'description': 'Track assigned tasks and deliverables.',
        'default_column_span': 6,
        'default_config': {
            'module_key': 'workspace',
            'record_type': 'task',
        },
    },
    {
        'widget_type': 'books_widget',
        'name': 'Books Catalog Widget',
        'description': 'Live list of library books with quick navigation to details.',
        'default_column_span': 6,
        'default_config': {'limit': 6},
    },
    {
        'widget_type': 'digital_resources_widget',
        'name': 'Digital Resources Widget',
        'description': 'Live digital documents, videos, and media resources.',
        'default_column_span': 6,
        'default_config': {'limit': 6},
    },
    {
        'widget_type': 'users_widget',
        'name': 'User Directory Widget',
        'description': 'View active users (requires users.view permission).',
        'default_column_span': 6,
        'default_config': {'limit': 6},
    },
    {
        'widget_type': 'reports_summary',
        'name': 'Reports & Analytics',
        'description': 'Summary of submitted reports and status breakdown.',
        'default_column_span': 6,
        'default_config': {'limit': 6},
    },
    {
        'widget_type': 'notifications',
        'name': 'Real-Time Notifications',
        'description': 'Live multilingual notifications feed.',
        'default_column_span': 6,
        'default_config': {'limit': 5},
    },
    {
        'widget_type': 'recent_activities',
        'name': 'Recent Activities',
        'description': 'Recent user or workspace activity timeline.',
        'default_column_span': 6,
        'default_config': {'limit': 5},
    },
    {
        'widget_type': 'search_bar',
        'name': 'Quick Search',
        'description': 'Search books, digital resources, or workspace items.',
        'default_column_span': 12,
        'default_config': {'target': '/books'},
    },
    {
        'widget_type': 'navigation_widget',
        'name': 'Quick Navigation',
        'description': 'Role-filtered navigation shortcuts and custom pages.',
        'default_column_span': 12,
        'default_config': {},
    },
    {
        'widget_type': 'drawing_canvas',
        'name': 'Design & Drawing Studio',
        'description': 'Interactive canvas with brush, shapes, colors, PNG export, and workspace save.',
        'default_column_span': 12,
        'default_config': {'module_key': 'workspace', 'record_type': 'design'},
    },
    {
        'widget_type': 'team_chat',
        'name': 'Team Chat & Collaboration',
        'description': 'Live team discussion, messages, and shared links for this workspace.',
        'default_column_span': 6,
        'default_config': {'module_key': 'workspace', 'record_type': 'chat_message'},
    },
    {
        'widget_type': 'platform_links',
        'name': 'Platform & Tool Connections',
        'description': 'Quick-launch external design/work platforms and internal tools.',
        'default_column_span': 6,
        'default_config': {
            'platforms': [
                {'name': 'Canva', 'url': 'https://www.canva.com', 'icon': 'bi-palette'},
                {'name': 'Figma', 'url': 'https://www.figma.com', 'icon': 'bi-vector-pen'},
                {'name': 'Adobe Express', 'url': 'https://express.adobe.com', 'icon': 'bi-brush'},
                {'name': 'Google Drive', 'url': 'https://drive.google.com', 'icon': 'bi-cloud'},
            ]
        },
    },
]

PAGE_TEMPLATES = [
    {'key': 'standard', 'name': 'Standard Page', 'description': 'Full-width responsive grid'},
    {'key': 'split', 'name': 'Split Two-Column', 'description': 'Main content with side column'},
    {'key': 'analytics', 'name': 'Analytics & Reports', 'description': 'KPIs, charts, and summary tables'},
    {'key': 'workspace', 'name': 'Operations Workspace', 'description': 'Forms, queues, and live records'},
    {'key': 'form_centric', 'name': 'Form & Submission Page', 'description': 'Focused intake and upload page'},
]

SYSTEM_ROLES = [
    {
        'slug': 'admin',
        'name': 'System Administrator',
        'category': 'system',
        'access_level': 100,
        'default_route': '/admin/dashboard',
        'description': 'Full system administration, RBAC configuration, backups, and settings.',
        'responsibilities': ['rbac_studio', 'system_settings', 'backups', 'audit_logs', 'user_directory'],
        'permissions': '__all__',
    },
    {
        'slug': 'librarian',
        'name': 'Librarian',
        'category': 'library',
        'access_level': 80,
        'default_route': '/librarian/dashboard',
        'description': 'Manage books, circulation, returns, fines, reports, and user verification.',
        'responsibilities': ['book_management', 'shelving', 'circulation', 'fine_records', 'submissions'],
        'permissions': [
            'books.view', 'books.create', 'books.edit', 'books.delete', 'books.upload', 'books.download', 'books.manage', 'books.report',
            'borrowing.view', 'borrowing.create', 'borrowing.edit', 'borrowing.approve', 'borrowing.assign', 'borrowing.manage', 'borrowing.report',
            'digital_resources.view', 'digital_resources.create', 'digital_resources.edit', 'digital_resources.upload', 'digital_resources.download', 'digital_resources.approve', 'digital_resources.publish',
            'fines.view', 'fines.create', 'fines.edit', 'fines.approve', 'fines.manage', 'fines.report', 'fines.download',
            'reports.view', 'reports.create', 'reports.edit', 'reports.approve', 'reports.download', 'reports.report',
            'users.view', 'users.edit',
            'notifications.view', 'notifications.edit', 'notifications.delete',
        ],
    },
    {
        'slug': 'digital_officer',
        'name': 'Digital Library Officer',
        'category': 'technical',
        'access_level': 70,
        'default_route': '/digital-officer/dashboard',
        'description': 'Manage digital resources, electronic devices, quality verification, and publishing.',
        'responsibilities': ['digital_catalog', 'digital_upload', 'digital_verify'],
        'permissions': [
            'books.view', 'books.download',
            'digital_resources.view', 'digital_resources.create', 'digital_resources.edit', 'digital_resources.delete',
            'digital_resources.upload', 'digital_resources.download', 'digital_resources.approve', 'digital_resources.publish', 'digital_resources.archive', 'digital_resources.manage',
            'reports.view', 'reports.create', 'reports.download',
            'fines.view',
            'notifications.view', 'notifications.edit', 'notifications.delete',
        ],
    },
    {
        'slug': 'academic_staff',
        'name': 'Academic Staff',
        'category': 'academic',
        'access_level': 40,
        'default_route': '/staff/dashboard',
        'description': 'Faculty and academic staff with extended borrowing, digital access, and reporting.',
        'responsibilities': ['catalog', 'my_borrowings', 'digital_catalog', 'submissions'],
        'permissions': [
            'books.view', 'books.download',
            'borrowing.view', 'borrowing.create',
            'digital_resources.view', 'digital_resources.download',
            'fines.view', 'fines.upload',
            'reports.view', 'reports.create',
            'notifications.view', 'notifications.edit', 'notifications.delete',
        ],
    },
    {
        'slug': 'student',
        'name': 'Student',
        'category': 'academic',
        'access_level': 30,
        'default_route': '/student/dashboard',
        'description': 'University student with catalog access, borrowing, fine payments, and reporting.',
        'responsibilities': ['catalog', 'my_borrowings', 'digital_catalog', 'submissions'],
        'permissions': [
            'books.view', 'books.download',
            'borrowing.view', 'borrowing.create',
            'digital_resources.view', 'digital_resources.download',
            'fines.view', 'fines.upload',
            'reports.view', 'reports.create',
            'notifications.view', 'notifications.edit', 'notifications.delete',
        ],
    },
    {
        'slug': 'guest',
        'name': 'Guest',
        'category': 'system',
        'access_level': 10,
        'default_route': '/public',
        'description': 'Limited open-access browsing for public books and public digital resources.',
        'responsibilities': ['catalog', 'digital_catalog'],
        'permissions': [
            'books.view',
            'digital_resources.view',
            'notifications.view',
        ],
    },
]


DEFAULT_CATEGORIES = [
    ('system', 'System', 'role', 'dark', 'Built-in core system roles'),
    ('library', 'Library Operations', 'role', 'primary', 'Library circulation and catalog roles'),
    ('academic', 'Academic & Research', 'role', 'info', 'Faculty, researchers, and students'),
    ('administrative', 'Administrative', 'role', 'warning', 'University administrative roles'),
    ('technical', 'Technical & Digital', 'role', 'secondary', 'IT, digital media, and technical roles'),
    ('custom', 'Custom', 'role', 'success', 'Custom organization-defined roles'),
    ('core', 'Core Library', 'module', 'primary', 'Core catalog and circulation modules'),
    ('operations', 'Operations', 'module', 'info', 'Operational library workflows'),
    ('digital', 'Digital & Media', 'module', 'secondary', 'Digital resources and design modules'),
    ('analytics', 'Analytics & Reports', 'module', 'warning', 'Reporting and analytics modules'),
    ('administration', 'Administration', 'module', 'dark', 'System & RBAC administration'),
    ('workspace', 'Dynamic Workspace', 'module', 'success', 'Dynamic no-code workspace records'),
]


@transaction.atomic
def seed_rbac_defaults():
    """Idempotently register all built-in categories, modules, features, permissions, and system roles."""
    for slug, name, scope, color, desc in DEFAULT_CATEGORIES:
        RbacCategory.objects.get_or_create(
            slug=slug,
            defaults={
                'name': name,
                'scope': scope,
                'color': color,
                'description': desc,
                'is_system': True,
                'is_active': True,
            },
        )

    all_permissions = {}

    for mod_def in MODULE_REGISTRY:
        module, _ = Module.objects.update_or_create(
            key=mod_def['key'],
            defaults={
                'name': mod_def['name'],
                'description': mod_def['description'],
                'category': mod_def['category'],
                'icon': mod_def['icon'],
                'route_prefix': mod_def['route_prefix'],
                'display_order': mod_def['display_order'],
            },
        )

        for feat_key, feat_name, feat_desc in mod_def.get('features', []):
            ModuleFeature.objects.update_or_create(
                module=module,
                key=feat_key,
                defaults={
                    'name': feat_name,
                    'description': feat_desc,
                },
            )

        for action in mod_def.get('actions', []):
            code = f"{module.key}.{action}"
            action_label = ACTION_LABELS.get(action, action.capitalize())
            perm, _ = Permission.objects.update_or_create(
                code=code,
                defaults={
                    'name': f"{module.name}: {action_label}",
                    'description': f"Allows {action_label.lower()} within {module.name}.",
                    'module': module,
                    'action': action,
                    'is_system': True,
                },
            )
            all_permissions[code] = perm

    for role_def in SYSTEM_ROLES:
        role, created = Role.objects.get_or_create(
            slug=role_def['slug'],
            defaults={
                'name': role_def['name'],
                'description': role_def['description'],
                'category': role_def['category'],
                'responsibilities': role_def['responsibilities'],
                'access_level': role_def['access_level'],
                'is_system': True,
                'is_active': True,
                'default_route': role_def['default_route'],
            },
        )
        if not role.is_system:
            role.is_system = True
            role.save(update_fields=['is_system'])

        # Only seed initial RolePermissions if newly created or currently has zero permissions
        if created or not role.role_permissions.exists():
            if role_def['permissions'] == '__all__':
                target_perms = list(all_permissions.values())
            else:
                target_perms = [
                    all_permissions[code]
                    for code in role_def['permissions']
                    if code in all_permissions
                ]
            for perm in target_perms:
                RolePermission.objects.get_or_create(
                    role=role,
                    permission=perm,
                    defaults={'scope': 'all'},
                )


_RBAC_SEED_LOCK = threading.Lock()
_RBAC_SEEDED = False


def ensure_rbac_seeded():
    """Ensure RBAC defaults exist before evaluating permissions or returning config."""
    global _RBAC_SEEDED
    if (
        _RBAC_SEEDED
        and Role.objects.exists()
        and Module.objects.exists()
        and RbacCategory.objects.exists()
    ):
        return
    with _RBAC_SEED_LOCK:
        if (
            not Role.objects.exists()
            or not Module.objects.exists()
            or not RbacCategory.objects.exists()
        ):
            with transaction.atomic():
                seed_rbac_defaults()
        _RBAC_SEEDED = True


def log_rbac_audit(actor, action, object_repr, details=None, success=True, request=None):
    """Record RBAC / Builder administrative actions into AuditLog."""
    try:
        from apps.admin_panel.models import AuditLog

        ip_address = None
        user_agent = ''
        if request is not None:
            xff = request.META.get('HTTP_X_FORWARDED_FOR')
            ip_address = xff.split(',')[0] if xff else request.META.get('REMOTE_ADDR')
            user_agent = request.META.get('HTTP_USER_AGENT', '')

        AuditLog.objects.create(
            actor=actor if actor and getattr(actor, 'is_authenticated', False) else None,
            action=action[:50],
            object_repr=str(object_repr)[:255],
            details=details or {},
            success=success,
            ip_address=ip_address,
            user_agent=user_agent,
        )
    except Exception:
        pass


def get_user_active_roles(user):
    """
    Return all active Role objects for `user`, combining explicit UserRole
    assignments with the user's primary `user.role` field.
    """
    if not user or not getattr(user, 'is_authenticated', False) or not getattr(user, 'is_active', False):
        return []

    ensure_rbac_seeded()

    now = timezone.now()
    assignments = (
        UserRole.objects.select_related('role')
        .filter(user=user, is_active=True, role__is_active=True)
    )
    roles_by_id = {}
    ordered_roles = []

    for assignment in assignments:
        if assignment.expires_at and assignment.expires_at <= now:
            continue
        if assignment.role_id not in roles_by_id:
            roles_by_id[assignment.role_id] = assignment.role
            ordered_roles.append(assignment.role)

    if not ordered_roles:
        legacy_slug = getattr(user, 'role', None)
        if legacy_slug:
            legacy_role = Role.objects.filter(slug=legacy_slug, is_active=True).first()
            if legacy_role and legacy_role.id not in roles_by_id:
                roles_by_id[legacy_role.id] = legacy_role
                ordered_roles.append(legacy_role)

    if getattr(user, 'is_superuser', False):
        admin_role = Role.objects.filter(slug='admin', is_active=True).first()
        if admin_role and admin_role.id not in roles_by_id:
            ordered_roles.insert(0, admin_role)

    return ordered_roles


def get_user_permission_map(user):
    """
    Return {permission_code: widest_scope} across all active roles of `user`.
    """
    if not user or not getattr(user, 'is_authenticated', False) or not getattr(user, 'is_active', False):
        return {}

    ensure_rbac_seeded()

    if getattr(user, 'is_superuser', False) or getattr(user, 'role', None) == 'admin':
        return {code: 'all' for code in Permission.objects.values_list('code', flat=True)}

    roles = get_user_active_roles(user)
    if not roles:
        return {}

    if any(r.slug == 'admin' for r in roles):
        return {code: 'all' for code in Permission.objects.values_list('code', flat=True)}

    role_ids = [r.id for r in roles]
    rps = RolePermission.objects.select_related('permission').filter(role_id__in=role_ids)

    perm_map = {}
    for rp in rps:
        code = rp.permission.code
        existing = perm_map.get(code)
        if existing is None or SCOPE_RANK.get(rp.scope, 0) > SCOPE_RANK.get(existing, 0):
            perm_map[code] = rp.scope
    return perm_map


def user_has_permission(user, permission_code):
    if not permission_code:
        return True
    perm_map = get_user_permission_map(user)
    return permission_code in perm_map


def user_has_any_permission(user, permission_codes):
    if not permission_codes:
        return True
    perm_map = get_user_permission_map(user)
    return any(code in perm_map for code in permission_codes)


def get_permission_scope(user, permission_code):
    perm_map = get_user_permission_map(user)
    return perm_map.get(permission_code)


def create_configuration_version(entity_type, entity, user=None, note=''):
    """Save an immutable JSON snapshot of a dashboard, page, or role configuration."""
    last = (
        ConfigurationVersion.objects.filter(entity_type=entity_type, entity_id=entity.pk)
        .order_by('-version_number')
        .first()
    )
    next_version = (last.version_number + 1) if last else 1

    snapshot = {}
    if entity_type == 'dashboard':
        snapshot = {
            'name': entity.name,
            'title': entity.title,
            'description': entity.description,
            'role_id': entity.role_id,
            'layout_type': entity.layout_type,
            'columns': entity.columns,
            'theme': entity.theme,
            'is_default': entity.is_default,
            'is_published': entity.is_published,
            'is_active': entity.is_active,
            'widgets': [
                {
                    'widget_type': w.widget_type,
                    'title': w.title,
                    'section': w.section,
                    'column_span': w.column_span,
                    'row_span': w.row_span,
                    'order': w.order,
                    'config': w.config,
                    'required_permission_id': w.required_permission_id,
                    'is_visible': w.is_visible,
                }
                for w in entity.widgets.order_by('order', 'id')
            ],
        }
        entity.version = next_version
        entity.save(update_fields=['version'])
    elif entity_type == 'page':
        snapshot = {
            'title': entity.title,
            'description': entity.description,
            'dashboard_id': entity.dashboard_id,
            'template': entity.template,
            'layout_config': entity.layout_config,
            'is_landing_page': entity.is_landing_page,
            'is_published': entity.is_published,
            'is_visible': entity.is_visible,
            'is_active': entity.is_active,
            'required_permission_ids': list(
                entity.required_permissions.values_list('id', flat=True)
            ),
            'components': [
                {
                    'component_type': c.component_type,
                    'title': c.title,
                    'section': c.section,
                    'column_span': c.column_span,
                    'order': c.order,
                    'config': c.config,
                    'required_permission_id': c.required_permission_id,
                    'is_visible': c.is_visible,
                }
                for c in entity.components.order_by('order', 'id')
            ],
        }
    elif entity_type == 'role':
        snapshot = {
            'name': entity.name,
            'description': entity.description,
            'category': entity.category,
            'responsibilities': entity.responsibilities,
            'access_level': entity.access_level,
            'is_active': entity.is_active,
            'default_route': entity.default_route,
            'permissions': [
                {'permission_id': rp.permission_id, 'scope': rp.scope}
                for rp in entity.role_permissions.all()
            ],
        }

    return ConfigurationVersion.objects.create(
        entity_type=entity_type,
        entity_id=entity.pk,
        version_number=next_version,
        snapshot=snapshot,
        note=note[:255],
        created_by=user if user and getattr(user, 'is_authenticated', False) else None,
    )


@transaction.atomic
def restore_configuration_version(version_obj, user=None):
    """Restore a dashboard, page, or role from a saved ConfigurationVersion snapshot."""
    snap = version_obj.snapshot or {}
    entity_type = version_obj.entity_type
    entity_id = version_obj.entity_id

    if entity_type == 'dashboard':
        dashboard = DashboardConfig.objects.get(pk=entity_id)
        dashboard.name = snap.get('name', dashboard.name)
        dashboard.title = snap.get('title', dashboard.title)
        dashboard.description = snap.get('description', '')
        dashboard.role_id = snap.get('role_id')
        dashboard.layout_type = snap.get('layout_type', 'grid')
        dashboard.columns = snap.get('columns', 12)
        dashboard.theme = snap.get('theme', {})
        dashboard.is_default = snap.get('is_default', False)
        dashboard.is_published = snap.get('is_published', True)
        dashboard.is_active = snap.get('is_active', True)
        dashboard.save()

        dashboard.widgets.all().delete()
        for idx, w in enumerate(snap.get('widgets', [])):
            DashboardWidget.objects.create(
                dashboard=dashboard,
                widget_type=w['widget_type'],
                title=w['title'],
                section=w.get('section', 'main'),
                column_span=w.get('column_span', 6),
                row_span=w.get('row_span', 1),
                order=w.get('order', idx),
                config=w.get('config', {}),
                required_permission_id=w.get('required_permission_id'),
                is_visible=w.get('is_visible', True),
            )
        create_configuration_version(
            'dashboard', dashboard, user=user, note=f'Restored from v{version_obj.version_number}'
        )
        return dashboard

    if entity_type == 'page':
        page = DashboardPage.objects.get(pk=entity_id)
        page.title = snap.get('title', page.title)
        page.description = snap.get('description', '')
        page.dashboard_id = snap.get('dashboard_id')
        page.template = snap.get('template', 'standard')
        page.layout_config = snap.get('layout_config', {})
        page.is_landing_page = snap.get('is_landing_page', False)
        page.is_published = snap.get('is_published', True)
        page.is_visible = snap.get('is_visible', True)
        page.is_active = snap.get('is_active', True)
        page.save()
        if 'required_permission_ids' in snap:
            page.required_permissions.set(snap['required_permission_ids'])

        page.components.all().delete()
        for idx, c in enumerate(snap.get('components', [])):
            PageComponent.objects.create(
                page=page,
                component_type=c['component_type'],
                title=c['title'],
                section=c.get('section', 'main'),
                column_span=c.get('column_span', 12),
                order=c.get('order', idx),
                config=c.get('config', {}),
                required_permission_id=c.get('required_permission_id'),
                is_visible=c.get('is_visible', True),
            )
        create_configuration_version(
            'page', page, user=user, note=f'Restored from v{version_obj.version_number}'
        )
        return page

    if entity_type == 'role':
        role = Role.objects.get(pk=entity_id)
        role.name = snap.get('name', role.name)
        role.description = snap.get('description', '')
        role.category = snap.get('category', role.category)
        role.responsibilities = snap.get('responsibilities', [])
        role.access_level = snap.get('access_level', role.access_level)
        role.is_active = snap.get('is_active', True)
        role.default_route = snap.get('default_route', '')
        role.save()

        role.role_permissions.all().delete()
        for item in snap.get('permissions', []):
            RolePermission.objects.create(
                role=role,
                permission_id=item['permission_id'],
                scope=item.get('scope', 'all'),
                granted_by=user,
            )
        create_configuration_version(
            'role', role, user=user, note=f'Restored from v{version_obj.version_number}'
        )
        return role

    raise ValueError(f'Unsupported entity_type: {entity_type}')


def get_user_workspace_payload(user):
    """Build the runtime RBAC workspace (roles, permissions, dashboards, pages, nav) for `user`."""
    from .serializers import (
        DashboardConfigSerializer,
        DashboardPageSerializer,
        ModuleSerializer,
        NavigationItemSerializer,
        RoleSerializer,
    )

    roles = get_user_active_roles(user)
    role_ids = [r.id for r in roles]
    perm_map = get_user_permission_map(user)
    perm_codes = sorted(perm_map.keys())
    is_admin = any(r.slug == 'admin' for r in roles) or getattr(user, 'is_superuser', False)

    # Modules visible to user (any module where user has at least one permission, or all if admin)
    if is_admin:
        modules = Module.objects.filter(is_active=True).prefetch_related('features')
    else:
        permitted_module_ids = Permission.objects.filter(
            code__in=perm_codes
        ).values_list('module_id', flat=True).distinct()
        modules = Module.objects.filter(
            id__in=permitted_module_ids,
            is_active=True,
        ).prefetch_related('features')

    # Dashboards assigned to any of the user's active roles
    dashboards_qs = DashboardConfig.objects.filter(
        role_id__in=role_ids,
        is_active=True,
        is_published=True,
    ).select_related('role').prefetch_related('widgets', 'widgets__required_permission')

    dashboards = []
    for dash in dashboards_qs:
        serialized = DashboardConfigSerializer(dash).data
        serialized['widgets'] = [
            w for w in serialized.get('widgets', [])
            if w.get('is_visible', True)
            and (
                is_admin
                or not w.get('required_permission_code')
                or w['required_permission_code'] in perm_map
            )
        ]
        dashboards.append(serialized)

    # Determine primary/default dashboard (prioritize primary UserRole, then is_default)
    primary_assignment = UserRole.objects.filter(
        user=user, is_active=True, is_primary=True
    ).first()
    default_dashboard = None
    if primary_assignment:
        default_dashboard = next(
            (d for d in dashboards if d['role'] == primary_assignment.role_id and d['is_default']),
            None,
        ) or next(
            (d for d in dashboards if d['role'] == primary_assignment.role_id),
            None,
        )
    if not default_dashboard:
        default_dashboard = next((d for d in dashboards if d['is_default']), None) or (
            dashboards[0] if dashboards else None
        )

    # Pages authorized for the user
    dashboard_ids = [d['id'] for d in dashboards]
    pages_qs = (
        DashboardPage.objects.filter(
            is_active=True,
            is_published=True,
            is_visible=True,
        )
        .filter(dashboard_id__in=dashboard_ids if dashboard_ids else [-1])
        .prefetch_related('required_permissions', 'components', 'components__required_permission')
    )
    pages = []
    for page in pages_qs:
        req_codes = [p.code for p in page.required_permissions.all()]
        if not is_admin and req_codes and not any(c in perm_map for c in req_codes):
            continue
        serialized_page = DashboardPageSerializer(page).data
        serialized_page['components'] = [
            c for c in serialized_page.get('components', [])
            if c.get('is_visible', True)
            and (
                is_admin
                or not c.get('required_permission_code')
                or c['required_permission_code'] in perm_map
            )
        ]
        pages.append(serialized_page)

    # Navigation items for user's roles & permissions
    nav_qs = NavigationItem.objects.filter(
        is_active=True,
        is_visible=True,
        parent__isnull=True,
    ).select_related('role', 'required_permission').prefetch_related('children', 'children__required_permission', 'children__role')

    def _can_see_nav(item):
        if item.role_id and item.role_id not in role_ids and not is_admin:
            return False
        if item.required_permission and not is_admin:
            if item.required_permission.code not in perm_map:
                return False
        return True

    navigation = []
    for item in nav_qs:
        if not _can_see_nav(item):
            continue
        serialized_nav = NavigationItemSerializer(item).data
        serialized_nav['children'] = [
            NavigationItemSerializer(child).data
            for child in item.children.all()
            if child.is_active and child.is_visible and _can_see_nav(child)
        ]
        navigation.append(serialized_nav)

    return {
        'roles': RoleSerializer(roles, many=True).data,
        'permissions': perm_codes,
        'permission_scopes': perm_map,
        'modules': ModuleSerializer(modules, many=True).data,
        'dashboards': dashboards,
        'default_dashboard': default_dashboard,
        'pages': pages,
        'navigation': navigation,
    }
