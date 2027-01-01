
from datetime import date
from decimal import Decimal
from rest_framework import serializers
from .models import BorrowRecord, BookWaitlist
from apps.books.models import Book
from apps.books.serializers import BookSerializer
from apps.fines.models import Fine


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
    issued_by_name = serializers.CharField(
        source="issued_by.username",
        read_only=True,
        default=None,
    )
    book_title = serializers.CharField(source="book.title", read_only=True)
    book_author = serializers.CharField(source="book.author", read_only=True)

    user_details = serializers.SerializerMethodField()
    student_name = serializers.SerializerMethodField()
    student_id = serializers.SerializerMethodField()
    staff_name = serializers.SerializerMethodField()
    borrower_role = serializers.CharField(source="user.role", read_only=True)
    borrower_display_name = serializers.SerializerMethodField()
    borrow_date = serializers.DateField(source="issue_date", read_only=True)
    fine_amount = serializers.DecimalField(source="fine", max_digits=8, decimal_places=2, read_only=True)
    outstanding_fine = serializers.SerializerMethodField()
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
            "book_title",
            "book_author",
            "issue_date",
            "borrow_date",
            "due_date",
            "return_date",
            "status",
            "fine",
            "fine_amount",
            "outstanding_fine",
            "is_overdue",
            "return_requested_at",
            "inspected_at",
            "damage_status",
            "damage_notes",
            "damage_fine",
            "issued_by",
            "issued_by_name",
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
            "phone": getattr(obj.user, "phone", "") or "",
            "role": obj.user.role,
            "student_id": getattr(obj.user, "student_id", ""),
            "department": getattr(obj.user, "department", ""),
        }

    def get_student_name(self, obj):
        if obj.borrower_full_name:
            return obj.borrower_full_name
        if not obj.user:
            return ""
        full = obj.user.get_full_name()
        return full if full else obj.user.username

    def get_student_id(self, obj):
        if obj.borrower_id_number:
            return obj.borrower_id_number
        return getattr(obj.user, "student_id", "") if obj.user else ""

    def get_staff_name(self, obj):
        if obj.user and obj.user.role == "academic_staff":
            full = obj.user.get_full_name()
            return full if full else obj.user.username
        return ""

    def get_borrower_display_name(self, obj):
        if obj.borrower_full_name:
            return obj.borrower_full_name
        if not obj.user:
            return "Member"
        full = obj.user.get_full_name()
        return full if full else obj.user.username

    def get_outstanding_fine(self, obj):
        open_fines = Fine.objects.filter(borrow_record=obj).exclude(
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED]
        )
        total = Decimal("0.00")
        has_rows = False
        for fine in open_fines:
            has_rows = True
            total += Decimal(str(fine.outstanding_balance or 0))
        if has_rows:
            return str(total.quantize(Decimal("0.01")))
        if obj.status != BorrowRecord.Status.RETURNED:
            fallback = Decimal(str(obj.fine or 0)) + Decimal(str(obj.damage_fine or 0))
            return str(fallback.quantize(Decimal("0.01")))
        return "0.00"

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
