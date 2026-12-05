import hashlib
import io
import logging
from functools import lru_cache
from pathlib import Path
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.utils import timezone
from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

logger = logging.getLogger(__name__)

MAU_SEAL_VERSION = "1.0"
MAU_METADATA_KEY = "/MAUSealApplied"
MAU_VERSION_KEY = "/MAUSealVersion"

ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets"
DEFAULT_SEAL_PNG = ASSETS_DIR / "mau_seal.png"
FALLBACK_SEAL_JPG = ASSETS_DIR / "mau_seal_original.jpg"


def get_active_seal_record():
    """Return the active UniversitySeal DB record if one exists."""
    try:
        from apps.books.models import UniversitySeal
        return UniversitySeal.objects.filter(is_active=True).order_by("-created_at").first()
    except Exception:
        return None


def get_active_seal_label() -> str:
    """Return the short label (e.g. 'MAU' or 'UoG') for the active university seal."""
    record = get_active_seal_record()
    if record and record.short_label:
        return record.short_label.strip()
    return "MAU"


def get_active_seal_name() -> str:
    """Return the full institution name for the active university seal."""
    record = get_active_seal_record()
    if record and record.name:
        return record.name.strip()
    return "Mekdela Amba University"


def clear_seal_cache():
    """No-op: seal bytes are read dynamically from the active seal path."""
    pass


def get_mau_seal_image_path() -> Path:
    """Return path to the active official university seal image (or default MAU PNG)."""
    record = get_active_seal_record()
    if record and record.image:
        try:
            seal_file = Path(record.image.path)
            if seal_file.exists():
                return seal_file
        except Exception:
            pass

    if DEFAULT_SEAL_PNG.exists():
        return DEFAULT_SEAL_PNG

    candidates = [
        Path(settings.BASE_DIR) / "static" / "images" / "mau_seal.png",
        Path(settings.BASE_DIR) / "apps" / "books" / "assets" / "mau_seal.png",
        Path(settings.BASE_DIR).parent / "frontend" / "public" / "images" / "mau_seal.png",
    ]
    for candidate in candidates:
        if candidate.exists():
            return candidate

    if FALLBACK_SEAL_JPG.exists():
        DEFAULT_SEAL_PNG.parent.mkdir(parents=True, exist_ok=True)
        _convert_jpg_to_transparent_png(FALLBACK_SEAL_JPG, DEFAULT_SEAL_PNG)
        return DEFAULT_SEAL_PNG

    raise FileNotFoundError("MAU university seal asset not found.")


def _convert_jpg_to_transparent_png(src_path: Path, dst_path: Path):
    """Convert white-background emblem JPG to transparent RGBA PNG."""
    img = Image.open(src_path).convert("RGBA")
    pixels = img.getdata()
    new_pixels = []
    for r, g, b, a in pixels:
        if r > 240 and g > 240 and b > 240:
            new_pixels.append((255, 255, 255, 0))
        else:
            new_pixels.append((r, g, b, a))
    img.putdata(new_pixels)
    img.save(dst_path, "PNG")


def _get_watermark_seal_png_bytes(opacity: float = 0.86) -> tuple[bytes, int, int]:
    """
    Prepare a crisp transparent RGBA PNG copy of the MAU seal with controlled
    opacity so underlying document text remains legible while preserving colors
    and details.
    """
    seal_path = get_mau_seal_image_path()
    img = Image.open(seal_path).convert("RGBA")
    width, height = img.size

    if 0.0 < opacity < 1.0:
        r, g, b, a = img.split()
        a = a.point(lambda px: int(px * opacity))
        img = Image.merge("RGBA", (r, g, b, a))

    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue(), width, height


def compute_file_sha256(file_field) -> str:
    if not file_field:
        return ""
    hasher = hashlib.sha256()
    try:
        current_pos = file_field.tell()
    except Exception:
        current_pos = None

    try:
        file_field.open("rb")
        for chunk in iter(lambda: file_field.read(65536), b""):
            hasher.update(chunk)
    finally:
        if current_pos is not None:
            try:
                file_field.seek(current_pos)
            except Exception:
                pass
        else:
            try:
                file_field.close()
            except Exception:
                pass

    return hasher.hexdigest()


