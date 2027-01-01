
import logging
import uuid
from decimal import Decimal, InvalidOperation

import requests

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.fines.models import Fine, FinePayment
from apps.notifications.services import NotificationService
from .receipts import attach_payment_receipt_pdf


logger = logging.getLogger(__name__)

# Chapa API v2 endpoints
CHAPA_BASE_URL = "https://api.chapa.global/v2"
CHAPA_INITIALIZE_URL = f"{CHAPA_BASE_URL}/payments/hosted"
CHAPA_VERIFY_URL = f"{CHAPA_BASE_URL}/payments"

CURRENCY = "ETB"
REQUEST_TIMEOUT = 30


class ChapaPaymentError(Exception):
    """Raised when Chapa initialization or verification fails."""


def _send_payment_notifications(payment_id):
    """Send notifications after a successful payment is committed."""
    try:
        payment = (
            FinePayment.objects
            .select_related("fine", "user")
            .get(pk=payment_id)
        )

        NotificationService.notify_user_fine_payment_successful(payment)
        NotificationService.notify_librarians_fine_payment_received(payment)

    except Exception:
        logger.exception(
            "Could not send notifications for payment %s",
            payment_id,
        )


def _get_secret_key():
    secret_key = getattr(settings, "CHAPA_SECRET_KEY", "")
    secret_key = (secret_key or "").strip()

    if not secret_key or secret_key.lower().startswith("your-"):
        raise ChapaPaymentError(
            "CHAPA_SECRET_KEY is missing or not configured."
        )

    return secret_key


def _get_headers(idempotency_key=None):
    headers = {
        "Authorization": f"Bearer {_get_secret_key()}",
        "Content-Type": "application/json",
    }

    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key

    return headers


def _money(value):
    """Convert an amount to a valid two-decimal ETB amount."""
    try:
        amount = Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError, ValueError):
        raise ChapaPaymentError("Invalid payment amount.")

    if not amount.is_finite() or amount <= Decimal("0.00"):
        raise ChapaPaymentError(
            "Payment amount must be greater than zero."
        )

    return amount


def _to_chapa_cents(amount):
    """
    Chapa v2 expects integer cents.
    Example: 50.00 ETB becomes 5000.
    """
    return int(amount * 100)


def _from_chapa_cents(value):
    """Convert Chapa's integer cents back to an ETB Decimal."""
    try:
        return (
            Decimal(str(value)) / Decimal("100")
        ).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError, ValueError):
        raise ChapaPaymentError(
            "Chapa returned an invalid payment amount."
        )


def _customer_name(user):
    first_name = (user.first_name or "").strip()
    last_name = (user.last_name or "").strip()

    if not first_name:
        first_name = (user.username or "Library").strip()

    if not last_name:
        last_name = "User"

    return first_name, last_name


def _response_json(response):
    """Read a JSON response and produce a useful provider error."""
    try:
        result = response.json()
    except ValueError as exc:
        raise ChapaPaymentError(
            "Chapa returned a response that was not valid JSON."
        ) from exc

    if not isinstance(result, dict):
        raise ChapaPaymentError(
            "Chapa returned an unexpected response format."
        )

    return result


def _mark_payment_failed(payment_id, message):
    """Mark an unsuccessful initialization attempt as failed."""
    with transaction.atomic():
        payment = (
            FinePayment.objects
            .select_for_update()
            .get(pk=payment_id)
        )

        if payment.status == FinePayment.Status.PENDING:
            payment.status = FinePayment.Status.FAILED
            payment.provider_response = {
                "error": str(message)[:1000],
            }
            payment.save(
                update_fields=[
                    "status",
                    "provider_response",
                    "updated_at",
                ]
            )


