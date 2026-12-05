import tempfile

from django.test import override_settings
from django.urls import reverse
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.models import User
from apps.notifications.models import Notification
from apps.reports.models import ReportSubmission


class ReportSubmissionWorkflowTests(APITestCase):

    def setUp(self):
        self.media_dir = tempfile.TemporaryDirectory()
        media_override = override_settings(MEDIA_ROOT=self.media_dir.name)
        media_override.enable()
        self.addCleanup(media_override.disable)
        self.addCleanup(self.media_dir.cleanup)

        self.student = self.create_user('student_one', 'student')
        self.student_two = self.create_user('student_two', 'student')
        self.academic_staff = self.create_user('academic_one', 'academic_staff')
        self.digital_officer = self.create_user('digital_one', 'digital_officer')
        self.librarian = self.create_user('librarian_one', 'librarian')
        self.admin = self.create_user('admin_one', 'admin')
        self.guest = self.create_user('guest_one', 'guest')

    def create_user(self, username, role):
        return User.objects.create_user(
            username=username,
            email=f'{username}@example.com',
            password='TestPassword123!',
            role=role,
            is_active=True,
            is_email_verified=True,
        )

    def submit_report(self, user, title='Test report', **extra):
        self.client.force_authenticate(user=user)
        payload = {
            'title': title,
            'category': 'general',
            'description': 'This is a report submitted for testing.',
        }
        payload.update(extra)
        return self.client.post(
            reverse('report-submission-list'),
            payload,
            format='multipart' if 'attachment' in payload else 'json',
        )

    @staticmethod
    def response_items(response):
        data = response.data
        if isinstance(data, dict) and 'results' in data:
            return data['results']
        return data

    def test_student_academic_staff_and_digital_officer_can_submit(self):
        submitters = [
            self.student,
            self.academic_staff,
            self.digital_officer,
        ]

        for user in submitters:
            with self.subTest(role=user.role):
                response = self.submit_report(
                    user,
                    title=f'{user.role} report',
                )

                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(
                    str(response.data['submitted_by']),
                    str(user.pk),
                )
                self.assertEqual(response.data['status'], 'submitted')

                submission = ReportSubmission.objects.get(
                    title=f'{user.role} report'
                )
                self.assertEqual(submission.submitted_by, user)

        self.assertEqual(ReportSubmission.objects.count(), 3)

        # Each new submission should notify active librarians.
        self.assertEqual(
            Notification.objects.filter(
                user=self.librarian,
                title='New report submitted',
            ).count(),
            3,
        )

    def test_submitters_can_only_list_and_view_their_own_reports(self):
        first = self.submit_report(self.student, title='Student one report')
        second = self.submit_report(self.student_two, title='Student two report')

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)

        first_id = first.data['id']
        second_id = second.data['id']

        self.client.force_authenticate(user=self.student)

        response = self.client.get(reverse('report-submission-list'))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        items = self.response_items(response)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]['id'], first_id)

        own_detail = self.client.get(
            reverse('report-submission-detail', kwargs={'pk': first_id})
        )
        self.assertEqual(own_detail.status_code, status.HTTP_200_OK)

        other_detail = self.client.get(
            reverse('report-submission-detail', kwargs={'pk': second_id})
        )
        self.assertEqual(other_detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_guest_and_librarian_cannot_submit_reports(self):
        guest_response = self.submit_report(
            self.guest,
            title='Guest report',
        )
        self.assertEqual(
            guest_response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        librarian_response = self.submit_report(
            self.librarian,
            title='Librarian report',
        )
        self.assertEqual(
            librarian_response.status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.assertEqual(ReportSubmission.objects.count(), 0)

    def test_librarian_can_review_export_and_forward_to_admin(self):
        created = self.submit_report(
            self.student,
            title='Borrowing problem',
            category='borrowing',
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        submission_id = created.data['id']

        # Admin must not see a report before it is forwarded.
        self.client.force_authenticate(user=self.admin)

        admin_list_before = self.client.get(reverse('forwarded-report-list'))
        self.assertEqual(admin_list_before.status_code, status.HTTP_200_OK)
        self.assertEqual(len(self.response_items(admin_list_before)), 0)

        admin_detail_before = self.client.get(
            reverse(
                'report-submission-detail',
                kwargs={'pk': submission_id},
            )
        )
        self.assertEqual(
            admin_detail_before.status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.client.force_authenticate(user=self.librarian)

        # Librarian can see the submitted report.
        librarian_list = self.client.get(reverse('report-submission-list'))
        self.assertEqual(librarian_list.status_code, status.HTTP_200_OK)

        librarian_items = self.response_items(librarian_list)
        self.assertTrue(
            any(item['id'] == submission_id for item in librarian_items)
        )

        # Exporting before review must fail.
        export_url = reverse(
            'report-submission-export',
            kwargs={'pk': submission_id},
        )
        premature_export = self.client.post(
            export_url,
            {'format': 'csv'},
            format='json',
        )
        self.assertEqual(
            premature_export.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Forwarding before review must fail.
        forward_url = reverse(
            'report-submission-forward',
            kwargs={'pk': submission_id},
        )
        premature_forward = self.client.post(forward_url, {}, format='json')
        self.assertEqual(
            premature_forward.status_code,
            status.HTTP_400_BAD_REQUEST,
        )

        # Review the report.
        review_url = reverse(
            'report-submission-review',
            kwargs={'pk': submission_id},
        )
        review_response = self.client.post(
            review_url,
            {
                'status': 'reviewed',
                'librarian_notes': 'Reviewed and ready for administration.',
            },
            format='json',
        )
        self.assertEqual(review_response.status_code, status.HTTP_200_OK)
        self.assertEqual(review_response.data['status'], 'reviewed')

        # Export as CSV.
        export_response = self.client.post(
            export_url,
            {'format': 'csv'},
            format='json',
        )
        self.assertEqual(export_response.status_code, status.HTTP_200_OK)
        self.assertEqual(export_response.data['export_format'], 'csv')

        exported_url = export_response.data['exported_file_url']
        self.assertIn(
            f'/api/reports/submissions/{submission_id}/files/export/',
            exported_url,
        )

        # Forwarding is now allowed.
        forward_response = self.client.post(
            forward_url,
            {},
            format='json',
        )
        self.assertEqual(forward_response.status_code, status.HTTP_200_OK)
        self.assertEqual(forward_response.data['status'], 'forwarded')
        self.assertEqual(
            str(forward_response.data['forwarded_by']),
            str(self.librarian.pk),
        )

        # Admin receives a notification.
        self.assertTrue(
            Notification.objects.filter(
                user=self.admin,
                title='Report forwarded by librarian',
            ).exists()
        )

        # Admin can now see the forwarded report.
        self.client.force_authenticate(user=self.admin)

        admin_list_after = self.client.get(reverse('forwarded-report-list'))
        self.assertEqual(admin_list_after.status_code, status.HTTP_200_OK)

        admin_items = self.response_items(admin_list_after)
        self.assertTrue(
            any(item['id'] == submission_id for item in admin_items)
        )

        # Admin can download the exported report through the protected URL.
        download_response = self.client.get(
            reverse(
                'report-submission-file',
                kwargs={
                    'pk': submission_id,
                    'file_type': 'export',
                },
            )
        )
        self.assertEqual(download_response.status_code, status.HTTP_200_OK)
        download_response.close()

        # Admin records receipt.
        receive_response = self.client.post(
            reverse(
                'forwarded-report-receive',
                kwargs={'pk': submission_id},
            ),
            {'admin_notes': 'Received and recorded.'},
            format='json',
        )
        self.assertEqual(receive_response.status_code, status.HTTP_200_OK)
        self.assertEqual(receive_response.data['status'], 'received')
        self.assertEqual(
            str(receive_response.data['received_by']),
            str(self.admin.pk),
        )

        submission = ReportSubmission.objects.get(pk=submission_id)
        self.assertEqual(submission.admin_notes, 'Received and recorded.')
        self.assertEqual(submission.received_by, self.admin)

    def test_attachment_download_is_permission_protected(self):
        attachment = SimpleUploadedFile(
            'evidence.txt',
            b'Test report attachment content.',
            content_type='text/plain',
        )

        response = self.submit_report(
            self.student,
            title='Report with attachment',
            attachment=attachment,
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        submission_id = response.data['id']

        # The response should provide the protected API URL, not a media URL.
        attachment_url = response.data['attachment_url']
        self.assertIn(
            f'/api/reports/submissions/{submission_id}/files/attachment/',
            attachment_url,
        )
        self.assertNotIn('/media/', attachment_url)

        download_url = reverse(
            'report-submission-file',
            kwargs={
                'pk': submission_id,
                'file_type': 'attachment',
            },
        )

        # Owner can download.
        self.client.force_authenticate(user=self.student)
        owner_response = self.client.get(download_url)
        self.assertEqual(owner_response.status_code, status.HTTP_200_OK)
        owner_response.close()

        # Another student cannot download it.
        self.client.force_authenticate(user=self.student_two)
        other_response = self.client.get(download_url)
        self.assertEqual(other_response.status_code, status.HTTP_404_NOT_FOUND)

        # Librarian can download it.
        self.client.force_authenticate(user=self.librarian)
        librarian_response = self.client.get(download_url)
        self.assertEqual(
            librarian_response.status_code,
            status.HTTP_200_OK,
        )
        librarian_response.close()

        # Admin cannot download an attachment before forwarding.
        self.client.force_authenticate(user=self.admin)
        admin_response = self.client.get(download_url)
        self.assertEqual(admin_response.status_code, status.HTTP_404_NOT_FOUND)
