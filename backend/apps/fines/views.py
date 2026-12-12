from rest_framework import generics, viewsets
from .permissions import IsAdminRole
from .models import PaymentMethod
from .serializers import PaymentMethodSerializer
from .models import (
    Fine,
    FineReport,
    FinePayment,
    FineExtensionRequest,
)

from .serializers import (
    FineSerializer,
    FinePaymentSerializer,
    FineReportSerializer,
    FineExtensionRequestSerializer,
)

from decimal import Decimal

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.notifications.services import NotificationService

from .permissions import (
    IsFineUser,
    CanSubmitFineReport,
    IsLibrarian,
)


class FineReportListCreateView(APIView):
    """
    GET:
        Librarians see all reports.
        Other authorized users see only reports involving themselves.

    POST:
        Authorized users submit reports.
        Non-librarians can report only their own borrowing records.
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), CanSubmitFineReport()]

        return [IsAuthenticated(), IsFineUser()]

    def get_queryset(self):
        user = self.request.user

        queryset = FineReport.objects.select_related(
            "reported_by",
            "subject_user",
            "borrow_record",
            "reviewed_by",
            "generated_fine",
        )

        if user.role == "librarian":
            return queryset

        return queryset.filter(
            subject_user=user
        ) | queryset.filter(
            reported_by=user
        )

    def get(self, request):
        reports = self.get_queryset().distinct()

        serializer = FineReportSerializer(
            reports,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)

    def post(self, request):
        serializer = FineReportSerializer(
            data=request.data,
            context={"request": request},
        )

        serializer.is_valid(raise_exception=True)

        report = serializer.save()

        # Notify all active librarians about the new report.
        NotificationService.notify_roles(
            roles=["librarian"],
            type="damage_report",
            title="New Fine Report Submitted",
            message=(
                f"{request.user.username} submitted a "
                f"{report.get_reason_display().lower()} report. "
                "Please review the report."
            ),
            link=f"/fines?tab=reports&report_id={report.pk}",
            priority="urgent",
            data={
                "report_id": report.pk,
                "reported_by": str(request.user.pk),
                "subject_user": str(report.subject_user_id),
                "borrow_record": (
                    report.borrow_record_id
                    if report.borrow_record_id
                    else None
                ),
                "reason": report.reason,
                "i18n": {
                    "key": "fine_report_submitted",
                    "params": {
                        "username": request.user.username,
                        "reason": report.reason,
                    },
                },
            },
        )

        return Response(
            FineReportSerializer(
                report,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class FineReportReviewView(APIView):
    """
    Only librarians can approve or reject fine reports.

    APPROVE:
        Requires approved_amount and librarian_response.
        Creates a payable Fine.

    REJECT:
        Requires librarian_response.
        Does not create a Fine.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request, pk):
        decision = request.data.get("decision", "").strip().lower()
        response_text = request.data.get(
            "librarian_response", ""
        ).strip()

        if decision not in ["approved", "rejected"]:
            return Response(
                {
                    "detail": (
                        "Decision must be either 'approved' or 'rejected'."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not response_text:
            return Response(
                {
                    "detail": (
                        "Please provide an explanation for your decision."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        approved_amount = None

        if decision == "approved":
            try:
                approved_amount = Decimal(
                    str(request.data.get("approved_amount", ""))
                )
            except Exception:
                return Response(
                    {
                        "detail": (
                            "A valid approved_amount is required."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not approved_amount.is_finite() or approved_amount <= 0:
                return Response(
                    {
                        "detail": (
                            "The approved amount must be greater than zero."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        with transaction.atomic():
            report = get_object_or_404(
                FineReport.objects.select_for_update().select_related(
                    "subject_user",
                    "borrow_record",
                ),
                pk=pk,
            )

            if report.status != FineReport.Status.PENDING:
                return Response(
                    {
                        "detail": (
                            "This report has already been reviewed."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            affected_user = report.subject_user

            if affected_user is None:
                return Response(
                    {
                        "detail": (
                            "This report has no affected user. "
                            "The report must identify a borrower."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            report.status = decision
            report.librarian_response = response_text
            report.reviewed_by = request.user
            report.reviewed_at = timezone.now()

            if decision == "approved":
                report.approved_amount = approved_amount

                # Create the payable fine only after approval.
                fine = Fine.objects.create(
                    user=affected_user,
                    borrow_record=report.borrow_record,
                    reason=report.reason,
                    description=(
                        f"{report.description}\n\n"
                        f"Librarian decision: {response_text}"
                    ),
                    amount=approved_amount,
                    paid_amount=Decimal("0.00"),
                    status=Fine.Status.UNPAID,
                )

                report.generated_fine = fine

            report.save()

            # Notify the affected borrower about the decision.
            if decision == "approved":
                notification_message = (
                    f"Your {report.get_reason_display().lower()} "
                    f"report has been approved. "
                    f"An amount of ETB {approved_amount} "
                    "has been added to your fines. "
                    f"Librarian explanation: {response_text}"
                )
            else:
                notification_message = (
                    f"Your {report.get_reason_display().lower()} "
                    "report has been rejected. "
                    f"Librarian explanation: {response_text}"
                )

            NotificationService.create_notification(
                user=affected_user,
                type="fine_update",
                title=(
                    "Fine Report Approved"
                    if decision == "approved"
                    else "Fine Report Rejected"
                ),
                message=notification_message,
                link=(
                    f"/fines?fine_id={report.generated_fine_id}"
                    if decision == "approved" and report.generated_fine_id
                    else f"/fines?tab=reports&report_id={report.pk}"
                ),
                priority="high" if decision == "approved" else "medium",
                data={
                    "report_id": report.pk,
                    "decision": decision,
                    "fine_id": (
                        report.generated_fine_id
                        if decision == "approved"
                        else None
                    ),
                    "approved_amount": (
                        str(approved_amount)
                        if approved_amount is not None
                        else None
                    ),
                    "i18n": {
                        "key": (
                            "fine_report_approved"
                            if decision == "approved"
                            else "fine_report_rejected"
                        ),
                        "params": {
                            "reason": report.reason,
                            "amount": (
                                str(approved_amount)
                                if approved_amount is not None
                                else ""
                            ),
                            "note": response_text,
                        },
                    },
                },
            )

        return Response(
            {
                "message": (
                    "Fine report approved successfully."
                    if decision == "approved"
                    else "Fine report rejected successfully."
                ),
                "report": FineReportSerializer(
                    report,
                    context={"request": request},
                ).data,
            },
            status=status.HTTP_200_OK,
        )


class FineExtensionRequestListCreateView(APIView):
    """
    GET:
        Librarians see all extension requests.
        Other authorized users see only their own requests.

    POST:
        Authorized users submit extension requests for their own fines.
        New requests notify active librarians.
    """

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsAuthenticated(), IsFineUser()]

        return [IsAuthenticated(), IsFineUser()]

    def get_queryset(self):
        user = self.request.user

        queryset = FineExtensionRequest.objects.select_related(
            "fine",
            "requested_by",
            "reviewed_by",
        )

        if user.role == "librarian":
            return queryset

        return queryset.filter(requested_by=user)

    def get(self, request):
        requests = self.get_queryset()

        serializer = FineExtensionRequestSerializer(
            requests,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)

    def post(self, request):
        serializer = FineExtensionRequestSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        fine = serializer.validated_data["fine"]

        # Lock the fine row so simultaneous requests for this fine
        # are processed one at a time.
        with transaction.atomic():
            locked_fine = Fine.objects.select_for_update().get(
                pk=fine.pk
            )

            if FineExtensionRequest.objects.filter(
                fine=locked_fine,
                status=FineExtensionRequest.Status.PENDING,
            ).exists():
                return Response(
                    {
                        "detail": (
                            "There is already a pending extension "
                            "request for this fine."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            extension_request = serializer.save()

        # Notify librarians after the database transaction succeeds.
        NotificationService.notify_roles(
            roles=["librarian"],
            type="fine_extension_request",
            title="New Fine Extension Request",
            message=(
                f"{request.user.username} requested an extension "
                f"for fine #{locked_fine.pk}. "
                f"Requested payment deadline: "
                f"{extension_request.requested_until}."
            ),
            link=f"/fines?tab=extensions&fine_id={locked_fine.pk}",
            priority="high",
            data={
                "extension_request_id": extension_request.pk,
                "fine_id": locked_fine.pk,
                "requester_id": str(request.user.pk),
                "requester_username": request.user.username,
                "requested_until": str(
                    extension_request.requested_until
                ),
                "i18n": {
                    "key": "fine_extension_requested",
                    "params": {
                        "username": request.user.username,
                        "fine_id": locked_fine.pk,
                        "requested_until": str(extension_request.requested_until),
                    },
                },
            },
        )

        return Response(
            {
                "message": (
                    "Your extension request was submitted "
                    "successfully."
                ),
                "request": FineExtensionRequestSerializer(
                    extension_request,
                    context={"request": request},
                ).data,
            },
            status=status.HTTP_201_CREATED,
        )


class FineExtensionRequestReviewView(APIView):
    """
    Only librarians can approve or reject extension requests.

    Approval changes the fine payment deadline only.
    It does not change the fine amount or payment balance.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request, pk):
        decision = str(
            request.data.get("decision", "")
        ).strip().lower()

        decision_note = str(
            request.data.get("decision_note", "")
        ).strip()

        if decision not in ["approved", "rejected"]:
            return Response(
                {
                    "detail": (
                        "Decision must be 'approved' or 'rejected'."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not decision_note:
            return Response(
                {
                    "detail": (
                        "Please provide an explanation for your decision."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        approved_until = None

        if decision == "approved":
            requested_date = request.data.get("approved_until")

            if requested_date:
                from django.utils.dateparse import parse_date

                approved_until = parse_date(str(requested_date))

                if approved_until is None:
                    return Response(
                        {
                            "detail": (
                                "approved_until must be a valid date "
                                "in YYYY-MM-DD format."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

            with transaction.atomic():
                extension_request = get_object_or_404(
                    FineExtensionRequest.objects.select_for_update()
                    .select_related("fine", "requested_by"),
                    pk=pk,
                )

                if (
                    extension_request.status
                    != FineExtensionRequest.Status.PENDING
                ):
                    return Response(
                        {
                            "detail": (
                                "This extension request has already "
                                "been reviewed."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                fine = Fine.objects.select_for_update().get(
                    pk=extension_request.fine_id
                )

                if fine.outstanding_balance <= Decimal("0.00"):
                    return Response(
                        {
                            "detail": (
                                "This fine has no outstanding balance."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                final_date = approved_until or extension_request.requested_until

                if final_date <= timezone.localdate():
                    return Response(
                        {
                            "detail": (
                                "The approved deadline must be later "
                                "than today."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                extension_request.status = (
                    FineExtensionRequest.Status.APPROVED
                )
                extension_request.approved_until = final_date
                extension_request.decision_note = decision_note
                extension_request.reviewed_by = request.user
                extension_request.reviewed_at = timezone.now()
                extension_request.save()

                # Extend only the payment deadline.
                fine.payment_due_date = final_date
                fine.save(update_fields=["payment_due_date", "updated_at"])

                NotificationService.create_notification(
                    user=extension_request.requested_by,
                    type="fine_extension_update",
                    title="Fine Extension Approved",
                    message=(
                        f"Your extension request for fine #{fine.pk} "
                        f"has been approved. Your new payment deadline "
                        f"is {final_date}. "
                        f"Librarian explanation: {decision_note}"
                    ),
                    link=f"/fines?tab=extensions&fine_id={fine.pk}",
                    priority="medium",
                    data={
                        "extension_request_id": extension_request.pk,
                        "fine_id": fine.pk,
                        "decision": "approved",
                        "approved_until": str(final_date),
                        "decision_note": decision_note,
                        "i18n": {
                            "key": "fine_extension_approved",
                            "params": {
                                "fine_id": fine.pk,
                                "approved_until": str(final_date),
                                "note": decision_note,
                            },
                        },
                    },
                )

        else:
            with transaction.atomic():
                extension_request = get_object_or_404(
                    FineExtensionRequest.objects.select_for_update()
                    .select_related("fine", "requested_by"),
                    pk=pk,
                )

                if (
                    extension_request.status
                    != FineExtensionRequest.Status.PENDING
                ):
                    return Response(
                        {
                            "detail": (
                                "This extension request has already "
                                "been reviewed."
                            )
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )

                extension_request.status = (
                    FineExtensionRequest.Status.REJECTED
                )
                extension_request.decision_note = decision_note
                extension_request.reviewed_by = request.user
                extension_request.reviewed_at = timezone.now()
                extension_request.save()

                NotificationService.create_notification(
                    user=extension_request.requested_by,
                    type="fine_extension_update",
                    title="Fine Extension Rejected",
                    message=(
                        f"Your extension request for fine "
                        f"#{extension_request.fine_id} has been rejected. "
                        f"Librarian explanation: {decision_note}"
                    ),
                    link=f"/fines?tab=extensions&fine_id={extension_request.fine_id}",
                    priority="medium",
                    data={
                        "extension_request_id": extension_request.pk,
                        "fine_id": extension_request.fine_id,
                        "decision": "rejected",
                        "decision_note": decision_note,
                        "i18n": {
                            "key": "fine_extension_rejected",
                            "params": {
                                "fine_id": extension_request.fine_id,
                                "note": decision_note,
                            },
                        },
                    },
                )

        return Response(
            {
                "message": (
                    "Extension request "
                    f"{decision} successfully."
                ),
                "request": FineExtensionRequestSerializer(
                    extension_request,
                    context={"request": request},
                ).data,
            },
            status=status.HTTP_200_OK,
        )


def _sync_borrow_record_after_fine_settlement(fine):
    """If a fine is settled (paid or waived), unlock any awaiting_payment borrow record."""
    linked_borrow = fine.overdue_borrow_record or fine.borrow_record
    if linked_borrow is None:
        return
    update_fields = []
    if fine.overdue_borrow_record_id or fine.reason == Fine.Reason.OVERDUE:
        linked_borrow.fine = fine.outstanding_balance
        update_fields.append("fine")

    if fine.status in (Fine.Status.PAID, Fine.Status.WAIVED):
        has_open_fines = (
            Fine.objects
            .filter(borrow_record_id=linked_borrow.pk)
            .exclude(status__in=[Fine.Status.PAID, Fine.Status.WAIVED])
            .exists()
        )
        if not has_open_fines:
            if linked_borrow.damage_status == "lost" or fine.reason == Fine.Reason.LOST:
                linked_borrow.status = "returned"
                if not linked_borrow.return_date:
                    linked_borrow.return_date = timezone.localdate()
                    update_fields.append("return_date")
                update_fields.append("status")
            elif linked_borrow.status == "awaiting_payment":
                linked_borrow.status = "ready_to_return"
                update_fields.append("status")

    if update_fields:
        linked_borrow.save(update_fields=update_fields)


class FineCreateView(APIView):
    """
    Librarians can directly issue a fine to a library member.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request):
        from datetime import timedelta
        from django.contrib.auth import get_user_model
        from apps.borrowing.models import BorrowRecord

        User = get_user_model()
        user_id = request.data.get("user")
        reason = (request.data.get("reason") or Fine.Reason.OTHER).strip().lower()
        description = (request.data.get("description") or "").strip()
        borrow_record_id = request.data.get("borrow_record")
        due_date_raw = request.data.get("payment_due_date")

        if reason not in Fine.Reason.values:
            return Response(
                {"detail": f"Invalid reason. Must be one of: {', '.join(Fine.Reason.values)}."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not description:
            return Response(
                {"detail": "Description is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            amount = Decimal(str(request.data.get("amount", "")))
        except Exception:
            return Response(
                {"detail": "A valid positive amount is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not amount.is_finite() or amount <= Decimal("0.00"):
            return Response(
                {"detail": "Amount must be greater than zero."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        borrow_record = None
        if borrow_record_id:
            borrow_record = get_object_or_404(BorrowRecord, pk=borrow_record_id)
            target_user = borrow_record.user
        elif user_id:
            target_user = get_object_or_404(User, pk=user_id)
        else:
            return Response(
                {"detail": "Either user or borrow_record is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payment_due_date = timezone.localdate() + timedelta(days=7)
        if due_date_raw:
            try:
                from datetime import date
                payment_due_date = date.fromisoformat(str(due_date_raw))
            except ValueError:
                return Response(
                    {"detail": "payment_due_date must be YYYY-MM-DD."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        with transaction.atomic():
            fine = Fine.objects.create(
                user=target_user,
                borrow_record=borrow_record,
                reason=reason,
                description=description,
                amount=amount.quantize(Decimal("0.01")),
                status=Fine.Status.UNPAID,
                payment_due_date=payment_due_date,
            )

            if borrow_record is not None and borrow_record.status != "returned":
                if reason == Fine.Reason.LOST:
                    borrow_record.damage_status = BorrowRecord.DamageStatus.LOST
                    borrow_record.damage_fine = fine.amount
                    borrow_record.fine = fine.amount
                    borrow_record.status = BorrowRecord.Status.AWAITING_PAYMENT
                    borrow_record.save(
                        update_fields=["damage_status", "damage_fine", "fine", "status"]
                    )
                elif reason == Fine.Reason.DAMAGED:
                    borrow_record.damage_fine = fine.amount
                    borrow_record.fine = fine.amount
                    borrow_record.status = BorrowRecord.Status.AWAITING_PAYMENT
                    borrow_record.save(
                        update_fields=["damage_fine", "fine", "status"]
                    )

            NotificationService.create_notification(
                user=target_user,
                type="fine_issued",
                title="New Library Fine Issued",
                message=f"A fine of ETB {fine.amount} ({fine.get_reason_display()}) was issued: {description}",
                link=f"/fines?fine_id={fine.pk}",
                priority="high",
                data={
                    "fine_id": fine.pk,
                    "amount": str(fine.amount),
                    "reason": fine.reason,
                    "i18n": {
                        "key": "fine_issued",
                        "params": {
                            "amount": str(fine.amount),
                            "reason": fine.reason,
                            "description": description,
                        },
                    },
                },
            )

        return Response(
            FineSerializer(fine, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class FineWaiveView(APIView):
    """
    Librarians can waive an unpaid, partially paid, or disputed fine.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request, pk):
        note = (request.data.get("note") or "Waived by librarian").strip()

        with transaction.atomic():
            fine = get_object_or_404(
                Fine.objects.select_for_update().select_related("user", "borrow_record", "overdue_borrow_record"),
                pk=pk,
            )

            if fine.status in (Fine.Status.PAID, Fine.Status.WAIVED):
                return Response(
                    {"detail": f"Cannot waive a fine with status '{fine.status}'."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            fine.status = Fine.Status.WAIVED
            fine.description = f"{fine.description}\n[Waived by {request.user.username}: {note}]"
            fine.save(update_fields=["status", "description", "updated_at"])

            _sync_borrow_record_after_fine_settlement(fine)

            NotificationService.create_notification(
                user=fine.user,
                type="fine_waived",
                title="Library Fine Waived",
                message=f"Your fine #{fine.pk} (ETB {fine.amount}) was waived. Note: {note}",
                link=f"/fines?fine_id={fine.pk}",
                priority="medium",
                data={
                    "fine_id": fine.pk,
                    "note": note,
                    "i18n": {
                        "key": "fine_waived",
                        "params": {
                            "fine_id": fine.pk,
                            "amount": str(fine.amount),
                            "note": note,
                        },
                    },
                },
            )

        return Response(
            {
                "message": "Fine waived successfully.",
                "fine": FineSerializer(fine, context={"request": request}).data,
            },
            status=status.HTTP_200_OK,
        )


class FineManualPaymentView(APIView):
    """
    Librarians can record an in-person / cash / manual payment for a fine.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request, pk):
        import uuid

        reference = (request.data.get("reference") or "").strip()
        requested_amount = request.data.get("amount")

        with transaction.atomic():
            fine = get_object_or_404(
                Fine.objects.select_for_update().select_related("user", "borrow_record", "overdue_borrow_record"),
                pk=pk,
            )

            if fine.status in (Fine.Status.PAID, Fine.Status.WAIVED, Fine.Status.DISPUTED):
                return Response(
                    {"detail": "This fine is not currently payable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            outstanding = fine.outstanding_balance
            if outstanding <= Decimal("0.00"):
                return Response(
                    {"detail": "This fine has no outstanding balance."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if requested_amount is not None and str(requested_amount).strip() != "":
                try:
                    amount = Decimal(str(requested_amount)).quantize(Decimal("0.01"))
                except Exception:
                    return Response(
                        {"detail": "Invalid payment amount."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if not amount.is_finite() or amount <= Decimal("0.00") or amount > outstanding:
                    return Response(
                        {"detail": f"Amount must be between 0.01 and {outstanding}."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            else:
                amount = outstanding

            tx_ref = reference or f"CASH-FINE-{fine.pk}-{uuid.uuid4().hex[:8].upper()}"

            payment = FinePayment.objects.create(
                fine=fine,
                user=fine.user,
                amount=amount,
                currency="ETB",
                provider=FinePayment.Provider.CHAPA,
                tx_ref=tx_ref,
                provider_reference=tx_ref,
                status=FinePayment.Status.SUCCESSFUL,
                verified_at=timezone.now(),
                provider_response={
                    "method": "in_person_cash",
                    "recorded_by": request.user.username,
                },
            )

            fine.paid_amount += amount
            if fine.paid_amount >= fine.amount:
                fine.paid_amount = fine.amount
                fine.status = Fine.Status.PAID
            else:
                fine.status = Fine.Status.PARTIALLY_PAID

            fine.save(update_fields=["paid_amount", "status", "updated_at"])
            _sync_borrow_record_after_fine_settlement(fine)

            NotificationService.create_notification(
                user=fine.user,
                type="payment_confirmation",
                title="In-Person Fine Payment Recorded",
                message=f"A payment of ETB {amount} for Fine #{fine.pk} (Ref: {tx_ref}) was recorded by {request.user.username}.",
                link=f"/fines?tab=payments&fine_id={fine.pk}",
                priority="medium",
                data={
                    "fine_id": fine.pk,
                    "payment_id": payment.pk,
                    "tx_ref": tx_ref,
                    "amount": str(amount),
                    "i18n": {
                        "key": "fine_manual_payment_recorded",
                        "params": {
                            "amount": str(amount),
                            "fine_id": fine.pk,
                            "tx_ref": tx_ref,
                            "username": request.user.username,
                        },
                    },
                },
            )

        return Response(
            {
                "message": "Manual payment recorded successfully.",
                "fine": FineSerializer(fine, context={"request": request}).data,
                "payment": FinePaymentSerializer(payment, context={"request": request}).data,
            },
            status=status.HTTP_200_OK,
        )


class PaymentMethodListAPIView(generics.ListAPIView):
    """
    Read-only view for regular users to see active payment accounts.
    """
    serializer_class = PaymentMethodSerializer
    permission_classes = [IsAuthenticated, IsFineUser]
    pagination_class = None

    def get_queryset(self):
        return PaymentMethod.objects.filter(is_active=True).order_by("display_order", "name")


class PaymentMethodAdminViewSet(viewsets.ModelViewSet):
    """
    Admin-only CRUD operations for payment methods.
    """
    queryset = PaymentMethod.objects.all().order_by("display_order", "name")
    serializer_class = PaymentMethodSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]