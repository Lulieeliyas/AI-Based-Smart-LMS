from django.db.models import Q
from django.utils import timezone

from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.response import Response

from .models import BorrowRecord
from .serializers import BorrowRecordSerializer
from .services import (
    issue_book,
    approve_borrow,
    reject_borrow,
    request_return,
    inspect_return,
    verify_fine_payment,
    finalize_return,
)


class IsLibrarianOrAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role in (
                "librarian",
                "admin",
                "digital_officer",
            )
        )


class BorrowViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = BorrowRecordSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user

        queryset = BorrowRecord.objects.select_related(
            "user",
            "book",
            "book__category",
            "return_confirmed_by",
        )

        if user.role == "librarian":
            return queryset

        return queryset.filter(user=user)

    def staff_only(self, request):
        if request.user.role not in (
            "librarian",
            "admin",
            "digital_officer",
        ):
            return Response(
                {"detail": "You do not have permission to access all borrowing records."},
                status=403,
            )

        return None

    # CHECK BORROWING ELIGIBILITY

    @action(detail=False, methods=["get"], url_path="can-borrow")
    def can_borrow(self, request):
        user = request.user
        approved = user.is_approved_member()
        within_limit = user.can_borrow()

        return Response({
            "can_borrow": approved and within_limit,
            "is_approved_member": approved,
            "active_borrowings_count": user.get_active_borrowings_count(),
            "max_books_allowed": user.max_books_allowed,
            "message": (
                "You are eligible to borrow books."
                if approved and within_limit
                else "Your account is not currently eligible to borrow."
            ),
        })

    # STUDENT: SUBMIT BORROWING REQUEST

    @action(detail=False, methods=["post"], url_path="issue")
    def issue(self, request):
        book_id = request.data.get("book_id")

        if book_id is None:
            return Response({"detail": "book_id is required."}, status=400)

        try:
            record = issue_book(request.user, int(book_id))
        except (ValueError, TypeError) as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data, status=201)

    # LIBRARIAN: PENDING BORROW REQUESTS

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="pending-requests",
    )
    def pending_requests(self, request):
        queryset = self.get_queryset().filter(
            status=BorrowRecord.Status.PENDING
        ).order_by("issue_date")

        return Response(self.get_serializer(queryset, many=True).data)

    # LIBRARIAN: APPROVE REQUEST

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="approve",
    )
    def approve_request(self, request, pk=None):
        record = self.get_object()

        try:
            record = approve_borrow(record.pk, request.user)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data)

    # LIBRARIAN: REJECT REQUEST

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="reject",
    )
    def reject_request(self, request, pk=None):
        record = self.get_object()

        try:
            record = reject_borrow(record.pk, request.user)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data)

    # STUDENT: REQUEST BOOK RETURN

    @action(detail=True, methods=["post"], url_path="return")
    def return_book(self, request, pk=None):
        try:
            record = request_return(request.user, int(pk))
        except (ValueError, TypeError) as exc:
            return Response({"detail": str(exc)}, status=400)
        except BorrowRecord.DoesNotExist:
            return Response({"detail": "Borrowing record not found."}, status=404)

        return Response(self.get_serializer(record).data)

    # LIBRARIAN: RETURN REQUESTS

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="return-requests",
    )
    def return_requests(self, request):
        queryset = self.get_queryset().filter(
            status=BorrowRecord.Status.RETURN_REQUESTED
        )

        return Response(self.get_serializer(queryset, many=True).data)

    # LIBRARIAN: INSPECT RETURN

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="inspect-return",
    )
    def inspect_return_action(self, request, pk=None):
        record = self.get_object()

        try:
            record = inspect_return(
                record.pk,
                request.user,
                request.data.get("damage_status", "none"),
                request.data.get("damage_notes", ""),
                request.data.get("damage_fine", "0"),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data)

    # LIBRARIAN: VERIFY FINE PAYMENT

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="verify-payment",
    )
    def verify_payment_action(self, request, pk=None):
        record = self.get_object()

        try:
            record = verify_fine_payment(
                record.pk,
                request.user,
                request.data.get("tx_ref")
                or request.data.get("transaction_reference", ""),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data)

    # LIBRARIAN: FINALIZE RETURN

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="finalize-return",
    )
    def finalize_return_action(self, request, pk=None):
        record = self.get_object()

        try:
            record = finalize_return(record.pk, request.user)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data)

    # ALL BORROWING RECORDS

    @action(detail=False, methods=["get"], url_path="all")
    def all_borrowings(self, request):
        denied = self.staff_only(request)
        if denied:
            return denied

        return Response(
            self.get_serializer(self.get_queryset(), many=True).data
        )

    # ACTIVE BORROWINGS

    @action(detail=False, methods=["get"], url_path="active")
    def active_borrowings(self, request):
        denied = self.staff_only(request)
        if denied:
            return denied

        queryset = self.get_queryset().filter(
            status__in=[
                BorrowRecord.Status.ISSUED,
                BorrowRecord.Status.OVERDUE,
            ]
        )

        return Response(self.get_serializer(queryset, many=True).data)

    # OVERDUE BORROWINGS

    @action(detail=False, methods=["get"], url_path="overdue")
    def overdue_borrowings(self, request):
        denied = self.staff_only(request)
        if denied:
            return denied

        today = timezone.localdate()

        queryset = self.get_queryset().filter(
            Q(status=BorrowRecord.Status.OVERDUE)
            | Q(status=BorrowRecord.Status.ISSUED, due_date__lt=today)
        )

        return Response(self.get_serializer(queryset, many=True).data)

    # BORROWING STATISTICS

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="statistics",
    )
    def statistics(self, request):
        queryset = self.get_queryset()
        today = timezone.localdate()

        return Response({
            "total_borrowings": queryset.count(),
            "pending_requests": queryset.filter(
                status=BorrowRecord.Status.PENDING
            ).count(),
            "active_borrowings": queryset.filter(
                status__in=[
                    BorrowRecord.Status.ISSUED,
                    BorrowRecord.Status.OVERDUE,
                ]
            ).count(),
            "overdue_borrowings": queryset.filter(
                Q(status=BorrowRecord.Status.OVERDUE)
                | Q(status=BorrowRecord.Status.ISSUED, due_date__lt=today)
            ).count(),
            "returned_borrowings": queryset.filter(
                status=BorrowRecord.Status.RETURNED
            ).count(),
            "return_requests": queryset.filter(
                status=BorrowRecord.Status.RETURN_REQUESTED
            ).count(),
            "student_borrowings": queryset.filter(
                user__role="student"
            ).count(),
            "staff_borrowings": queryset.filter(
                user__role="academic_staff"
            ).count(),
            "recent_borrowings": queryset.filter(
                issue_date__gte=today.replace(day=1)
            ).count(),
        })

    # PERSONAL BORROWING STATISTICS

    @action(detail=False, methods=["get"], url_path="my-statistics")
    def my_statistics(self, request):
        records = BorrowRecord.objects.filter(user=request.user)
        today = timezone.localdate()

        return Response({
            "total_borrowings": records.count(),
            "active_borrowings": records.filter(
                status__in=[
                    BorrowRecord.Status.ISSUED,
                    BorrowRecord.Status.OVERDUE,
                ]
            ).count(),
            "overdue_borrowings": records.filter(
                Q(status=BorrowRecord.Status.OVERDUE)
                | Q(status=BorrowRecord.Status.ISSUED, due_date__lt=today)
            ).count(),
            "returned_borrowings": records.filter(
                status=BorrowRecord.Status.RETURNED
            ).count(),
        })