def initialize_fine_payment(
    *,
    fine_id,
    user,
    requested_amount=None,
    allow_staff=False,
):
    """
    Create a pending fine payment and initialize Chapa v2 hosted checkout.

    Returns a FinePayment instance containing checkout_url.
    """

    # Validate server-side Chapa configuration first.
    _get_secret_key()

    # Step 1: Find the fine and create a pending payment.
    with transaction.atomic():
        fine_qs = (
            Fine.objects
            .select_for_update()
            .select_related("user")
            .filter(pk=fine_id)
        )

        if not allow_staff:
            fine_qs = fine_qs.filter(user=user)

        fine = fine_qs.first()

        if fine is None:
            raise ChapaPaymentError(
                "Fine not found or access denied."
            )

        if fine.status in {
            Fine.Status.PAID,
            Fine.Status.WAIVED,
            Fine.Status.DISPUTED,
        }:
            raise ChapaPaymentError(
                "This fine is not currently payable."
            )

        outstanding = fine.outstanding_balance

        if outstanding <= Decimal("0.00"):
            raise ChapaPaymentError(
                "This fine has no outstanding balance."
            )

        amount = (
            _money(requested_amount)
            if requested_amount is not None
            else _money(outstanding)
        )

        if amount > outstanding:
            raise ChapaPaymentError(
                "Payment amount exceeds the outstanding balance."
            )

        # Chapa v2 requires at least 100 cents.
        if _to_chapa_cents(amount) < 100:
            raise ChapaPaymentError(
                "The minimum Chapa v2 payment is 1.00 ETB."
            )

        fine_owner = fine.user

        # Reuse a valid pending checkout for the same amount.
        pending_payment = (
            FinePayment.objects
            .filter(
                fine=fine,
                user=fine_owner,
                provider=FinePayment.Provider.CHAPA,
                status=FinePayment.Status.PENDING,
            )
            .order_by("-created_at")
            .first()
        )

        if pending_payment:
            if (
                pending_payment.checkout_url
                and pending_payment.amount == amount
            ):
                return pending_payment

            if not pending_payment.checkout_url:
                raise ChapaPaymentError(
                    "A payment checkout is already being prepared. "
                    "Please try again shortly."
                )

            pending_payment.status = FinePayment.Status.FAILED
            pending_payment.provider_response = {
                **(pending_payment.provider_response or {}),
                "superseded": True,
            }
            pending_payment.save(
                update_fields=[
                    "status",
                    "provider_response",
                    "updated_at",
                ]
            )

        first_name, last_name = _customer_name(fine_owner)

        # merchant_reference has a maximum length of 20 characters.
        merchant_reference = f"F{uuid.uuid4().hex[:19]}"

        payment = FinePayment.objects.create(
            fine=fine,
            user=fine_owner,
            amount=amount,
            currency=CURRENCY,
            provider=FinePayment.Provider.CHAPA,
            tx_ref=merchant_reference,
            status=FinePayment.Status.PENDING,
        )

        frontend_url = getattr(
            settings,
            "FRONTEND_URL",
            "http://localhost:5173",
        ).strip().rstrip("/")

        return_url = (
            f"{frontend_url}/payment-result"
            f"?tx_ref={merchant_reference}"
        )

        # Chapa v2 request body.
        payload = {
            "amount": _to_chapa_cents(amount),
            "currency": CURRENCY,
            "merchant_reference": merchant_reference,
            "customer": {
                "first_name": first_name,
                "last_name": last_name,
                "email": (fine_owner.email or "").strip(),
            },
            "return_url": return_url,
            "meta": {
                "fine_id": str(fine.pk),
                "payment_id": str(payment.pk),
            },
            "customization": {
                "title": "Library Fine Payment",
                "description": f"Payment for Fine #{fine.pk}",
            },
        }

        # Add a phone number only when it is available.
        phone = (getattr(fine_owner, "phone", "") or "").strip()

        if phone:
            # Convert Ethiopian local format to international format.
            if phone.startswith("0") and len(phone) == 10:
                phone = "251" + phone[1:]
            elif phone.startswith("+"):
                phone = phone[1:]

            payload["customer"]["phone_number"] = phone

    # Step 2: Send the initialization request to Chapa.
    try:
        response = requests.post(
            CHAPA_INITIALIZE_URL,
            json=payload,
            headers=_get_headers(
                idempotency_key=str(uuid.uuid4())
            ),
            timeout=REQUEST_TIMEOUT,
        )

        result = _response_json(response)

        if not response.ok:
            error_message = (
                result.get("message")
                or f"Chapa returned HTTP {response.status_code}."
            )
            _mark_payment_failed(payment.pk, error_message)

            logger.error(
                "Chapa initialization rejected: HTTP %s; response: %s",
                response.status_code,
                result,
            )

            raise ChapaPaymentError(
                f"Chapa initialization failed: {error_message}"
            )

    except requests.RequestException as exc:
        logger.exception("Chapa initialization network error.")
        _mark_payment_failed(
            payment.pk,
            "Could not connect to Chapa.",
        )
        raise ChapaPaymentError(
            "Unable to connect to Chapa. Check your internet connection "
            "and try again."
        ) from exc

    except ChapaPaymentError:
        raise

    # Step 3: Extract and validate the checkout URL.
    data = result.get("data") or {}

    if not isinstance(data, dict):
        data = {}

    checkout_url = data.get("checkout_url")

    if (
        result.get("status") != "success"
        or not isinstance(checkout_url, str)
        or not checkout_url.startswith("https://")
    ):
        message = result.get(
            "message",
            "Chapa did not return a valid checkout URL.",
        )

        _mark_payment_failed(payment.pk, message)

        logger.error(
            "Invalid Chapa initialization response: %s",
            result,
        )

        raise ChapaPaymentError(
            f"Chapa could not initialize the payment: {message}"
        )

    # Step 4: Save the checkout URL.
    with transaction.atomic():
        saved_payment = (
            FinePayment.objects
            .select_for_update()
            .get(pk=payment.pk)
        )

        saved_payment.checkout_url = checkout_url
        saved_payment.provider_response = {
            "message": result.get("message", ""),
            "status": result.get("status"),
            "merchant_reference": merchant_reference,
        }

        saved_payment.save(
            update_fields=[
                "checkout_url",
                "provider_response",
                "updated_at",
            ]
        )

    return saved_payment


