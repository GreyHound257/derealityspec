import io
import os
import re
import uuid
from pathlib import Path
from typing import Iterable, Tuple
from fastapi import HTTPException, UploadFile
from PIL import Image
from core.sanitize import sanitize_svg

MAX_IMAGE_BYTES = 10 * 1024 * 1024   # 10 MB
MAX_PDF_BYTES = 20 * 1024 * 1024     # 20 MB
MAX_SVG_BYTES = 5 * 1024 * 1024      # 5 MB

EXT_BY_KIND = {
    "png": ".png",
    "jpeg": ".jpg",
    "gif": ".gif",
    "webp": ".webp",
    "pdf": ".pdf",
    "svg": ".svg",
}

MIME_BY_KIND = {
    "png": "image/png",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "pdf": "application/pdf",
    "svg": "image/svg+xml",
}


async def read_upload_bounded(file: UploadFile, max_bytes: int) -> bytes:
    """Read UploadFile incrementally and abort immediately if it exceeds max_bytes."""
    chunks: list[bytes] = []
    total = 0
    chunk_size = 256 * 1024
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File too large. Maximum allowed size is {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)
    data = b"".join(chunks)
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    return data


def detect_magic_kind(data: bytes) -> str:
    """Identify true file format purely from magic byte signatures (ignores spoofed headers/extensions)."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"%PDF-"):
        return "pdf"
    head_text = data[:1024].lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    if head_text.startswith(b"<svg") or (head_text.startswith(b"<?xml") and b"<svg" in data[:4096].lower()):
        return "svg"
    return "unknown"


def _strip_image_metadata_and_verify(data: bytes, kind: str) -> bytes:
    """Verify image integrity with Pillow and strip EXIF/GPS metadata from JPEG/PNG/WEBP."""
    if kind in {"pdf", "svg", "gif"}:
        return data
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
        with Image.open(io.BytesIO(data)) as img:
            out = io.BytesIO()
            fmt = {"jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}[kind]
            if fmt == "JPEG" and img.mode in ("RGBA", "P"):
                img = img.convert("RGB")
            # Re-saving without info/exif drops EXIF/GPS metadata while preserving pixels
            clean_img = Image.new(img.mode, img.size)
            clean_img.putdata(list(img.getdata()))
            clean_img.save(out, format=fmt)
            return out.getvalue()
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Corrupted or invalid {kind.upper()} image file.") from exc


async def validate_upload(
    file: UploadFile,
    allowed_kinds: Iterable[str] = ("png", "jpeg", "webp", "pdf"),
    max_bytes: int = MAX_IMAGE_BYTES,
    strip_exif: bool = True,
) -> Tuple[bytes, str, str, str]:
    """
    Validate uploaded bytes against allowed magic-byte file kinds and max size.
    Returns: (clean_bytes, kind, safe_ext, canonical_mime)
    """
    allowed_set = set(allowed_kinds)
    raw = await read_upload_bounded(file, max_bytes=max_bytes)
    kind = detect_magic_kind(raw)

    if kind == "unknown" or kind not in allowed_set:
        allowed_label = ", ".join(sorted(k.upper() for k in allowed_set))
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported or mismatched file content. Allowed formats: {allowed_label}.",
        )

    if kind == "svg":
        try:
            text = raw.decode("utf-8")
            clean_svg = sanitize_svg(text)
            raw = clean_svg.encode("utf-8")
        except (UnicodeDecodeError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=f"Invalid SVG upload: {exc}") from exc
    elif strip_exif and kind in {"png", "jpeg", "webp"}:
        raw = _strip_image_metadata_and_verify(raw, kind)

    return raw, kind, EXT_BY_KIND[kind], MIME_BY_KIND[kind]


def generate_server_filename(prefix: str, ext: str) -> str:
    safe_prefix = re.sub(r"[^a-zA-Z0-9_-]", "", prefix or "file")[:32] or "file"
    safe_ext = ext if ext.startswith(".") else f".{ext}"
    return f"{safe_prefix}_{uuid.uuid4().hex}{safe_ext.lower()}"


def safe_resolve_under(base_dir: Path, filename: str) -> Path:
    """Resolve filename safely under base_dir, rejecting any path traversal attempts."""
    if not filename or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Invalid filename.")
    candidate = (base_dir / filename).resolve()
    base_resolved = base_dir.resolve()
    if candidate.parent != base_resolved or not os.path.commonpath([str(base_resolved), str(candidate)]) == str(base_resolved):
        raise HTTPException(status_code=400, detail="Invalid file path.")
    return candidate
