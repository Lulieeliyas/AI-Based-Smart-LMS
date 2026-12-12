
from datetime import date
from rest_framework import serializers
from .models import BorrowRecord, BookWaitlist
from apps.books.models import Book
from apps.books.serializers import BookSerializer


class BorrowRecordSerializer(serializers.ModelSerializer):
    book = BookSerializer(read_only=True)
    book_details = serializers.SerializerMethodField()

    book_id = serializers.PrimaryKeyRelatedField(
        queryset=Book.objects.all(),
        source="book",
        write_only=True,
        required=True
    )

    username = serializers.CharField(
        source="user.username",
        read_only=True
    )

    return_confirmed_by_name = serializers.CharField(
        source="return_confirmed_by.username",
        read_only=True
    )

    user_details = serializers.SerializerMethodField()
    student_name = serializers.SerializerMethodField()
    student_id = serializers.SerializerMethodField()
    staff_name = serializers.SerializerMethodField()
    borrower_role = serializers.CharField(source="user.role", read_only=True)
    borrower_display_name = serializers.SerializerMethodField()
    borrow_date = serializers.DateField(source="issue_date", read_only=True)
    fine_amount = serializers.DecimalField(source="fine", max_digits=8, decimal_places=2, read_only=True)
    is_overdue = serializers.SerializerMethodField()

    class Meta:
        model = BorrowRecord
        fields = (
            "id",
            "user",
            "username",
            "user_details",
            "student_name",
            "student_id",
            "staff_name",
            "borrower_role",
            "borrower_display_name",
            "book",
            "book_details",
            "book_id",
            "issue_date",
            "borrow_date",
            "due_date",
            "return_date",
            "status",
            "fine",
            "fine_amount",
            "is_overdue",
            "return_requested_at",
            "inspected_at",
            "damage_status",
            "damage_notes",
            "damage_fine",
            "return_confirmed_by",
            "return_confirmed_by_name",
            "borrow_mode",
            "borrower_full_name",
            "borrower_id_number",
            "borrower_email",
            "borrower_phone",
            "book_code",
            "selfie_photo",
            "id_photo",
        )

        read_only_fields = (
            "id",
            "user",
            "username",
            "book",
            "book_details",
            "issue_date",
            "borrow_date",
            "due_date",
            "return_date",
            "status",
            "fine",
            "fine_amount",
            "is_overdue",
            "return_requested_at",
            "inspected_at",
            "damage_status",
            "damage_notes",
            "damage_fine",
            "return_confirmed_by",
            "return_confirmed_by_name",
            "borrow_mode",
        )

    def get_book_details(self, obj):
        if obj.book:
            return BookSerializer(obj.book, context=self.context).data
        return None

    def get_user_details(self, obj):
        if not obj.user:
            return None
        return {
            "id": obj.user.id,
            "username": obj.user.username,
            "first_name": obj.user.first_name,
            "last_name": obj.user.last_name,
            "email": obj.user.email,
            "role": obj.user.role,
            "student_id": getattr(obj.user, "student_id", ""),
            "department": getattr(obj.user, "department", ""),
        }

    def get_student_name(self, obj):
        if not obj.user:
            return ""
        full = obj.user.get_full_name()
        return full if full else obj.user.username

    def get_student_id(self, obj):
        return getattr(obj.user, "student_id", "") if obj.user else ""

    def get_staff_name(self, obj):
        if obj.user and obj.user.role == "academic_staff":
            full = obj.user.get_full_name()
            return full if full else obj.user.username
        return ""

    def get_borrower_display_name(self, obj):
        if not obj.user:
            return "Member"
        full = obj.user.get_full_name()
        return full if full else obj.user.username

    def get_is_overdue(self, obj):
        if obj.status == BorrowRecord.Status.OVERDUE:
            return True
        if obj.status == BorrowRecord.Status.ISSUED and obj.due_date and obj.due_date < date.today():
            return True
        return False


class BookWaitlistSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book.title", read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = BookWaitlist
        fields = (
            "id",
            "user",
            "username",
            "book",
            "book_title",
            "borrower_full_name",
            "borrower_id_number",
            "borrower_email",
            "borrower_phone",
            "status",
            "created_at",
            "fulfilled_at",
        )
