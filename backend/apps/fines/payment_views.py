
from decimal import Decimal
import hashlib
import hmac
import json
import logging
import uuid

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator

from rest_framework import generics, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.fines.models import Fine, FinePayment
from apps.fines.permissions import IsFineUser, IsLibrarian
from apps.notifications.services import NotificationService
from apps.fines.serializers import (
    FinePaymentSerializer,
    FineSerializer,
)
from apps.fines.services.payments import (
    ChapaPaymentError,
    initialize_fine_payment,
    verify_fine_payment,
)


logger = logging.getLogger(__name__)


class FinePaymentInitializeView(APIView):
    permission_classes = [IsAuthenticated, IsFineUser]

    def post(self, request):
        fine_id = request.data.get("fine_id")
        requested_amount = request.data.get("amount")

        if not fine_id:
            return Response(
                {"detail": "fine_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payment = initialize_fine_payment(
                fine_id=fine_id,
                user=request.user,
                requested_amount=requested_amount,
            )

        except ChapaPaymentError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Payment checkout initialized.",
                "payment": FinePaymentSerializer(payment).data,
                "checkout_url": payment.checkout_url,
                "tx_ref": payment.tx_ref,
            },
            status=status.HTTP_201_CREATED,
        )


class FinePaymentVerifyView(APIView):
    permission_classes = [IsAuthenticated, IsFineUser]

    def post(self, request):
        tx_ref = request.data.get("tx_ref")

        if not tx_ref:
            return Response(
                {"detail": "tx_ref is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            verify_user = (
                None
                if getattr(request.user, "role", None) in ("librarian", "admin")
                else request.user
            )
            payment = verify_fine_payment(
                tx_ref=tx_ref,
                user=verify_user,
            )

        except ChapaPaymentError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "message": "Payment verified.",
                "payment": FinePaymentSerializer(payment).data,
            },
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_exempt, name="dispatch")
class ChapaFineWebhookView(APIView):
    """
    Chapa webhook endpoint.

    Authenticate the raw webhook payload before processing it.
    Always verify successful transactions directly with Chapa.
    """

    authentication_classes = []
    permission_classes = [AllowAny]

    def _valid_signature(self, request, secret):
        raw_body = request.body

        received_chapa_signature = request.headers.get(
            "chapa-signature", ""
        ).strip().lower()

        received_x_signature = request.headers.get(
            "x-chapa-signature", ""
        ).strip().lower()

        # Chapa documents chapa-signature as an HMAC of
        # the configured secret hash using that same secret.
        expected_chapa_signature = hmac.new(
            secret.encode("utf-8"),
            secret.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        # x-chapa-signature authenticates the event payload.
        expected_x_signature = hmac.new(
            secret.encode("utf-8"),
            raw_body,
            hashlib.sha256,
        ).hexdigest()

        valid_chapa_signature = (
            bool(received_chapa_signature)
            and hmac.compare_digest(
                received_chapa_signature,
                expected_chapa_signature,
            )
        )

        valid_x_signature = (
            bool(received_x_signature)
            and hmac.compare_digest(
                received_x_signature,
                expected_x_signature,
            )
        )

        # Chapa documentation permits either valid header.
        return valid_chapa_signature or valid_x_signature

    def post(self, request):
        secret = getattr(
            settings,
            "CHAPA_WEBHOOK_SECRET",
            "",
        )

        if not secret or "your-" in secret.lower():
            logger.error(
                "Chapa webhook secret is not configured."
            )
            return JsonResponse(
                {"detail": "Webhook configuration error."},
                status=503,
            )

        if not self._valid_signature(request, secret):
            logger.warning(
                "Rejected Chapa webhook with invalid signature."
            )
            return JsonResponse(
                {"detail": "Invalid webhook signature."},
                status=403,
            )

        try:
            event_data = json.loads(request.body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return JsonResponse(
                {"detail": "Invalid JSON payload."},
                status=400,
            )

        if not isinstance(event_data, dict):
            return JsonResponse(
                {"detail": "Invalid webhook payload."},
                status=400,
            )

        event = event_data.get("event")

        # Ignore unrelated events, such as refunds or payouts.
        if event != "charge.success":
            return JsonResponse(
                {
                    "message": "Event received and ignored.",
                    "event": event,
                },
                status=200,
            )

        if str(event_data.get("status", "")).lower() != "success":
            return JsonResponse(
                {"detail": "Invalid successful-payment event."},
                status=400,
            )

        tx_ref = event_data.get("tx_ref")

        if not isinstance(tx_ref, str) or not tx_ref.strip():
            return JsonResponse(
                {"detail": "Transaction reference is required."},
                status=400,
            )

        try:
            payment = verify_fine_payment(
                tx_ref=tx_ref.strip(),
                user=None,
            )

        except ChapaPaymentError:
            logger.exception(
                "Chapa webhook transaction verification failed."
            )
            # A temporary verification failure should be retried.
            return JsonResponse(
                {"detail": "Payment verification temporarily failed."},
                status=503,
            )

        return JsonResponse(
            {
                "message": "Webhook processed successfully.",
                "tx_ref": payment.tx_ref,
                "payment_status": payment.status,
            },
            status=200,
        )


class FinePaymentHistoryView(generics.ListAPIView):
    serializer_class = FinePaymentSerializer
    permission_classes = [IsAuthenticated, IsFineUser]

    def get_queryset(self):
        user = self.request.user

        queryset = FinePayment.objects.select_related(
            "fine",
            "user",
        )

        if getattr(user, "role", None) == "librarian":
            return queryset

        return queryset.filter(user=user)


class FineReceiptUploadView(APIView):
    """
    Allow users to upload a payment receipt (image or PDF) for an unpaid fine.
    Librarians review and approve the receipt to mark the fine paid.
    """

    permission_classes = [IsAuthenticated, IsFineUser]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        fine_id = request.data.get("fine_id")
        receipt = request.FILES.get("receipt")
        requested_amount = request.data.get("amount")
        reference = (request.data.get("reference") or "").strip()

        if not fine_id:
            return Response(
                {"detail": "fine_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not receipt:
            return Response(
                {"detail": "Please attach a payment receipt file (image or PDF)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            fine = (
                Fine.objects
                .select_for_update()
                .filter(pk=fine_id, user=request.user)
                .first()
            )
            if fine is None:
                return Response(
                    {"detail": "Fine not found or access denied."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if fine.status in (Fine.Status.PAID, Fine.Status.WAIVED, Fine.Status.DISPUTED):
                return Response(
                    {"detail": "This fine is not currently payable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            outstanding = fine.outstanding_balance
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

            tx_ref = reference or f"RCPT-{fine.pk}-{uuid.uuid4().hex[:8].upper()}"

            payment = FinePayment.objects.create(
                fine=fine,
                user=request.user,
                amount=amount,
                currency="ETB",
                provider=FinePayment.Provider.RECEIPT,
                tx_ref=tx_ref,
                provider_reference=reference,
                status=FinePayment.Status.PENDING,
                receipt=receipt,
                provider_response={"method": "receipt_upload"},
            )

            NotificationService.notify_roles(
                roles=["librarian", "admin"],
                type="payment_received",
                title="Payment Receipt Uploaded",
                message=(
                    f"{request.user.username} uploaded a payment receipt of ETB {amount} "
                    f"for Fine #{fine.pk} (Ref: {tx_ref}). Please review."
                ),
                link=f"/fines?tab=payments&fine_id={fine.pk}",
                priority="high",
                data={
                    "fine_id": fine.pk,
                    "payment_id": payment.pk,
                    "tx_ref": tx_ref,
                    "i18n": {
                        "key": "payment_receipt_uploaded",
                        "params": {
                            "username": request.user.username,
                            "amount": str(amount),
                            "fine_id": fine.pk,
                            "tx_ref": tx_ref,
                        },
                    },
                },
            )

        return Response(
            {
                "message": "Payment receipt uploaded. Awaiting librarian verification.",
                "payment": FinePaymentSerializer(payment, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class FineReceiptReviewView(APIView):
    """
    Librarians approve or reject an uploaded fine payment receipt.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request, pk):
        decision = (request.data.get("decision") or "").strip().lower()
        note = (request.data.get("note") or "").strip()

        if decision not in ("approved", "rejected"):
            return Response(
                {"detail": "Decision must be 'approved' or 'rejected'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            payment = get_object_or_404(
                FinePayment.objects.select_for_update().select_related("fine", "user"),
                pk=pk,
            )

            if payment.status != FinePayment.Status.PENDING:
                return Response(
                    {"detail": "This payment has already been reviewed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            fine = Fine.objects.select_for_update().select_related(
                "borrow_record", "overdue_borrow_record"
            ).get(pk=payment.fine_id)

            if decision == "approved":
                if fine.paid_amount + payment.amount > fine.amount:
                    return Response(
                        {"detail": "Payment exceeds remaining fine balance."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                payment.status = FinePayment.Status.SUCCESSFUL
                payment.verified_at = timezone.now()
                payment.provider_response = {
                    **(payment.provider_response or {}),
                    "reviewed_by": request.user.username,
                    "decision": "approved",
                    "note": note,
                }
                payment.save(update_fields=["status", "verified_at", "provider_response", "updated_at"])

                fine.paid_amount += payment.amount
                if fine.paid_amount >= fine.amount:
                    fine.paid_amount = fine.amount
                    fine.status = Fine.Status.PAID
                else:
                    fine.status = Fine.Status.PARTIALLY_PAID
                fine.save(update_fields=["paid_amount", "status", "updated_at"])

                from apps.fines.views import _sync_borrow_record_after_fine_settlement
                _sync_borrow_record_after_fine_settlement(fine)

                NotificationService.create_notification(
                    user=payment.user,
                    type="payment_confirmation",
                    title="Payment Receipt Approved",
                    message=(
                        f"Your receipt for ETB {payment.amount} (Fine #{fine.pk}) was approved. "
                        "You can now finalize your book return."
                    ),
                    link=f"/fines?tab=payments&fine_id={fine.pk}",
                    priority="medium",
                    data={
                        "fine_id": fine.pk,
                        "payment_id": payment.pk,
                        "i18n": {
                            "key": "payment_receipt_approved",
                            "params": {
                                "amount": str(payment.amount),
                                "fine_id": fine.pk,
                            },
                        },
                    },
                )
            else:
                payment.status = FinePayment.Status.FAILED
                payment.provider_response = {
                    **(payment.provider_response or {}),
                    "reviewed_by": request.user.username,
                    "decision": "rejected",
                    "note": note,
                }
                payment.save(update_fields=["status", "provider_response", "updated_at"])

                NotificationService.create_notification(
                    user=payment.user,
                    type="system",
                    title="Payment Receipt Rejected",
                    message=(
                        f"Your receipt for Fine #{fine.pk} was rejected. "
                        f"Reason: {note or 'Please upload a clearer receipt.'}"
                    ),
                    link=f"/fines?tab=payments&fine_id={fine.pk}",
                    priority="high",
                    data={
                        "fine_id": fine.pk,
                        "payment_id": payment.pk,
                        "i18n": {
                            "key": "payment_receipt_rejected",
                            "params": {
                                "fine_id": fine.pk,
                                "note": note or "",
                            },
                        },
                    },
                )

        return Response(
            {
                "message": f"Receipt {decision} successfully.",
                "payment": FinePaymentSerializer(payment, context={"request": request}).data,
            },
            status=status.HTTP_200_OK,
        )


class FineListView(generics.ListAPIView):
    serializer_class = FineSerializer
    permission_classes = [IsAuthenticated, IsFineUser]

    def get_queryset(self):
        user = self.request.user

        queryset = Fine.objects.select_related(
            "user",
            "borrow_record",
        )

        if getattr(user, "role", None) == "librarian":
            return queryset

        return queryset.filter(user=user)


class FineReceiptUploadView(APIView):
    """
    Allow users to upload a payment receipt (image or PDF) for an unpaid fine.
    Librarians review and approve the receipt to mark the fine paid.
    """

    permission_classes = [IsAuthenticated, IsFineUser]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        fine_id = request.data.get("fine_id")
        receipt = request.FILES.get("receipt")
        requested_amount = request.data.get("amount")
        reference = (request.data.get("reference") or "").strip()

        if not fine_id:
            return Response(
                {"detail": "fine_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not receipt:
            return Response(
                {"detail": "Please attach a payment receipt file (image or PDF)."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            fine = (
                Fine.objects
                .select_for_update()
                .filter(pk=fine_id, user=request.user)
                .first()
            )
            if fine is None:
                return Response(
                    {"detail": "Fine not found or access denied."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            if fine.status in (Fine.Status.PAID, Fine.Status.WAIVED, Fine.Status.DISPUTED):
                return Response(
                    {"detail": "This fine is not currently payable."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            outstanding = fine.outstanding_balance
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

            tx_ref = reference or f"RCPT-{fine.pk}-{uuid.uuid4().hex[:8].upper()}"

            payment = FinePayment.objects.create(
                fine=fine,
                user=request.user,
                amount=amount,
                currency="ETB",
                provider=FinePayment.Provider.RECEIPT,
                tx_ref=tx_ref,
                provider_reference=reference,
                status=FinePayment.Status.PENDING,
                receipt=receipt,
                provider_response={"method": "receipt_upload"},
            )

            NotificationService.notify_roles(
                roles=["librarian", "admin"],
                type="payment_received",
                title="Payment Receipt Uploaded",
                message=(
                    f"{request.user.username} uploaded a payment receipt of ETB {amount} "
                    f"for Fine #{fine.pk} (Ref: {tx_ref}). Please review."
                ),
                link=f"/fines?tab=payments&fine_id={fine.pk}",
                priority="high",
                data={
                    "fine_id": fine.pk,
                    "payment_id": payment.pk,
                    "tx_ref": tx_ref,
                    "i18n": {
                        "key": "payment_receipt_uploaded",
                        "params": {
                            "username": request.user.username,
                            "amount": str(amount),
                            "fine_id": fine.pk,
                            "tx_ref": tx_ref,
                        },
                    },
                },
            )

        return Response(
            {
                "message": "Payment receipt uploaded. Awaiting librarian verification.",
                "payment": FinePaymentSerializer(payment, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class FineReceiptReviewView(APIView):
    """
    Librarians approve or reject an uploaded fine payment receipt.
    """

    permission_classes = [IsAuthenticated, IsLibrarian]

    def post(self, request, pk):
        decision = (request.data.get("decision") or "").strip().lower()
        note = (request.data.get("note") or "").strip()

        if decision not in ("approved", "rejected"):
            return Response(
                {"detail": "Decision must be 'approved' or 'rejected'."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            payment = get_object_or_404(
                FinePayment.objects.select_for_update().select_related("fine", "user"),
                pk=pk,
            )

            if payment.status != FinePayment.Status.PENDING:
                return Response(
                    {"detail": "This payment has already been reviewed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            fine = Fine.objects.select_for_update().select_related(
                "borrow_record", "overdue_borrow_record"
            ).get(pk=payment.fine_id)

            if decision == "approved":
                if fine.paid_amount + payment.amount > fine.amount:
                    return Response(
                        {"detail": "Payment exceeds remaining fine balance."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                payment.status = FinePayment.Status.SUCCESSFUL
                payment.verified_at = timezone.now()
                payment.provider_response = {
                    **(payment.provider_response or {}),
                    "reviewed_by": request.user.username,
                    "decision": "approved",
                    "note": note,
                }
                payment.save(update_fields=["status", "verified_at", "provider_response", "updated_at"])

                fine.paid_amount += payment.amount
                if fine.paid_amount >= fine.amount:
                    fine.paid_amount = fine.amount
                    fine.status = Fine.Status.PAID
                else:
                    fine.status = Fine.Status.PARTIALLY_PAID
                fine.save(update_fields=["paid_amount", "status", "updated_at"])

                from apps.fines.views import _sync_borrow_record_after_fine_settlement
                _sync_borrow_record_after_fine_settlement(fine)

                NotificationService.create_notification(
                    user=payment.user,
                    type="payment_confirmation",
                    title="Payment Receipt Approved",
                    message=(
                        f"Your receipt for ETB {payment.amount} (Fine #{fine.pk}) was approved. "
                        "You can now finalize your book return."
                    ),
                    link=f"/fines?tab=payments&fine_id={fine.pk}",
                    priority="medium",
                    data={
                        "fine_id": fine.pk,
                        "payment_id": payment.pk,
                        "i18n": {
                            "key": "payment_receipt_approved",
                            "params": {
                                "amount": str(payment.amount),
                                "fine_id": fine.pk,
                            },
                        },
                    },
                )
            else:
                payment.status = FinePayment.Status.FAILED
                payment.provider_response = {
                    **(payment.provider_response or {}),
                    "reviewed_by": request.user.username,
                    "decision": "rejected",
                    "note": note,
                }
                payment.save(update_fields=["status", "provider_response", "updated_at"])

                NotificationService.create_notification(
                    user=payment.user,
                    type="system",
                    title="Payment Receipt Rejected",
                    message=(
                        f"Your receipt for Fine #{fine.pk} was rejected. "
                        f"Reason: {note or 'Please upload a clearer receipt.'}"
                    ),
                    link=f"/fines?tab=payments&fine_id={fine.pk}",
                    priority="high",
                    data={
                        "fine_id": fine.pk,
                        "payment_id": payment.pk,
                        "i18n": {
                            "key": "payment_receipt_rejected",
                            "params": {
                                "fine_id": fine.pk,
                                "note": note or "",
                            },
                        },
                    },
                )

        return Response(
            {
                "message": f"Receipt {decision} successfully.",
                "payment": FinePaymentSerializer(payment, context={"request": request}).data,
            },
            status=status.HTTP_200_OK,
        )
