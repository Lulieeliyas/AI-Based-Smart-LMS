import csv
import io
import os

from django.core.files.base import ContentFile
from django.http import FileResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import slugify

from rest_framework import generics, status
from rest_framework.parsers import JSONParser, FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.users.models import User
from apps.notifications.services import NotificationService

from .models import ReportSubmission
from .submission_serializers import ReportSubmissionSerializer


SUBMITTER_ROLES = {'student', 'academic_staff', 'digital_officer'}


def get_visible_submission(user, pk):
    queryset = ReportSubmission.objects.select_related(
        'submitted_by', 'reviewed_by', 'forwarded_by', 'received_by'
    )

    if user.role == 'librarian':
        return get_object_or_404(queryset, pk=pk)

    if user.role == 'admin':
        return get_object_or_404(
            queryset.filter(status__in=['forwarded', 'received']),
            pk=pk
        )

    if user.role in SUBMITTER_ROLES:
        return get_object_or_404(queryset.filter(submitted_by=user), pk=pk)

    return None


def notify_roles(roles, title, message, submission):
    recipients = User.objects.filter(
        role__in=roles,
        is_active=True
    ).exclude(id=submission.submitted_by_id if 'submitted_by' in roles else None)

    for recipient in recipients:
        NotificationService.create_notification(
            user=recipient,
            type='system',
            title=title,
            message=message,
            link=f'/reports?submission_id={submission.id}',
            data={
                'kind': 'report_submission',
                'submission_id': submission.id,
                'status': submission.status,
            }
        )


class ReportSubmissionListCreateView(generics.ListCreateAPIView):
    serializer_class = ReportSubmissionSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        user = self.request.user
        queryset = ReportSubmission.objects.select_related(
            'submitted_by', 'reviewed_by', 'forwarded_by', 'received_by'
        )

        if user.role == 'librarian':
            return queryset

        if user.role == 'admin':
            return queryset.filter(status__in=['forwarded', 'received'])

        if user.role in SUBMITTER_ROLES:
            return queryset.filter(submitted_by=user)

        return queryset.none()

    def create(self, request, *args, **kwargs):
        if request.user.role not in SUBMITTER_ROLES:
            return Response(
                {'detail': 'Only students, academic staff, and digital officers can submit reports.'},
                status=status.HTTP_403_FORBIDDEN
            )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        submission = serializer.save(submitted_by=request.user)

        librarians = User.objects.filter(
            role='librarian', is_active=True
        )
        for librarian in librarians:
            NotificationService.create_notification(
                user=librarian,
                type='system',
                title='New report submitted',
                message=f'{request.user.username} submitted a report: {submission.title}',
                link=f'/reports?submission_id={submission.id}',
                priority='high',
                data={
                    'kind': 'report_submission',
                    'submission_id': submission.id,
                    'status': submission.status,
                    'i18n': {
                        'key': 'report_submitted',
                        'params': {
                            'username': request.user.username,
                            'title': submission.title,
                        },
                    },
                }
            )

        return Response(
            self.get_serializer(submission).data,
            status=status.HTTP_201_CREATED
        )


class ReportSubmissionDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        submission = get_visible_submission(request.user, pk)
        if submission is None:
            return Response(
                {'detail': 'You do not have permission to view this report.'},
                status=status.HTTP_403_FORBIDDEN
            )
        return Response(
            ReportSubmissionSerializer(
                submission, context={'request': request}
            ).data
        )


class LibrarianReviewSubmissionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        if request.user.role != 'librarian':
            return Response(
                {'detail': 'Only librarians can review submitted reports.'},
                status=status.HTTP_403_FORBIDDEN
            )

        submission = get_object_or_404(ReportSubmission, pk=pk)

        if submission.status not in ['submitted', 'under_review', 'reviewed']:
            return Response(
                {'detail': 'This report can no longer be reviewed.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        notes = request.data.get('librarian_notes')
        new_status = request.data.get('status', 'reviewed')

        if new_status not in ['under_review', 'reviewed']:
            return Response(
                {'detail': 'Status must be under_review or reviewed.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if notes is not None:
            submission.librarian_notes = str(notes).strip()

        submission.status = new_status
        submission.reviewed_by = request.user

        if new_status == 'reviewed':
            submission.reviewed_at = timezone.now()

        submission.save()

        return Response(
            ReportSubmissionSerializer(
                submission, context={'request': request}
            ).data
        )


class LibrarianExportSubmissionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        if request.user.role != 'librarian':
            return Response(
                {'detail': 'Only librarians can export submitted reports.'},
                status=status.HTTP_403_FORBIDDEN
            )

        submission = get_object_or_404(ReportSubmission, pk=pk)

        if submission.status != 'reviewed':
            return Response(
                {'detail': 'Review the report before exporting it.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        export_format = request.data.get('format', 'csv').lower()
        if export_format not in ['csv', 'pdf']:
            return Response(
                {'detail': 'Export format must be csv or pdf.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        filename_base = slugify(submission.title) or f'report-{submission.pk}'

        rows = [
            ('Report ID', submission.pk),
            ('Title', submission.title),
            ('Category', submission.get_category_display()),
            ('Submitted By', submission.submitted_by.username),
            ('Submitter Role', submission.submitted_by.role),
            ('Submitted At', submission.submitted_at.isoformat()),
            ('Description', submission.description),
            ('Librarian Notes', submission.librarian_notes),
            ('Status', submission.get_status_display()),
            ('Reviewed By', request.user.username),
            ('Reviewed At', timezone.now().isoformat()),
        ]

        if export_format == 'csv':
            output = io.StringIO()
            writer = csv.writer(output)
            writer.writerow(['Field', 'Value'])
            writer.writerows(rows)
            content = output.getvalue().encode('utf-8-sig')
            filename = f'{filename_base}.csv'

        else:
            try:
                from reportlab.lib.pagesizes import letter
                from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table
                from reportlab.lib.styles import getSampleStyleSheet
                from reportlab.lib import colors
            except ImportError:
                return Response(
                    {'detail': 'PDF export is unavailable because reportlab is not installed. Choose CSV.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            buffer = io.BytesIO()
            document = SimpleDocTemplate(buffer, pagesize=letter)
            styles = getSampleStyleSheet()
            story = [
                Paragraph('Library Report Submission', styles['Title']),
                Spacer(1, 16),
            ]
            table_data = [['Field', 'Value']]
            for key, value in rows:
                safe_value = str(value).replace(
                    '&',
                    '&amp;').replace(
                    '<',
                    '&lt;').replace(
                    '>',
                    '&gt;')
                table_data.append([
                    Paragraph(str(key), styles['BodyText']),
                    Paragraph(safe_value, styles['BodyText'])
                ])
            table = Table(table_data, colWidths=[130, 380])
            table.setStyle([
                ('BACKGROUND', (0, 0), (-1, 0), colors.lightgrey),
                ('GRID', (0, 0), (-1, -1), 0.5, colors.grey),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('PADDING', (0, 0), (-1, -1), 6),
            ])
            story.append(table)
            document.build(story)
            content = buffer.getvalue()
            filename = f'{filename_base}.pdf'

        submission.exported_file.save(
            filename, ContentFile(content), save=False
        )
        submission.export_format = export_format
        submission.save(update_fields=[
            'exported_file', 'export_format', 'updated_at'
        ])

        return Response(
            ReportSubmissionSerializer(
                submission, context={'request': request}
            ).data
        )


class LibrarianForwardSubmissionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        if request.user.role != 'librarian':
            return Response(
                {'detail': 'Only librarians can forward reports to administrators.'},
                status=status.HTTP_403_FORBIDDEN
            )

        submission = get_object_or_404(ReportSubmission, pk=pk)

        if submission.status != 'reviewed':
            return Response(
                {'detail': 'Review the report before forwarding it.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not submission.exported_file:
            return Response(
                {'detail': 'Export this report before forwarding it to admin.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        submission.status = 'forwarded'
        submission.forwarded_by = request.user
        submission.forwarded_at = timezone.now()
        submission.save(update_fields=[
            'status', 'forwarded_by', 'forwarded_at', 'updated_at'
        ])

        admins = User.objects.filter(role='admin', is_active=True)
        for admin in admins:
            NotificationService.create_notification(
                user=admin,
                type='system',
                title='Report forwarded by librarian',
                message=(
                    f'{request.user.username} forwarded '
                    f'"{submission.title}" for administrator review.'
                ),
                link=f'/reports?submission_id={submission.id}',
                priority='high',
                data={
                    'kind': 'report_forwarded',
                    'submission_id': submission.id,
                    'status': submission.status,
                    'i18n': {
                        'key': 'report_forwarded',
                        'params': {
                            'username': request.user.username,
                            'title': submission.title,
                        },
                    },
                }
            )

        return Response(
            ReportSubmissionSerializer(
                submission, context={'request': request}
            ).data
        )


class ForwardedReportsListView(generics.ListAPIView):
    serializer_class = ReportSubmissionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        if self.request.user.role != 'admin':
            return ReportSubmission.objects.none()

        return ReportSubmission.objects.filter(
            status__in=['forwarded', 'received']
        ).select_related(
            'submitted_by', 'reviewed_by', 'forwarded_by', 'received_by'
        )


class AdminReceiveSubmissionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        if request.user.role != 'admin':
            return Response(
                {'detail': 'Only administrators can receive forwarded reports.'},
                status=status.HTTP_403_FORBIDDEN
            )

        submission = get_object_or_404(
            ReportSubmission.objects.filter(
                status__in=['forwarded', 'received']
            ),
            pk=pk
        )

        submission.status = 'received'
        submission.received_by = request.user
        submission.received_at = timezone.now()

        if 'admin_notes' in request.data:
            submission.admin_notes = str(request.data.get('admin_notes') or '').strip()

        submission.save()

        return Response(
            ReportSubmissionSerializer(
                submission, context={'request': request}
            ).data
        )


class ReportSubmissionFileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk, file_type):
        submission = get_visible_submission(request.user, pk)

        if submission is None:
            return Response(
                {'detail': 'You do not have permission to access this report.'},
                status=status.HTTP_403_FORBIDDEN
            )

        if file_type == 'attachment':
            if request.user.role not in ['librarian',
                                         'admin'] and submission.submitted_by_id != request.user.id:
                return Response(
                    {'detail': 'You cannot access this attachment.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            file_field = submission.attachment
        elif file_type == 'export':
            if request.user.role not in ['librarian', 'admin']:
                return Response(
                    {'detail': 'Only librarians and administrators can access exported reports.'},
                    status=status.HTTP_403_FORBIDDEN
                )
            file_field = submission.exported_file
        else:
            return Response(
                {'detail': 'Unknown file type.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not file_field:
            return Response(
                {'detail': 'File not found.'},
                status=status.HTTP_404_NOT_FOUND
            )

        filename = os.path.basename(file_field.name)
        content_type = 'application/pdf' if filename.lower().endswith('.pdf') else 'application/octet-stream'

        return FileResponse(
            file_field.open('rb'),
            as_attachment=True,
            filename=filename,
            content_type=content_type
        )
