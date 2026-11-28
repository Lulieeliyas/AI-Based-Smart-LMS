
import os
import json
import logging
import urllib.request
from urllib.parse import urlparse
from typing import Optional

logger = logging.getLogger(__name__)

GEMINI_API_HOST = "generativelanguage.googleapis.com"


def generate_grounded_explanation(
    book_title: str,
    book_author: str,
    book_category: str,
    user_context: str,
    score: float,
) -> Optional[str]:
    """
    Optional external AI integration (Gemini).

    Generates a short explanation for a recommended book.
    If the API key is missing or the request fails, returns None
    so the local recommendation explanation can be used.
    """

    gemini_key = os.getenv("GEMINI_API_KEY")

    if not gemini_key:
        return None

    try:
        url = (
            "https://generativelanguage.googleapis.com/"
            "v1beta/models/gemini-1.5-flash:generateContent"
            f"?key={gemini_key}"
        )

        # Validate the destination before making the request.
        parsed_url = urlparse(url)

        if (
            parsed_url.scheme != "https"
            or parsed_url.hostname != GEMINI_API_HOST
        ):
            raise ValueError("Unapproved Gemini API URL")

        prompt = (
            "In 1 short sentence (under 15 words), explain why a reader "
            f"interested in '{user_context}' should read "
            f"'{book_title}' by {book_author} ({book_category})."
        )

        payload = {
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": 0.2,
                "maxOutputTokens": 40,
            },
        }

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        with urllib.request.urlopen(req, timeout=3.0) as resp:  # nosec B310

            data = json.loads(resp.read().decode("utf-8"))

        explanation = (
            data["candidates"][0]["content"]["parts"][0]["text"].strip()
        )

        if explanation:
            return explanation

    except Exception as exc:
        logger.debug(
            "External Gemini explanation unavailable: %s",
            exc,
        )

    return None
