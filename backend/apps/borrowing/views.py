from datetime import date
from django.utils import timezone
from django.db.models import Q, Sum, Count
from django.db.models.functions import TruncMonth
from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.response import Response
from django.contrib.auth import get_user_model

from .models import BorrowRecord
from .serializers import BorrowRecordSerializer
from .services import (
    issue_book, approve_borrow, reject_borrow, request_return,
    inspect_return, verify_fine_payment, finalize_return,
    librarian_direct_issue, renew_borrowing,
)
from apps.fines.models import Fine, FinePayment
from apps.users.permissions import user_has_module_access

User = get_user_model()


class IsLibrarianOrAdmin(permissions.BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if getattr(user, "role", None) in ("admin", "digital_officer") or user.is_superuser:
            return True
        return user_has_module_access(user, "circulation") or user_has_module_access(user, "overdue_fines")


class BorrowViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = BorrowRecordSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        qs = BorrowRecord.objects.select_related(
            "user",
            "book",
            "book__category",
            "issued_by",
            "return_confirmed_by",
        )

        # Unrestricted librarians (or non-admin external staff assigned
        # circulation/overdue_fines modules) can access all borrowing records.
        # Plain admins and digital officers only access their own records here.
        if user.role == "librarian" and (
            user_has_module_access(user, "circulation")
            or user_has_module_access(user, "overdue_fines")
        ):
            return qs

        from apps.users.models import ExternalDashboardMember
        if (
            user.role not in ("admin", "digital_officer")
            and not user.is_superuser
            and ExternalDashboardMember.objects.filter(user=user).exists()
            and (
                user_has_module_access(user, "circulation")
                or user_has_module_access(user, "overdue_fines")
            )
        ):
            return qs

        return qs.filter(user=user)

    def staff_only(self, request):
        if request.user.role not in ("librarian", "admin", "digital_officer"):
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

    @action(detail=False, methods=["get"], url_path="my-statistics")
    def my_statistics(self, request):
        qs = BorrowRecord.objects.filter(user=request.user)
        today = date.today()
        return Response({
            "total": qs.count(),
            "active": qs.filter(status__in=[
                BorrowRecord.Status.ISSUED,
                BorrowRecord.Status.OVERDUE,
            ]).count(),
            "pending": qs.filter(status=BorrowRecord.Status.PENDING).count(),
            "returned": qs.filter(status=BorrowRecord.Status.RETURNED).count(),
            "overdue": qs.filter(
                Q(status=BorrowRecord.Status.OVERDUE)
                | Q(status=BorrowRecord.Status.ISSUED, due_date__lt=today)
            ).count(),
            "total_fines": str(
                qs.aggregate(s=Sum("fine"))["s"] or 0
            ),
        })

    @action(detail=False, methods=["post"], url_path="issue")
    def issue(self, request):
        book_id = request.data.get("book_id")
        user_id = request.data.get("user_id")
        direct_issue = request.data.get("direct_issue", False)
        due_date = request.data.get("due_date")
        due_days = request.data.get("due_days")

        if book_id is None:
            return Response({"detail": "book_id is required."}, status=400)

        is_staff = request.user.role in ("librarian", "admin", "digital_officer")
        try:
            if is_staff and (user_id or direct_issue):
                target_user = request.user
                if user_id:
                    try:
                        target_user = User.objects.get(id=int(user_id))
                    except User.DoesNotExist:
                        return Response({"detail": "Selected member was not found."}, status=404)
                record = librarian_direct_issue(
                    librarian=request.user,
                    target_user=target_user,
                    book_id=int(book_id),
                    custom_due_date=due_date,
                    due_days=due_days,
                )
            else:
                record = issue_book(request.user, int(book_id))
        except (ValueError, TypeError) as exc:
            return Response({"detail": str(exc)}, status=400)

        return Response(self.get_serializer(record).data, status=201)

    @action(detail=False, methods=["post"], permission_classes=[IsLibrarianOrAdmin],
            url_path="direct-issue")
    def direct_issue(self, request):
        book_id = request.data.get("book_id")
        user_id = request.data.get("user_id")
        due_date = request.data.get("due_date")
        due_days = request.data.get("due_days")
        if not book_id or not user_id:
            return Response({"detail": "book_id and user_id are required."}, status=400)
        try:
            target_user = User.objects.get(id=int(user_id))
        except User.DoesNotExist:
            return Response({"detail": "Selected member was not found."}, status=404)
        try:
            record = librarian_direct_issue(
                librarian=request.user,
                target_user=target_user,
                book_id=int(book_id),
                custom_due_date=due_date,
                due_days=due_days,
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(self.get_serializer(record).data, status=201)

    @action(detail=True, methods=["post"], url_path="renew")
    def renew(self, request, pk=None):
        extra_days = request.data.get("days", 14)
        try:
            record = renew_borrowing(pk, request.user, extra_days=extra_days)
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(self.get_serializer(record).data)

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin],
            url_path="pending-requests")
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
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        open_fine = Fine.objects.filter(borrow_record=record).exclude(
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED]
        ).first()
        payload = dict(self.get_serializer(record).data)
        payload["fine_required"] = open_fine is not None
        payload["fine_id"] = open_fine.pk if open_fine else None
        payload["fine_amount"] = str(open_fine.outstanding_balance) if open_fine else "0.00"
        return Response(payload)

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin],
            url_path="return-requests")
    def return_requests(self, request):
        queryset = self.get_queryset().filter(
            status=BorrowRecord.Status.RETURN_REQUESTED
        )
        return Response(self.get_serializer(queryset, many=True).data)

    # -----------------------------------------
    # LIBRARIAN: INSPECT RETURNED BOOK
    # -----------------------------------------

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

    # -----------------------------------------
    # LIBRARIAN: VERIFY FINE PAYMENT
    # -----------------------------------------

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

    # -----------------------------------------
    # LIBRARIAN: BORROWING STATISTICS
    # -----------------------------------------

    @action(
        detail=False,
        methods=["get"],
        permission_classes=[IsLibrarianOrAdmin],
        url_path="statistics",
    )
    def statistics(self, request):
        qs = self.get_queryset()
        today = timezone.localdate()
        return Response({
            "total_borrowings": qs.count(),
            "pending_requests": qs.filter(status=BorrowRecord.Status.PENDING).count(),
            "active_borrowings": qs.filter(status__in=[
                BorrowRecord.Status.ISSUED,
                BorrowRecord.Status.OVERDUE,
            ]).count(),
            "overdue_borrowings": qs.filter(
                Q(status=BorrowRecord.Status.OVERDUE)
                | Q(status=BorrowRecord.Status.ISSUED, due_date__lt=today)
            ).count(),
            "returned_borrowings": qs.filter(status=BorrowRecord.Status.RETURNED).count(),
            "return_requests": qs.filter(status=BorrowRecord.Status.RETURN_REQUESTED).count(),
            "student_borrowings": qs.filter(user__role="student").count(),
            "staff_borrowings": qs.filter(user__role="academic_staff").count(),
            "recent_borrowings": qs.filter(issue_date__gte=today.replace(day=1)).count(),
            "damaged_books": qs.filter(damage_status__in=["minor", "moderate", "severe"]).count(),
            "lost_books": qs.filter(damage_status="lost").count(),
        })

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin])
    def all(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin])
    def active(self, request):
        qs = self.get_queryset().filter(status__in=[
            BorrowRecord.Status.ISSUED, BorrowRecord.Status.OVERDUE,
        ])
        return Response(self.get_serializer(qs, many=True).data)

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin])
    def overdue(self, request):
        qs = self.get_queryset().filter(
            Q(status=BorrowRecord.Status.OVERDUE)
            | Q(status=BorrowRecord.Status.ISSUED, due_date__lt=date.today())
        )
        return Response(self.get_serializer(qs, many=True).data)

    # ---------- NEW: Reports for admin ----------
    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin],
            url_path="reports")
    def reports(self, request):
        """Generate a summary report librarians can send to admin."""
        today = date.today()
        start = request.query_params.get("start")
        end = request.query_params.get("end")
        qs = BorrowRecord.objects.all()
        if start:
            qs = qs.filter(issue_date__gte=start)
        if end:
            qs = qs.filter(issue_date__lte=end)

        fines_qs = Fine.objects.all()
        if start:
            fines_qs = fines_qs.filter(created_at__date__gte=start)
        if end:
            fines_qs = fines_qs.filter(created_at__date__lte=end)

        monthly = (
            qs.annotate(month=TruncMonth("issue_date"))
              .values("month")
              .annotate(count=Count("id"))
              .order_by("month")
        )

        return Response({
            "period": {"start": start, "end": end},
            "generated_at": today.isoformat(),
            "borrowing": {
                "total": qs.count(),
                "issued": qs.filter(status=BorrowRecord.Status.ISSUED).count(),
                "returned": qs.filter(status=BorrowRecord.Status.RETURNED).count(),
                "overdue": qs.filter(status=BorrowRecord.Status.OVERDUE).count(),
                "rejected": qs.filter(status=BorrowRecord.Status.REJECTED).count(),
                "lost": qs.filter(damage_status="lost").count(),
                "damaged": qs.filter(damage_status__in=["minor","moderate","severe"]).count(),
            },
            "fines": {
                "total_amount": str(fines_qs.aggregate(s=Sum("amount"))["s"] or 0),
                "paid_amount": str(fines_qs.filter(status=Fine.Status.PAID).aggregate(s=Sum("amount"))["s"] or 0),
                "outstanding": str(
                    fines_qs.exclude(status__in=[Fine.Status.PAID, Fine.Status.WAIVED])
                             .aggregate(s=Sum("amount"))["s"] or 0
                ),
                "waived": fines_qs.filter(status=Fine.Status.WAIVED).count(),
            },
            "monthly_trend": [
                {"month": m["month"].isoformat() if m["month"] else None, "count": m["count"]}
                for m in monthly
            ],
        })

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin],
            url_path="receipt/(?P<record_id>[^/.]+)")
    def receipt(self, request, record_id=None):
        """Return structured receipt data for a borrowing record."""
        try:
            record = BorrowRecord.objects.select_related("user", "book").get(pk=record_id)
        except BorrowRecord.DoesNotExist:
            return Response({"detail": "Record not found."}, status=404)

        payments = FinePayment.objects.filter(
            fine__borrow_record=record
        ).values(
            "id", "amount", "currency", "provider", "tx_ref",
            "status", "verified_at", "created_at",
        )

        return Response({
            "receipt_id": f"BR-{record.id:06d}",
            "issued_to": {
                "username": record.user.username,
                "name": record.user.get_full_name() or record.user.username,
                "student_id": getattr(record.user, "student_id", ""),
            },
            "book": {
                "id": record.book.id,
                "title": record.book.title,
                "author": record.book.author,
                "isbn": record.book.isbn,
            },
            "issue_date": record.issue_date,
            "due_date": record.due_date,
            "return_date": record.return_date,
            "status": record.status,
            "overdue_fine": str(record.fine),
            "damage_status": record.damage_status,
            "damage_fine": str(record.damage_fine),
            "confirmed_by": (
                record.return_confirmed_by.username
                if record.return_confirmed_by else None
            ),
            "payments": list(payments),
        })