def validate_pdf_upload(uploaded_file) -> int:
    """
    Validate that uploaded file is a readable non-encrypted PDF.
    Returns page count or raises ValueError.
    """
    name = getattr(uploaded_file, "name", "").lower()
    if not name.endswith(".pdf"):
        raise ValueError("Only PDF documents (.pdf) can be attached as book files.")

    try:
        pos = uploaded_file.tell()
    except Exception:
        pos = None

    try:
        uploaded_file.open("rb")
        raw_bytes = uploaded_file.read()
    finally:
        if pos is not None:
            try:
                uploaded_file.seek(pos)
            except Exception:
                pass

    if not raw_bytes.strip().startswith(b"%PDF"):
        raise ValueError("The uploaded file is not a valid PDF document.")

    try:
        reader = PdfReader(io.BytesIO(raw_bytes))
        if reader.is_encrypted:
            result = reader.decrypt("")
            if result == 0:
                raise ValueError(
                    "Password-protected encrypted PDFs cannot be processed. Please upload an unlocked PDF."
                )
        page_count = len(reader.pages)
        if page_count < 1:
            raise ValueError("The uploaded PDF contains no pages.")
        return page_count
    except ValueError:
        raise
    except (PdfReadError, Exception) as exc:
        raise ValueError(f"Invalid or corrupted PDF file: {exc}") from exc


def _build_seal_overlay_pdf(
    box_left: float,
    box_bottom: float,
    page_width: float,
    page_height: float,
) -> bytes:
    """
    Create a single-page transparent PDF overlay containing:
    1. Top-left corner: MAU university emblem.
    2. Bottom-right corner: MAU university seal/emblem with MAU identification beneath it.

    Positioned inside standard outer margins so book text, images, and page numbers
    remain unobstructed.
    """
    seal_png_bytes, img_w, img_h = _get_watermark_seal_png_bytes(opacity=0.86)
    aspect = img_w / float(img_h or 1)

    min_dim = max(min(page_width, page_height), 120.0)
    margin_x = max(10.0, min(18.0, min_dim * 0.025))
    margin_y = max(9.0, min(15.0, min_dim * 0.022))

    # Top-left emblem dimensions
    top_h = max(22.0, min(38.0, min_dim * 0.062))
    top_w = top_h * aspect

    # Bottom-right seal dimensions
    bot_h = max(20.0, min(34.0, min_dim * 0.056))
    bot_w = bot_h * aspect

    title_font_size = max(6.0, min(8.8, bot_h * 0.25))
    sub_font_size = max(4.2, min(5.8, bot_h * 0.165))
    line_gap = max(1.5, bot_h * 0.06)

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(page_width, page_height))
    image_reader = ImageReader(io.BytesIO(seal_png_bytes))

    # --- 1. Top-left corner emblem ---
    top_x = box_left + margin_x
    top_y = box_bottom + page_height - margin_y - top_h
    c.drawImage(image_reader, top_x, top_y, width=top_w, height=top_h, mask="auto", preserveAspectRatio=True)

    # --- 2. Bottom-right corner seal with university identification ---
    title_text = get_active_seal_label()
    sub_text = get_active_seal_name()
    title_w = c.stringWidth(title_text, "Helvetica-Bold", title_font_size)
    sub_w = c.stringWidth(sub_text, "Helvetica", sub_font_size)
    block_w = max(bot_w, title_w, sub_w)

    block_right_x = box_left + page_width - margin_x
    block_center_x = block_right_x - (block_w / 2.0)

    sub_y = box_bottom + margin_y
    title_y = sub_y + sub_font_size + line_gap
    bot_img_y = title_y + title_font_size + line_gap
    bot_img_x = block_center_x - (bot_w / 2.0)

    c.drawImage(image_reader, bot_img_x, bot_img_y, width=bot_w, height=bot_h, mask="auto", preserveAspectRatio=True)

    c.saveState()
    try:
        c.setFillAlpha(0.88)
    except Exception:
        pass

    c.setFillColor(HexColor("#0b4ea2"))
    c.setFont("Helvetica-Bold", title_font_size)
    c.drawCentredString(block_center_x, title_y, title_text)

    c.setFillColor(HexColor("#1e3a5f"))
    c.setFont("Helvetica", sub_font_size)
    c.drawCentredString(block_center_x, sub_y, sub_text)

    c.restoreState()
    c.showPage()
    c.save()
    return buf.getvalue()


