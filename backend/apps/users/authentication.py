from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication


class SingleSessionJWTAuthentication(JWTAuthentication):
    """
    JWT authentication that enforces a single active session per user.

    When a user signs in from a new browser, ``user.active_session_id`` is
    rotated. Any older token carrying a different (or missing) ``session_id``
    is immediately rejected with ``session_invalidated``.
    """

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        token_session_id = validated_token.get("session_id")

        if user.active_session_id and str(user.active_session_id) != str(token_session_id or ""):
            raise AuthenticationFailed(
                {
                    "detail": _("Your account was signed in from another browser. Please log in again."),
                    "code": "session_invalidated",
                },
                code="session_invalidated",
            )

        return user
