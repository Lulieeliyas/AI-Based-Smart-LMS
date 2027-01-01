import re
from collections import Counter
from typing import Any, Dict, List, Optional

from django.db.models import Q

from apps.ai_recommendations.models import UserBookInteraction, UserDigitalInteraction
from apps.books.models import Rating
from apps.borrowing.models import BorrowRecord
from apps.digital_resources.models import DigitalResource

INTERACTION_WEIGHTS = {
    "favorite": 4.0,
    "share": 3.0,
    "download": 2.5,
    "view": 1.5,
}

STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "into", "about",
    "your", "book", "video", "audio", "pdf", "resource", "guide", "part",
}


def _tokenize(text: str) -> set:
    if not text:
        return set()
    return {
        tok
        for tok in re.findall(r"[a-z0-9]{3,}", text.lower())
        if tok not in STOPWORDS
    }


def _accessible_digital_queryset(user: Any = None, resource_type: Optional[str] = None):
    qs = DigitalResource.objects.filter(quality_status="verified").select_related("category")
    role = str(getattr(user, "role", "")).lower() if user and getattr(user, "is_authenticated", False) else ""

    if not user or not getattr(user, "is_authenticated", False) or role == "guest":
        qs = qs.filter(access_level="public")

    if resource_type and resource_type != "all":
        if resource_type == "video":
            qs = qs.filter(resource_type__in=["video", "youtube"])
        else:
            qs = qs.filter(resource_type=resource_type)

    return qs


def recommend_digital_resources(
    user: Any = None,
    top_n: int = 8,
    resource_type: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Recommend digital resources (videos, audio, PDFs, e-books, etc.) based on
    what the user has viewed, liked/favorited, shared, or downloaded, as well as
    their book reading categories. Falls back to popular verified resources.
    """
    candidates = list(_accessible_digital_queryset(user=user, resource_type=resource_type))
    if not candidates:
        return []

    type_weights: Counter = Counter()
    category_weights: Counter = Counter()
    keyword_weights: Counter = Counter()
    interacted_ids = set()

    if user and getattr(user, "is_authenticated", False):
        digital_interactions = list(
            UserDigitalInteraction.objects.filter(user=user)
            .select_related("resource", "resource__category")
            .order_by("-created_at")[:100]
        )
        for inter in digital_interactions:
            res = inter.resource
            w = INTERACTION_WEIGHTS.get(inter.interaction_type, 1.0)
            interacted_ids.add(res.id)
            norm_type = "video" if res.resource_type in ("video", "youtube") else res.resource_type
            type_weights[norm_type] += w
            if res.category_id and res.category:
                category_weights[res.category.name.lower()] += w
            for tok in _tokenize(f"{res.title} {res.description}"):
                keyword_weights[tok] += w

        # Also incorporate the user's book categories (borrowed, rated, or favorited/viewed)
        book_cats = list(
            BorrowRecord.objects.filter(user=user, book__category__isnull=False)
            .values_list("book__category__name", flat=True)[:25]
        )
        book_cats += list(
            UserBookInteraction.objects.filter(user=user, book__category__isnull=False)
            .values_list("book__category__name", flat=True)[:25]
        )
        book_cats += list(
            Rating.objects.filter(user=user, score__gte=4, book__category__isnull=False)
            .values_list("book__category__name", flat=True)[:20]
        )
        for cat_name in book_cats:
            if cat_name:
                category_weights[cat_name.lower()] += 1.5

    has_profile = bool(type_weights or category_weights or keyword_weights)
    max_pop = max(
        ((r.views_count or 0) + (r.downloads_count or 0) * 2) for r in candidates
    ) or 1

    scored = []
    for res in candidates:
        pop_raw = (res.views_count or 0) + (res.downloads_count or 0) * 2
        pop_score = pop_raw / max_pop

        norm_type = "video" if res.resource_type in ("video", "youtube") else res.resource_type
        type_score = type_weights.get(norm_type, 0.0)
        cat_name = res.category.name.lower() if res.category_id and res.category else ""
        cat_score = category_weights.get(cat_name, 0.0) if cat_name else 0.0

        res_tokens = _tokenize(f"{res.title} {res.description}")
        kw_score = sum(keyword_weights.get(tok, 0.0) for tok in res_tokens)

        # Prefer fresh items the user hasn't already interacted with, while still
        # allowing liked/viewed types/categories to boost similar items.
        novelty_bonus = 0.25 if (has_profile and res.id not in interacted_ids) else 0.0
        total_score = (
            (type_score * 1.4)
            + (cat_score * 1.6)
            + (min(kw_score, 12.0) * 0.4)
            + (pop_score * 1.2)
            + novelty_bonus
        )

        # Build a truthful explanation
        if has_profile and type_score > 0 and cat_score > 0:
            reason = f"Matches your interest in {res.category.name} & {res.get_resource_type_display()}s"
        elif has_profile and type_score > 0:
            reason = f"Because you viewed or liked {res.get_resource_type_display()} resources"
        elif has_profile and cat_score > 0:
            reason = f"Matches your interest in {res.category.name}"
        elif has_profile and kw_score > 0:
            reason = "Similar to digital content you explored"
        else:
            reason = "Popular in the Digital Library"

        scored.append((total_score, res, reason))

    scored.sort(key=lambda item: (item[0], item[1].views_count or 0, item[1].id), reverse=True)

    # If user has interacted with items, prioritize unseen items first, then fill up to top_n
    if has_profile:
        unseen = [item for item in scored if item[1].id not in interacted_ids]
        seen = [item for item in scored if item[1].id in interacted_ids]
        ordered = (unseen + seen)[:top_n]
    else:
        ordered = scored[:top_n]

    max_total = max((item[0] for item in ordered), default=1.0) or 1.0
    return [
        {
            "resource": res,
            "score": round(min(1.0, max(0.05, score / max_total)), 3),
            "reason": reason,
        }
        for score, res, reason in ordered
    ]