def verify_fine_payment(*, tx_ref, user=None):
    """
    Verify a Chapa v2 payment using the merchant reference.

    The fine is updated only if Chapa confirms:
    - data.status == SUCCESS
    - merchant_reference matches
    - amount matches (converted from cents)
    - currency matches
    """

    if not tx_ref:
        raise ChapaPaymentError(
            "Payment reference is required."
        )

    payment_query = FinePayment.objects.filter(
        tx_ref=tx_ref,
        provider=FinePayment.Provider.CHAPA,
    )

    if user is not None:
        payment_query = payment_query.filter(user=user)

    payment = (
        payment_query
        .select_related("fine")
        .first()
    )

    if payment is None:
        raise ChapaPaymentError(
            "Payment transaction not found."
        )

    if payment.user_id != payment.fine.user_id:
        raise ChapaPaymentError(
            "Payment user does not match the fine owner."
        )

    # Do not apply the same payment twice.
    if payment.status == FinePayment.Status.SUCCESSFUL:
        return payment

    # Step 1: Ask Chapa to verify using our merchant reference.
    verify_url = (
        f"{CHAPA_VERIFY_URL}/"
        f"{payment.tx_ref}/verify"
    )

    try:
        response = requests.get(
            verify_url,
            headers=_get_headers(),
            timeout=REQUEST_TIMEOUT,
        )

        result = _response_json(response)

        if not response.ok:
            message = (
                result.get("message")
                or f"Chapa returned HTTP {response.status_code}."
            )

            logger.error(
                "Chapa verification rejected: HTTP %s; response: %s",
                response.status_code,
                result,
            )

            raise ChapaPaymentError(
                f"Chapa verification failed: {message}"
            )

    except requests.RequestException as exc:
        logger.exception("Chapa verification network error.")
        raise ChapaPaymentError(
            "Unable to verify payment with Chapa. Please try again."
        ) from exc

    except ChapaPaymentError:
        raise

    # Step 2: Read the v2 verification response.
    data = result.get("data") or {}

    if not isinstance(data, dict):
        raise ChapaPaymentError(
            "Chapa returned an invalid verification response."
        )

    if result.get("status") != "success":
        raise ChapaPaymentError(
            result.get(
                "message",
                "Chapa could not verify this payment.",
            )
        )

    # In v2, payment status is inside data.status.
    provider_status = str(
        data.get("status", "")
    ).upper()

    if provider_status != "SUCCESS":
        if provider_status in {
            "FAILED",
            "CANCELLED",
            "BLOCKED",
            "INCOMPLETE",
        }:
            payment.status = FinePayment.Status.FAILED
            payment.provider_response = {
                "verification_status": provider_status,
                "message": result.get("message", ""),
            }
            payment.save(
                update_fields=[
                    "status",
                    "provider_response",
                    "updated_at",
                ]
            )

        raise ChapaPaymentError(
            f"Payment is not successful. Chapa status: "
            f"{provider_status or 'UNKNOWN'}."
        )

    # Step 3: Check the merchant reference.
    returned_reference = data.get("merchant_reference")

    if returned_reference != payment.tx_ref:
        raise ChapaPaymentError(
            "Merchant reference does not match this payment."
        )

    # Step 4: Check the currency.
    returned_currency = str(
        data.get("currency", "")
    ).upper()

    if returned_currency != payment.currency.upper():
        raise ChapaPaymentError(
            "Payment currency does not match."
        )

    # Step 5: Chapa v2 amount is in cents.
    returned_amount = _from_chapa_cents(
        data.get("amount")
    )

    if returned_amount != payment.amount:
        raise ChapaPaymentError(
            "Payment amount does not match the expected amount."
        )

    chapa_reference = str(
        data.get("chapa_reference") or ""
    )

    # Step 6: Apply the successful payment atomically.
    with transaction.atomic():
        locked_payment = (
            FinePayment.objects
            .select_for_update()
            .get(pk=payment.pk)
        )

        if locked_payment.status == FinePayment.Status.SUCCESSFUL:
            return locked_payment

        locked_fine = (
            Fine.objects
            .select_for_update()
            .get(pk=locked_payment.fine_id)
        )

        if locked_payment.user_id != locked_fine.user_id:
            raise ChapaPaymentError(
                "Payment user does not match the fine owner."
            )

        if (
            locked_fine.paid_amount + locked_payment.amount
            > locked_fine.amount
        ):
            raise ChapaPaymentError(
                "Payment would exceed the fine amount. "
                "Manual review is required."
            )

        # Record the successful payment.
        locked_payment.status = FinePayment.Status.SUCCESSFUL
        locked_payment.provider_reference = chapa_reference
        locked_payment.provider_response = {
            "verification_status": provider_status,
            "chapa_reference": chapa_reference,
            "merchant_reference": returned_reference,
            "currency": returned_currency,
            "amount_cents": data.get("amount"),
            "payment_method": data.get("payment_method"),
            "processor_reference": data.get("processor_reference"),
        }
        locked_payment.verified_at = timezone.now()

        locked_payment.save(
            update_fields=[
                "status",
                "provider_reference",
                "provider_response",
                "verified_at",
                "updated_at",
            ]
        )

        # Update the fine balance.
        locked_fine.paid_amount += locked_payment.amount

        if locked_fine.paid_amount >= locked_fine.amount:
            locked_fine.paid_amount = locked_fine.amount
            locked_fine.status = Fine.Status.PAID
        else:
            locked_fine.status = Fine.Status.PARTIALLY_PAID

        locked_fine.save(
            update_fields=[
                "paid_amount",
                "status",
                "updated_at",
            ]
        )

        # Keep the linked borrowing record synchronized.
        linked_borrow = (
            locked_fine.overdue_borrow_record
            or locked_fine.borrow_record
        )

        if linked_borrow is not None:
            borrow_update_fields = []

            if (
                locked_fine.overdue_borrow_record_id
                or locked_fine.reason == Fine.Reason.OVERDUE
            ):
                linked_borrow.fine = locked_fine.outstanding_balance
                borrow_update_fields.append("fine")

            if locked_fine.status == Fine.Status.PAID:
                has_open_fines = (
                    Fine.objects
                    .filter(
                        Q(borrow_record_id=linked_borrow.pk)
                        | Q(overdue_borrow_record_id=linked_borrow.pk)
                    )
                    .exclude(
                        status__in=[
                            Fine.Status.PAID,
                            Fine.Status.WAIVED,
                        ]
                    )
                    .exists()
                )

                if not has_open_fines:
                    if (
                        linked_borrow.damage_status == "lost"
                        or locked_fine.reason == Fine.Reason.LOST
                    ):
                        linked_borrow.status = "returned"

                        if not linked_borrow.return_date:
                            linked_borrow.return_date = timezone.localdate()
                            borrow_update_fields.append("return_date")

                        borrow_update_fields.append("status")

                    elif linked_borrow.status == "awaiting_payment":
                        linked_borrow.status = "ready_to_return"
                        borrow_update_fields.append("status")

            if borrow_update_fields:
                linked_borrow.save(
                    update_fields=borrow_update_fields
                )

        # Generate and attach the PDF receipt before notifications run.
        locked_payment.fine = locked_fine
        attach_payment_receipt_pdf(locked_payment)

        # Notify only after the database transaction commits.
        transaction.on_commit(
            lambda payment_id=locked_payment.pk:
                _send_payment_notifications(payment_id)
        )

        return locked_payment
