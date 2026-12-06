from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.admin_panel.models import AuditLog
from apps.rbac.models import Role, WorkspaceRecord
from apps.rbac.services import seed_rbac_defaults

User = get_user_model()


class DynamicRbacAndNoCodeBuilderTests(APITestCase):
    def setUp(self):
        seed_rbac_defaults()
        self.admin = User.objects.create_user(
            username='rbac_admin',
            email='rbac_admin@example.com',
            password='Password123!',
            role='admin',
            is_active=True,
            is_email_verified=True,
        )
        self.member = User.objects.create_user(
            username='rbac_member',
            email='rbac_member@example.com',
            password='Password123!',
            role='student',
            is_active=True,
            is_email_verified=True,
        )
        self.librarian = User.objects.create_user(
            username='rbac_librarian',
            email='rbac_librarian@example.com',
            password='Password123!',
            role='librarian',
            is_active=True,
            is_email_verified=True,
        )

    def test_1_to_7_full_nocode_role_permission_dashboard_page_lifecycle(self):
        self.client.force_authenticate(user=self.admin)

        # Test 1: Create a new role (Graphic Designer)
        role_res = self.client.post(
            '/api/rbac/roles/',
            {
                'name': 'Graphic Designer',
                'description': 'Creates and publishes university visual media.',
                'category': 'technical',
                'responsibilities': ['design_projects', 'brand_assets'],
                'access_level': 50,
            },
            format='json',
        )
        self.assertEqual(role_res.status_code, status.HTTP_201_CREATED)
        designer_role_id = role_res.data['id']
        self.assertEqual(role_res.data['slug'], 'graphic-designer')

        # Test 2: Configure granular permissions (view, create, edit, delete, upload, publish)
        assigned_codes = [
            'design_studio.view',
            'design_studio.create',
            'design_studio.edit',
            'design_studio.delete',
            'design_studio.upload',
            'design_studio.publish',
            'notifications.view',
        ]
        perm_res = self.client.post(
            f'/api/rbac/roles/{designer_role_id}/set_permissions/',
            {'permissions': assigned_codes},
            format='json',
        )
        self.assertEqual(perm_res.status_code, status.HTTP_200_OK)
        self.assertEqual(set(perm_res.data['permission_codes']), set(assigned_codes))

        # Test 3: Create & publish a new dashboard for Graphic Designer
        dash_res = self.client.post(
            '/api/rbac/dashboards/',
            {
                'name': 'Graphic Designer Studio',
                'title': 'Graphic Designer Workspace',
                'description': 'Dynamic workspace for design assets',
                'role': designer_role_id,
                'is_default': True,
                'is_published': True,
            },
            format='json',
        )
        self.assertEqual(dash_res.status_code, status.HTTP_201_CREATED)
        dash_id = dash_res.data['id']
        dash_slug = dash_res.data['slug']

        layout_res = self.client.post(
            f'/api/rbac/dashboards/{dash_id}/save_layout/',
            {
                'widgets': [
                    {
                        'widget_type': 'stats_card',
                        'title': 'Design KPIs',
                        'column_span': 12,
                        'order': 0,
                        'config': {'source': 'workspace', 'module_key': 'design_studio'},
                    },
                    {
                        'widget_type': 'submission_form',
                        'title': 'Upload New Design',
                        'column_span': 6,
                        'order': 1,
                        'config': {'module_key': 'design_studio', 'allow_file_upload': True},
                    },
                    {
                        'widget_type': 'data_table',
                        'title': 'Design Projects',
                        'column_span': 12,
                        'order': 2,
                        'config': {'source': 'workspace', 'module_key': 'design_studio'},
                    },
                ],
            },
            format='json',
        )
        self.assertEqual(layout_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(layout_res.data['widgets']), 3)

        # Test 4: Create a dynamic page and navigation item
        page_res = self.client.post(
            '/api/rbac/pages/',
            {
                'dashboard': dash_id,
                'title': 'Brand Guidelines & Assets',
                'description': 'Approved design assets',
                'template': 'workspace',
                'is_published': True,
                'is_visible': True,
            },
            format='json',
        )
        self.assertEqual(page_res.status_code, status.HTTP_201_CREATED)
        page_id = page_res.data['id']
        page_slug = page_res.data['slug']

        nav_res = self.client.post(
            '/api/rbac/navigation/',
            {
                'label': 'Brand Assets',
                'icon': 'bi-palette',
                'path': f'/p/{page_slug}',
                'role': designer_role_id,
                'dashboard': dash_id,
                'page': page_id,
                'order': 1,
            },
            format='json',
        )
        self.assertEqual(nav_res.status_code, status.HTTP_201_CREATED)

        # Test 5: Assign Graphic Designer role to existing user
        assign_res = self.client.post(
            '/api/rbac/user-roles/assign/',
            {
                'user_id': str(self.member.id),
                'role_ids': [designer_role_id],
                'primary_role_id': designer_role_id,
            },
            format='json',
        )
        self.assertEqual(assign_res.status_code, status.HTTP_200_OK)

        # Switch to the assigned user and verify workspace, dashboard, pages, nav, and CRUD
        self.client.force_authenticate(user=self.member)
        ws_res = self.client.get('/api/rbac/me/workspace/')
        self.assertEqual(ws_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ws_res.data['default_dashboard']['slug'], dash_slug)
        self.assertTrue(any(p['slug'] == page_slug for p in ws_res.data['pages']))
        self.assertTrue(any(n['path'] == f'/p/{page_slug}' for n in ws_res.data['navigation']))
        self.assertIn('design_studio.create', ws_res.data['permissions'])
        self.assertNotIn('users.manage', ws_res.data['permissions'])

        # User cannot access RBAC admin endpoints
        self.assertEqual(self.client.get('/api/rbac/roles/').status_code, status.HTTP_403_FORBIDDEN)

        # User can create + upload + publish design record
        sample_file = SimpleUploadedFile('poster.png', b'PNGDATA', content_type='image/png')
        create_rec = self.client.post(
            '/api/rbac/workspace-records/',
            {
                'module_key': 'design_studio',
                'record_type': 'design_project',
                'title': 'MAU Orientation Banner',
                'description': 'Welcome banner',
                'file': sample_file,
            },
            format='multipart',
        )
        self.assertEqual(create_rec.status_code, status.HTTP_201_CREATED)
        rec_id = create_rec.data['id']

        publish_rec = self.client.post(
            f'/api/rbac/workspace-records/{rec_id}/transition/',
            {'status': 'published'},
            format='json',
        )
        self.assertEqual(publish_rec.status_code, status.HTTP_200_OK)
        self.assertEqual(publish_rec.data['status'], 'published')

        # Test 6: Admin removes Delete permission -> direct DELETE API is blocked (403)
        self.client.force_authenticate(user=self.admin)
        self.client.post(
            f'/api/rbac/roles/{designer_role_id}/set_permissions/',
            {
                'permissions': [
                    'design_studio.view',
                    'design_studio.create',
                    'design_studio.edit',
                    'design_studio.upload',
                    'design_studio.publish',
                ],
            },
            format='json',
        )

        self.client.force_authenticate(user=self.member)
        del_res = self.client.delete(f'/api/rbac/workspace-records/{rec_id}/')
        self.assertEqual(del_res.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(WorkspaceRecord.objects.filter(pk=rec_id).exists())

        # Test 7: Introduce another role (Dormitory Reader) with its own dashboard
        self.client.force_authenticate(user=self.admin)
        dorm_role = self.client.post(
            '/api/rbac/roles/',
            {'name': 'Dormitory Reader', 'category': 'academic'},
            format='json',
        )
        self.assertEqual(dorm_role.status_code, status.HTTP_201_CREATED)
        dorm_dash = self.client.post(
            '/api/rbac/dashboards/',
            {
                'name': 'Dormitory Reader Portal',
                'role': dorm_role.data['id'],
                'is_default': True,
                'is_published': True,
            },
            format='json',
        )
        self.assertEqual(dorm_dash.status_code, status.HTTP_201_CREATED)

        # Verify audit logs recorded RBAC operations
        self.assertTrue(AuditLog.objects.filter(action='RBAC_ROLE_CREATED').exists())
        self.assertTrue(AuditLog.objects.filter(action='RBAC_DASHBOARD_LAYOUT_SAVED').exists())

    def test_8_system_roles_preserved_and_protected_from_deletion(self):
        self.client.force_authenticate(user=self.admin)
        for slug in ('admin', 'librarian', 'digital_officer', 'academic_staff', 'student', 'guest'):
            role = Role.objects.get(slug=slug)
            self.assertTrue(role.is_system)
            res = self.client.delete(f'/api/rbac/roles/{role.id}/')
            self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)

        # Existing librarian retains workspace permissions
        self.client.force_authenticate(user=self.librarian)
        ws = self.client.get('/api/rbac/me/workspace/')
        self.assertEqual(ws.status_code, status.HTTP_200_OK)
        self.assertIn('books.create', ws.data['permissions'])
        self.assertIn('borrowing.approve', ws.data['permissions'])
