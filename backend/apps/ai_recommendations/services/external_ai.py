
import os
import json
import logging
import urllib.request
from urllib.parse import urlparse
from typing import Optional
from core.ai_services import gemini_client, GEMINI_MODEL

logger = logging.getLogger(__name__)


def _validate_http_url(url: str, allowed_host: Optional[str] = None) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Unsupported URL scheme: {parsed.scheme}")
    if allowed_host and parsed.hostname != allowed_host:
        raise ValueError(f"Unapproved API host: {parsed.hostname}")


def generate_grounded_explanation(
    book_title: str,
    book_author: str,
    book_category: str,
    user_context: str,
    score: float,
) -> Optional[str]:
    """
    Generate an enriched, grounded explanation for why a book is recommended.

    Priority:
    1. Local Ollama
    2. Google Gemini

    Returns None if both AI services fail.
    """
    ollama_host = os.getenv(
        "OLLAMA_HOST",
        "http://127.0.0.1:11434"
    ).rstrip("/")
    ollama_model = os.getenv("OLLAMA_MODEL", "llama3.2")

    prompt = (
        f"In 1 short sentence (under 18 words), explain why a reader interested in "
        f"'{user_context}' should read '{book_title}' by {book_author} "
        f"({book_category}). Directly state the reason without quotation marks."
    )

    try:
        ollama_url = f"{ollama_host}/api/generate"
        _validate_http_url(ollama_url)
        payload = {
            "model": ollama_model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": 0.2,
                "num_predict": 40,
            },
        }

        req = urllib.request.Request(
            ollama_url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=3.5) as resp:  # nosec B310
            data = json.loads(resp.read().decode("utf-8"))
            text = (data.get("response") or "").strip().strip('"')

            if text:
                return text
    except Exception as exc:
        logger.debug("Local Ollama explanation unavailable: %s", exc)

    # 2. Try Google Gemini using the configured SDK
    if gemini_client:
        try:
            gemini_prompt = (
                f"In 1 short sentence (under 15 words), explain why a reader "
                f"interested in '{user_context}' should read '{book_title}' "
                f"by {book_author} ({book_category})."
            )

            response = gemini_client.models.generate_content(
                model=GEMINI_MODEL,
                contents=gemini_prompt,
            )
            explanation = (response.text or "").strip()

            if explanation:
                return explanation
        except Exception as exc:
            logger.warning("Gemini explanation error: %s", exc)

    return None
