from datetime import date
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.utils import timezone
from django.utils.crypto import get_random_string
from django.db.models import Q, Sum, Count
from django.db.models.functions import TruncMonth
from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from django.contrib.auth import get_user_model

from .models import BorrowRecord, BookWaitlist
from .serializers import BorrowRecordSerializer, BookWaitlistSerializer
from .services import (
    issue_book, online_borrow_book, approve_borrow, reject_borrow, request_return,
    inspect_return, verify_fine_payment, finalize_return,
    librarian_direct_issue, renew_borrowing, mark_overdue_records, _user_has_active_borrow,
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
    parser_classes = [MultiPartParser, FormParser, JSONParser]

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
        has_active = _user_has_active_borrow(user)
        eligible = approved and not has_active
        return Response({
            "can_borrow": eligible,
            "is_approved_member": approved,
            "has_active_borrow": has_active,
            "active_borrowings_count": user.get_active_borrowings_count(),
            "max_books_allowed": 1,
            "message": (
                "You are eligible to borrow a book."
                if eligible
                else (
                    "You already have an active borrowed book. Return it before borrowing another."
                    if has_active
                    else "Your account is not currently eligible to borrow."
                )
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
        issue_date = request.data.get("issue_date")

        if book_id is None:
            return Response({"detail": "book_id is required."}, status=400)

        is_staff = request.user.role in ("librarian", "admin", "digital_officer")
        try:
            if is_staff and (user_id or direct_issue):
                target_user = self._resolve_physical_borrower(request)
                record = librarian_direct_issue(
                    librarian=request.user,
                    target_user=target_user,
                    book_id=int(book_id),
                    custom_due_date=due_date,
                    due_days=due_days,
                    issue_date=issue_date,
                    full_name=request.data.get("full_name", ""),
                    id_number=request.data.get("id_number", ""),
                    email=request.data.get("email", ""),
                    phone=request.data.get("phone", ""),
                    book_code=request.data.get("book_code", ""),
                )
                return Response(self.get_serializer(record).data, status=201)

            result = online_borrow_book(
                request.user,
                int(book_id),
                full_name=request.data.get("full_name", ""),
                id_number=request.data.get("id_number", ""),
                email=request.data.get("email", ""),
                phone=request.data.get("phone", ""),
                selfie_photo=request.FILES.get("selfie_photo"),
                id_photo=request.FILES.get("id_photo"),
                require_identity=True,
            )
            if result["queued"]:
                return Response(
                    {
                        "queued": True,
                        "position": result["position"],
                        "waitlist": BookWaitlistSerializer(result["waitlist"]).data,
                        "detail": (
                            f"Book is currently unavailable. You are #{result['position']} "
                            "in the waitlist and will borrow it automatically when returned."
                        ),
                    },
                    status=201,
                )
            payload = self.get_serializer(result["record"]).data
            payload["queued"] = False
            return Response(payload, status=201)
        except (ValueError, TypeError) as exc:
            return Response({"detail": str(exc)}, status=400)

    def _resolve_physical_borrower(self, request):
        user_id = request.data.get("user_id")
        if user_id:
            try:
                return User.objects.get(id=int(user_id))
            except User.DoesNotExist:
                raise ValueError("Selected member was not found.")

        email = (request.data.get("email") or "").strip().lower()
        id_number = (request.data.get("id_number") or "").strip()
        full_name = (request.data.get("full_name") or "").strip()
        phone = (request.data.get("phone") or "").strip()

        if not full_name or not id_number or not email or not phone:
            raise ValueError(
                "Select an existing member OR provide full name, ID number, email, and phone number."
            )

        try:
            validate_email(email)
        except DjangoValidationError:
            raise ValueError("Please provide a valid email address.")

        existing = (
            User.objects.filter(email__iexact=email).first()
            or User.objects.filter(student_id__iexact=id_number).first()
        )
        if existing:
            return existing

        parts = full_name.split(None, 1)
        first_name = parts[0]
        last_name = parts[1] if len(parts) > 1 else ""
        base_username = (id_number or email.split("@")[0]).lower().replace(" ", "_")
        username = base_username
        idx = 1
        while User.objects.filter(username=username).exists():
            username = f"{base_username}_{idx}"
            idx += 1

        new_user = User.objects.create_user(
            username=username,
            email=email,
            password=get_random_string(16),
            first_name=first_name,
            last_name=last_name,
            phone=phone[:15],
            student_id=id_number[:20],
            role="student",
            is_active=True,
            is_email_verified=True,
        )
        return new_user

    @action(detail=False, methods=["post"], permission_classes=[IsLibrarianOrAdmin],
            url_path="direct-issue")
    def direct_issue(self, request):
        book_id = request.data.get("book_id")
        due_date = request.data.get("due_date")
        due_days = request.data.get("due_days")
        issue_date = request.data.get("issue_date")
        if not book_id:
            return Response({"detail": "book_id is required."}, status=400)
        try:
            target_user = self._resolve_physical_borrower(request)
            record = librarian_direct_issue(
                librarian=request.user,
                target_user=target_user,
                book_id=int(book_id),
                custom_due_date=due_date,
                due_days=due_days,
                issue_date=issue_date,
                full_name=request.data.get("full_name", ""),
                id_number=request.data.get("id_number", ""),
                email=request.data.get("email", ""),
                phone=request.data.get("phone", ""),
                book_code=request.data.get("book_code", ""),
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(self.get_serializer(record).data, status=201)

    @action(detail=False, methods=["get"], url_path="my-waitlist")
    def my_waitlist(self, request):
        entries = BookWaitlist.objects.filter(
            user=request.user,
            status=BookWaitlist.Status.WAITING,
        ).select_related("book")
        return Response(BookWaitlistSerializer(entries, many=True).data)

    @action(detail=True, methods=["post"], url_path="cancel-waitlist")
    def cancel_waitlist(self, request, pk=None):
        entry = BookWaitlist.objects.filter(
            pk=pk,
            user=request.user,
            status=BookWaitlist.Status.WAITING,
        ).first()
        if not entry:
            return Response({"detail": "Waitlist entry not found."}, status=404)
        entry.status = BookWaitlist.Status.CANCELLED
        entry.save(update_fields=["status"])
        return Response({"detail": "Waitlist entry cancelled."})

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

    # STUDENT: REQUEST OR AUTO-COMPLETE BOOK RETURN
    @action(detail=True, methods=["post"], url_path="return")
    def return_book(self, request, pk=None):
        damage_status = request.data.get("damage_status", "none") or "none"
        damage_notes = request.data.get("damage_notes", "") or ""
        try:
            record = request_return(
                request.user,
                int(pk),
                damage_status=damage_status,
                damage_notes=damage_notes,
            )
        except Exception as exc:
            return Response({"detail": str(exc)}, status=400)

        open_fine = Fine.objects.filter(borrow_record=record).exclude(
            status__in=[Fine.Status.PAID, Fine.Status.WAIVED]
        ).first()
        payload = dict(self.get_serializer(record).data)
        payload["auto_returned"] = record.status == BorrowRecord.Status.RETURNED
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
        mark_overdue_records()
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

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin],
            url_path="borrower-history")
    def borrower_history(self, request):
        user_id = request.query_params.get("user_id")
        id_number = (request.query_params.get("id_number") or "").strip()

        if not user_id and not id_number:
            return Response({"detail": "user_id or id_number is required."}, status=400)

        qs = self.get_queryset()
        if user_id:
            qs = qs.filter(user_id=user_id)
        else:
            qs = qs.filter(
                Q(borrower_id_number__iexact=id_number)
                | Q(user__student_id__iexact=id_number)
            )

        records = list(qs.order_by("-issue_date", "-id"))
        borrower_user = None
        if user_id:
            borrower_user = User.objects.filter(pk=user_id).first()
        elif records:
            borrower_user = records[0].user

        latest = records[0] if records else None
        borrower_summary = {
            "user_id": borrower_user.id if borrower_user else None,
            "full_name": (
                (latest.borrower_full_name if latest and latest.borrower_full_name else None)
                or (borrower_user.get_full_name() if borrower_user else "")
            ),
            "id_number": (
                (latest.borrower_id_number if latest and latest.borrower_id_number else None)
                or (getattr(borrower_user, "student_id", "") if borrower_user else id_number)
            ),
            "email": (
                (latest.borrower_email if latest and latest.borrower_email else None)
                or (getattr(borrower_user, "email", "") if borrower_user else "")
            ),
            "phone": (
                (latest.borrower_phone if latest and latest.borrower_phone else None)
                or (getattr(borrower_user, "phone", "") if borrower_user else "")
            ),
            "role": getattr(borrower_user, "role", "") if borrower_user else "",
            "total_borrows": len(records),
            "active_borrows": sum(
                1 for r in records if r.status in (
                    BorrowRecord.Status.ISSUED,
                    BorrowRecord.Status.OVERDUE,
                    BorrowRecord.Status.RETURN_REQUESTED,
                    BorrowRecord.Status.AWAITING_PAYMENT,
                    BorrowRecord.Status.READY_TO_RETURN,
                )
            ),
            "returned_borrows": sum(1 for r in records if r.status == BorrowRecord.Status.RETURNED),
            "overdue_borrows": sum(1 for r in records if r.status == BorrowRecord.Status.OVERDUE),
        }

        return Response({
            "borrower": borrower_summary,
            "records": self.get_serializer(records, many=True).data,
        })

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin])
    def active(self, request):
        qs = self.get_queryset().filter(status__in=[
            BorrowRecord.Status.ISSUED, BorrowRecord.Status.OVERDUE,
        ])
        return Response(self.get_serializer(qs, many=True).data)

    @action(detail=False, methods=["get"], permission_classes=[IsLibrarianOrAdmin])
    def overdue(self, request):
        mark_overdue_records()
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