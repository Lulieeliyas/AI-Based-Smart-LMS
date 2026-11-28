from rest_framework import serializers
from django.urls import reverse
from .models import ReportSubmission


ALLOWED_ATTACHMENT_EXTENSIONS = {
    '.pdf', '.doc', '.docx', '.xls', '.xlsx',
    '.csv', '.txt', '.jpg', '.jpeg', '.png'
}
MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024


class ReportSubmissionSerializer(serializers.ModelSerializer):
    submitted_by_name = serializers.CharField(
        source='submitted_by.username', read_only=True
    )
    submitted_by_role = serializers.CharField(
        source='submitted_by.role', read_only=True
    )
    reviewed_by_name = serializers.CharField(
        source='reviewed_by.username', read_only=True
    )
    forwarded_by_name = serializers.CharField(
        source='forwarded_by.username', read_only=True
    )
    received_by_name = serializers.CharField(
        source='received_by.username', read_only=True
    )
    attachment = serializers.FileField(
        write_only=True, required=False, allow_null=True
    )
    exported_file = serializers.SerializerMethodField()
    attachment_url = serializers.SerializerMethodField()
    exported_file_url = serializers.SerializerMethodField()

    class Meta:
        model = ReportSubmission
        fields = [
            'id', 'title', 'category', 'description',
            'attachment', 'attachment_url',
            'submitted_by', 'submitted_by_name', 'submitted_by_role',
            'status', 'librarian_notes',
            'reviewed_by', 'reviewed_by_name', 'reviewed_at',
            'exported_file', 'exported_file_url', 'export_format',
            'forwarded_by', 'forwarded_by_name', 'forwarded_at',
            'admin_notes', 'received_by', 'received_by_name',
            'received_at', 'submitted_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'submitted_by', 'status', 'librarian_notes',
            'reviewed_by', 'reviewed_at', 'exported_file',
            'export_format', 'forwarded_by', 'forwarded_at',
            'admin_notes', 'received_by', 'received_at',
            'submitted_at', 'updated_at',
        ]

    def validate_attachment(self, value):
        if not value:
            return value

        import os
        extension = os.path.splitext(value.name)[1].lower()

        if extension not in ALLOWED_ATTACHMENT_EXTENSIONS:
            raise serializers.ValidationError(
                'Unsupported attachment type. Allowed: PDF, Word, Excel, CSV, TXT, JPG and PNG.'
            )

        if value.size > MAX_ATTACHMENT_SIZE:
            raise serializers.ValidationError(
                'Attachment must not exceed 10 MB.'
            )

        return value

    def _protected_file_url(self, obj, file_type):
        request = self.context.get('request')
        path = reverse(
            'report-submission-file',
            kwargs={'pk': obj.pk, 'file_type': file_type},
        )
        return request.build_absolute_uri(path) if request else path

    def get_attachment_url(self, obj):
        if not obj.attachment:
            return None
        return self._protected_file_url(obj, 'attachment')

    def get_exported_file(self, obj):
        if not obj.exported_file:
            return None
        return self._protected_file_url(obj, 'export')

    def get_exported_file_url(self, obj):
        if not obj.exported_file:
            return None
        return self._protected_file_url(obj, 'export')