def apply_mau_seal_to_pdf(pdf_bytes: bytes, force: bool = False) -> tuple[bytes, int, bool]:
    """
    Apply the MAU university seal to every page of `pdf_bytes`.
    Returns `(output_bytes, page_count, was_newly_stamped)`.

    If the PDF already carries our `/MAUSealApplied` marker for the current version,
    returns the original bytes untouched to avoid adding duplicate seals.
    """
    reader = PdfReader(io.BytesIO(pdf_bytes))
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception:
            raise ValueError("Cannot watermark password-encrypted PDF.")

    page_count = len(reader.pages)
    if page_count < 1:
        raise ValueError("PDF has zero pages.")

    metadata = reader.metadata or {}
    if (
        not force
        and metadata.get(MAU_METADATA_KEY) == "true"
        and metadata.get(MAU_VERSION_KEY) == MAU_SEAL_VERSION
        and metadata.get("/MAUInstitution") == get_active_seal_name()
    ):
        # Already watermarked with current version and active institution
        return pdf_bytes, page_count, False

    writer = PdfWriter(clone_from=io.BytesIO(pdf_bytes))
    overlay_cache = {}

    for page in writer.pages:
        try:
            if page.rotation != 0:
                page.transfer_rotation_to_content()
        except Exception:
            pass

        box = page.cropbox or page.mediabox
        box_left = float(box.left)
        box_bottom = float(box.bottom)
        page_width = float(box.width)
        page_height = float(box.height)

        cache_key = (
            round(box_left, 2),
            round(box_bottom, 2),
            round(page_width, 2),
            round(page_height, 2),
        )
        if cache_key not in overlay_cache:
            overlay_bytes = _build_seal_overlay_pdf(
                box_left=box_left,
                box_bottom=box_bottom,
                page_width=page_width,
                page_height=page_height,
            )
            overlay_cache[cache_key] = PdfReader(io.BytesIO(overlay_bytes)).pages[0]

        page.merge_page(overlay_cache[cache_key], over=True)

    clean_meta = {}
    if reader.metadata:
        for k, v in reader.metadata.items():
            if isinstance(v, str):
                clean_meta[str(k)] = v

    clean_meta[MAU_METADATA_KEY] = "true"
    clean_meta[MAU_VERSION_KEY] = MAU_SEAL_VERSION
    clean_meta["/MAUInstitution"] = get_active_seal_name()
    writer.add_metadata(clean_meta)

    out_buf = io.BytesIO()
    writer.write(out_buf)
    out_bytes = out_buf.getvalue()

    verify_reader = PdfReader(io.BytesIO(out_bytes))
    if len(verify_reader.pages) != page_count:
        raise RuntimeError("Watermarked PDF page count mismatch.")

    return out_bytes, page_count, True


def process_book_pdf_watermark(book, force: bool = False) -> bool:
    """
    Generate or refresh `book.watermarked_pdf` from `book.pdf_file`.
    Returns True if a new watermarked PDF was written, False if skipped/up-to-date.
    """
    if not book.pdf_file:
        return False

    if not default_storage.exists(book.pdf_file.name):
        logger.warning("Book %s pdf_file missing on storage: %s", book.pk, book.pdf_file.name)
        return False

    current_sha256 = compute_file_sha256(book.pdf_file)
    has_existing_watermarked = bool(book.watermarked_pdf and default_storage.exists(book.watermarked_pdf.name))

    if not force and book.is_watermarked and has_existing_watermarked and book.pdf_sha256 == current_sha256:
        return False

    try:
        with book.pdf_file.open("rb") as f:
            raw_bytes = f.read()
    except Exception as exc:
        logger.warning("Failed to read book %s pdf_file: %s", book.pk, exc)
        return False

    try:
        sealed_bytes, page_count, _ = apply_mau_seal_to_pdf(raw_bytes, force=force)
    except Exception as exc:
        logger.error("Watermark generation failed for book %s: %s", book.pk, exc)
        return False

    src_stem = Path(book.pdf_file.name).stem
    target_filename = f"{src_stem}_mau_sealed.pdf"

    old_name = book.watermarked_pdf.name if book.watermarked_pdf else None
    if old_name and default_storage.exists(old_name):
        try:
            default_storage.delete(old_name)
        except Exception:
            pass

    now = timezone.now()
    book.watermarked_pdf.save(target_filename, ContentFile(sealed_bytes), save=False)
    book.is_watermarked = True
    book.pdf_page_count = page_count
    book.pdf_sha256 = current_sha256
    book.watermarked_at = now

    from apps.books.models import Book
    Book.objects.filter(pk=book.pk).update(
        watermarked_pdf=book.watermarked_pdf.name,
        is_watermarked=True,
        pdf_page_count=page_count,
        pdf_sha256=current_sha256,
        watermarked_at=now,
    )
    return True
