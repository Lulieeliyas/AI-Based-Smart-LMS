import csv
from datetime import date
from decimal import Decimal

from django.db.models import Q
from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.fines.models import Fine
from apps.users.permissions import user_has_module_access
from .models import BorrowRecord

ACTIVE_STATUSES = [
    BorrowRecord.Status.ISSUED,
    BorrowRecord.Status.OVERDUE,
    BorrowRecord.Status.RETURN_REQUESTED,
    BorrowRecord.Status.AWAITING_PAYMENT,
    BorrowRecord.Status.READY_TO_RETURN,
]


def _is_librarian_or_admin(user):
    return user_has_module_access(user, "reports")


def _user_display(user):
    if not user:
        return "—"
    full = f"{user.first_name} {user.last_name}".strip()
    return full or user.username


def _serialize_borrow(rec, today=None):
    today = today or date.today()
    days_overdue = 0
    if rec.status != BorrowRecord.Status.RETURNED and rec.due_date and rec.due_date < today:
        days_overdue = (today - rec.due_date).days
    return {
        "id": rec.id,
        "book_id": rec.book_id,
        "book_title": rec.book.title if rec.book else "—",
        "book_isbn": getattr(rec.book, "isbn", "") or "—",
        "borrower_id": rec.user_id,
        "borrower_username": rec.user.username if rec.user else "—",
        "borrower_name": _user_display(rec.user),
        "borrower_email": rec.user.email if rec.user else "—",
        "issue_date": rec.issue_date.isoformat() if rec.issue_date else None,
        "due_date": rec.due_date.isoformat() if rec.due_date else None,
        "return_date": rec.return_date.isoformat() if rec.return_date else None,
        "status": rec.status,
        "days_overdue": days_overdue,
        "fine": str(rec.fine or Decimal("0.00")),
        "damage_fine": str(rec.damage_fine or Decimal("0.00")),
        "issued_by": _user_display(rec.issued_by),
        "return_confirmed_by": _user_display(rec.return_confirmed_by),
    }


class LibrarianReportsView(APIView):
    """
    Unified reporting endpoint for Librarians and Administrators:
    - borrowed: Currently borrowed books
    - returned: Successfully returned books
    - overdue: Books past expected return date
    - unreturned: Users with unreturned books
    - borrower_history: Complete borrowing & returning history
    - librarian_activity: Transactions processed by librarians
    - fines: Outstanding fines & payment records
    Supports ?search=, ?date_from=, ?date_to=, ?sort=, ?export=csv
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        if not _is_librarian_or_admin(request.user):
            return Response(
                {"detail": "Only Librarians and Administrators can access reports."},
                status=status.HTTP_403_FORBIDDEN,
            )

        report_type = (request.query_params.get("type") or "borrowed").strip().lower()
        search = (request.query_params.get("search") or "").strip()
        date_from = (request.query_params.get("date_from") or "").strip()
        date_to = (request.query_params.get("date_to") or "").strip()
        sort = (request.query_params.get("sort") or "-issue_date").strip()
        export_fmt = (request.query_params.get("export") or "").strip().lower()
        today = date.today()

        if report_type == "fines":
            qs = Fine.objects.select_related("user", "borrow_record", "borrow_record__book").all()
            if search:
                qs = qs.filter(
                    Q(user__username__icontains=search)
                    | Q(user__first_name__icontains=search)
                    | Q(user__last_name__icontains=search)
                    | Q(borrow_record__book__title__icontains=search)
                )
            rows = [
                {
                    "id": f.id,
                    "borrower_id": f.user_id,
                    "borrower_username": f.user.username if f.user else "—",
                    "borrower_name": _user_display(f.user),
                    "book_title": f.borrow_record.book.title if f.borrow_record and f.borrow_record.book else "—",
                    "amount": str(f.amount),
                    "status": "Paid" if getattr(f, "is_paid", False) or getattr(f, "paid", False) else "Unpaid",
                    "reason": getattr(f, "reason", "") or getattr(f, "fine_type", "") or "Overdue/Damage",
                    "created_at": f.created_at.isoformat() if getattr(f, "created_at", None) else None,
                }
                for f in qs.order_by("-id")[:500]
            ]
            if export_fmt == "csv":
                return self._export_csv("fines_report.csv", rows)
            return Response({"type": report_type, "count": len(rows), "results": rows})

        qs = BorrowRecord.objects.select_related(
            "user", "book", "issued_by", "return_confirmed_by"
        ).all()

        if report_type == "borrowed":
            qs = qs.filter(status__in=ACTIVE_STATUSES)
        elif report_type == "returned":
            qs = qs.filter(status=BorrowRecord.Status.RETURNED)
        elif report_type == "overdue":
            qs = qs.filter(status__in=ACTIVE_STATUSES, due_date__lt=today)
        elif report_type == "unreturned":
            qs = qs.filter(status__in=ACTIVE_STATUSES)
        elif report_type == "librarian_activity":
            qs = qs.filter(Q(issued_by__isnull=False) | Q(return_confirmed_by__isnull=False))
        # borrower_history returns all records

        if search:
            qs = qs.filter(
                Q(book__title__icontains=search)
                | Q(user__username__icontains=search)
                | Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(issued_by__username__icontains=search)
                | Q(return_confirmed_by__username__icontains=search)
            )

        if date_from:
            qs = qs.filter(issue_date__gte=date_from)
        if date_to:
            qs = qs.filter(issue_date__lte=date_to)

        allowed_sorts = {"issue_date", "-issue_date", "due_date", "-due_date", "return_date", "-return_date", "status"}
        order_field = sort if sort in allowed_sorts else "-issue_date"
        qs = qs.order_by(order_field)[:500]

        rows = [_serialize_borrow(rec, today=today) for rec in qs]

        if export_fmt == "csv":
            return self._export_csv(f"{report_type}_report.csv", rows)

        return Response({
            "type": report_type,
            "count": len(rows),
            "results": rows,
        })

    def _export_csv(self, filename, rows):
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        if not rows:
            return response
        writer = csv.DictWriter(response, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
        return response
