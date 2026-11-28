import os
import json
import logging
import urllib.request
from urllib.parse import urlparse
from typing import Optional

logger = logging.getLogger(__name__)

GEMINI_API_HOST = "generativelanguage.googleapis.com"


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

    Supported AI Backends (in priority order):
    1. Local Ollama (llama3.2 or custom model).
    2. Google Gemini API (if GEMINI_API_KEY is configured).
    """
    ollama_host = os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
    ollama_model = os.getenv("OLLAMA_MODEL", "llama3.2")

    try:
        ollama_url = f"{ollama_host}/api/generate"
        _validate_http_url(ollama_url)
        prompt = (
            f"In 1 short sentence (under 18 words), explain why a reader interested in "
            f"'{user_context}' should read '{book_title}' by {book_author} ({book_category}). "
            f"Directly state the reason without quotation marks or conversational preamble."
        )
        payload = {
            "model": ollama_model,
            "prompt": prompt,
            "stream": False,
            "options": {"temperature": 0.2, "num_predict": 40},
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

    gemini_key = os.getenv("GEMINI_API_KEY")
    if gemini_key:
        try:
            url = (
                "https://generativelanguage.googleapis.com/"
                "v1beta/models/gemini-1.5-flash:generateContent"
                f"?key={gemini_key}"
            )
            _validate_http_url(url, allowed_host=GEMINI_API_HOST)
            prompt = (
                f"In 1 short sentence (under 15 words), explain why a reader interested in "
                f"'{user_context}' should read '{book_title}' by {book_author} ({book_category})."
            )
            payload = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 40},
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3.0) as resp:  # nosec B310
                data = json.loads(resp.read().decode("utf-8"))
                text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                if text:
                    return text
        except Exception as exc:
            logger.debug("External Gemini explanation unavailable: %s", exc)

    return None
