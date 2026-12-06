from rest_framework import serializers
from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    link = serializers.SerializerMethodField()
    priority = serializers.SerializerMethodField()
    category = serializers.SerializerMethodField()
    i18n = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            'id',
            'user',
            'type',
            'title',
            'message',
            'is_read',
            'link',
            'priority',
            'category',
            'data',
            'i18n',
            'read_at',
            'created_at',
        ]
        read_only_fields = ['id', 'user', 'created_at', 'read_at']

    def get_link(self, obj):
        return obj.resolve_link()

    def get_priority(self, obj):
        return obj.resolve_priority()

    def get_category(self, obj):
        return obj.resolve_category()

    def get_i18n(self, obj):
        if isinstance(obj.data, dict) and isinstance(obj.data.get('i18n'), dict):
            return obj.data['i18n']
        return None


class NotificationMarkReadSerializer(serializers.Serializer):
    notification_ids = serializers.ListField(
        child=serializers.IntegerField(),
        required=False,
    )


class NotificationBulkActionSerializer(serializers.Serializer):
    ACTION_CHOICES = (
        ('mark_read', 'Mark Read'),
        ('mark_unread', 'Mark Unread'),
        ('delete', 'Delete'),
    )
    action = serializers.ChoiceField(choices=ACTION_CHOICES)
    notification_ids = serializers.ListField(
        child=serializers.IntegerField(),
        allow_empty=False,
    )
