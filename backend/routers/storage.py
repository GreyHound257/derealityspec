import asyncio
import mimetypes
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession
from core.config import GOOGLE_DRIVE_FOLDER_ID, PRIVATE_UPLOAD_DIR, UPLOAD_DIR
from core.database import get_db
from core.gdrive import (
    find_drive_file_by_name,
    get_gdrive_auth_mode,
    is_gdrive_configured,
    is_gdrive_write_capable,
    list_drive_files,
    read_bytes_from_drive_checked,
    try_overwrite_drive_file,
    try_upload_bytes_to_drive,
)
from core.rate_limit import limit_upload
from core.security import get_current_user, has_permission
from core.uploads import MAX_PDF_BYTES, validate_upload
from models.all import User

router = APIRouter()

ALLOWED_SUBFOLDERS = {"documents", "estates", "events", "brochures", "cms", "avatars", "receipts", "letterheads", "branding"}
PRIVATE_VIEW_PERMS = (
    "approve_payments",
    "payment_authorization",
    "can_manage_payments",
    "can_manage_events",
    "accountant",
    "admin_manager",
    "director",
)


def _safe_filename(name: str) -> str:
    base = Path(name).name.strip()
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", base) or "upload.bin"


def _safe_subfolder(subfolder: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", (subfolder or "documents").lower()) or "documents"
    if cleaned not in ALLOWED_SUBFOLDERS:
        raise HTTPException(status_code=400, detail="Unsupported target folder.")
    return cleaned


def _local_dir(subfolder: str) -> Path:
    safe_sub = _safe_subfolder(subfolder)
    base = PRIVATE_UPLOAD_DIR if safe_sub == "receipts" else UPLOAD_DIR
    d = base / safe_sub
    d.mkdir(parents=True, exist_ok=True)
    return d


def _suggest_rename(filename: str, existing_names: set[str]) -> str:
    p = Path(filename)
    stem, suffix = p.stem, p.suffix
    idx = 1
    while True:
        candidate = f"{stem} ({idx}){suffix}"
        if candidate.lower() not in existing_names:
            return candidate
        idx += 1


def _collect_existing_info(filename: str, subfolder: str) -> dict:
    safe_name = _safe_filename(filename)
    safe_sub = _safe_subfolder(subfolder)
    local_dir = _local_dir(safe_sub)
    existing_names = {f.name.lower() for f in local_dir.iterdir() if f.is_file()}

    drive_match = None
    if is_gdrive_configured():
        try:
            drive_match = find_drive_file_by_name(safe_name, subfolder=safe_sub)
        except Exception:
            drive_match = None

    local_path = local_dir / safe_name
    if (drive_match or (local_path.exists() and local_path.is_file())) and is_gdrive_configured():
        try:
            for item in list_drive_files(limit=100):
                if item.get("name"):
                    existing_names.add(str(item["name"]).lower())
        except Exception:
            pass
    if drive_match:
        return {
            "exists": True,
            "location": "google_drive",
            "existing_file": {
                "id": drive_match["id"],
                "name": drive_match["name"],
                "size": int(drive_match.get("size") or 0),
                "mimeType": drive_match.get("mimeType") or "application/octet-stream",
                "modifiedTime": drive_match.get("modifiedTime") or drive_match.get("createdTime"),
                "view_url": f"/api/v1/storage/drive/{drive_match['id']}",
                "webViewLink": drive_match.get("webViewLink"),
            },
            "suggested_rename": _suggest_rename(safe_name, existing_names),
        }

    if local_path.exists() and local_path.is_file():
        stat = local_path.stat()
        mime = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
        view_url = (
            f"/api/v1/payments/receipts/local/{safe_name}"
            if safe_sub == "receipts"
            else f"/uploads/{safe_sub}/{safe_name}"
        )
        return {
            "exists": True,
            "location": "local",
            "existing_file": {
                "id": f"local:{safe_sub}/{safe_name}",
                "name": safe_name,
                "size": stat.st_size,
                "mimeType": mime,
                "modifiedTime": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                "view_url": view_url,
                "webViewLink": None,
            },
            "suggested_rename": _suggest_rename(safe_name, existing_names),
        }

    return {"exists": False, "location": None, "existing_file": None, "suggested_rename": safe_name}


def _list_local_files(limit: int = 50, include_private_receipts: bool = False) -> list[dict]:
    items = []
    roots = [UPLOAD_DIR] + ([PRIVATE_UPLOAD_DIR] if include_private_receipts else [])
    for base in roots:
        if not base.exists():
            continue
        for root, _, files in os.walk(base):
            rel = Path(root).relative_to(base)
            folder = str(rel).replace("\\", "/") if str(rel) != "." else "root"
            if folder == "receipts" and not include_private_receipts:
                continue
            for fname in files:
                fpath = Path(root) / fname
                stat = fpath.stat()
                if folder == "receipts":
                    url_path = f"/api/v1/payments/receipts/local/{fname}"
                elif folder != "root":
                    url_path = f"/uploads/{folder}/{fname}"
                else:
                    url_path = f"/uploads/{fname}"
                items.append({
                    "id": f"local:{folder}/{fname}",
                    "name": fname,
                    "mimeType": mimetypes.guess_type(fname)[0] or "application/octet-stream",
                    "size": str(stat.st_size),
                    "folder": folder,
                    "storage": "local",
                    "proxy_url": url_path,
                    "createdTime": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                })
    items.sort(key=lambda x: x["createdTime"], reverse=True)
    return items[:limit]


@router.get("/status")
async def get_storage_status(current_user: User = Depends(get_current_user)):
    """Report Google Drive status, auth mode, and whether Service Account quota restrictions apply."""
    configured = is_gdrive_configured()
    auth_mode = get_gdrive_auth_mode()
    writable, note = await asyncio.to_thread(is_gdrive_write_capable)
    return {
        "mode": "google_drive" if configured else "local",
        "gdrive_configured": configured,
        "gdrive_writable": writable,
        "auth_mode": auth_mode,
        "folder_id": GOOGLE_DRIVE_FOLDER_ID if configured else None,
        "note": note if configured else None,
    }


@router.get("/drive/files")
async def list_google_drive_files(current_user: User = Depends(get_current_user)):
    """List files in Google Drive and local uploads (excluding private receipts unless authorized)."""
    can_view_receipts = has_permission(current_user, *PRIVATE_VIEW_PERMS)
    local_files = _list_local_files(limit=50, include_private_receipts=can_view_receipts)
    drive_files = []
    drive_error = None
    configured = is_gdrive_configured()
    if configured:
        try:
            raw_drive = await asyncio.to_thread(list_drive_files, 50)
            for f in raw_drive:
                folder = (f.get("folder") or "").lower()
                if folder == "receipts" and not can_view_receipts:
                    continue
                drive_files.append({
                    **f,
                    "storage": "google_drive",
                    "proxy_url": f"/api/v1/storage/drive/{f['id']}",
                })
        except Exception as exc:
            drive_error = str(exc)[:200]

    combined = [*drive_files, *local_files]
    return {
        "configured": configured,
        "drive_error": drive_error,
        "drive_count": len(drive_files),
        "local_count": len(local_files),
        "files": combined,
    }


@router.post("/check-conflict")
async def check_file_conflict(
    filename: str = Form(...),
    subfolder: str = Form("documents"),
    current_user: User = Depends(get_current_user),
):
    """Check whether a file with this name already exists in Google Drive or local uploads."""
    safe_sub = _safe_subfolder(subfolder)
    return await asyncio.to_thread(_collect_existing_info, filename, safe_sub)


@router.get("/drive/{file_id}")
async def read_google_drive_file(
    file_id: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    """Stream Drive files contained in the app root; strictly require auth + permission for private receipts."""
    if not is_gdrive_configured():
        raise HTTPException(status_code=503, detail="Google Drive storage is not configured")
    if not re.fullmatch(r"[A-Za-z0-9_-]{8,128}", file_id):
        raise HTTPException(status_code=400, detail="Invalid file identifier.")

    try:
        content, mime_type, filename, is_private = await asyncio.to_thread(read_bytes_from_drive_checked, file_id)
    except PermissionError:
        raise HTTPException(status_code=403, detail="Access denied.")
    except Exception:
        raise HTTPException(status_code=404, detail="File not found.")

    if is_private:
        user = await get_current_user(request, db)
        if not has_permission(user, *PRIVATE_VIEW_PERMS):
            raise HTTPException(status_code=403, detail="Insufficient permissions to view private receipt files.")

    safe_disp_name = _safe_filename(filename)
    headers = {
        "Content-Disposition": f'inline; filename="{safe_disp_name}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store" if is_private else "public, max-age=3600",
    }
    if mime_type == "image/svg+xml" or safe_disp_name.lower().endswith(".svg"):
        headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'"

    return Response(content=content, media_type=mime_type, headers=headers)


@router.post("/drive/upload", dependencies=[Depends(limit_upload)])
async def upload_to_drive_endpoint(
    file: UploadFile = File(...),
    subfolder: str = Form("documents"),
    conflict_action: str = Form("ask"),  # ask | rename | overwrite
    custom_name: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """Upload a validated file (magic-byte + size + EXIF-stripped) to Google Drive or isolated local storage."""
    if conflict_action not in {"ask", "rename", "overwrite"}:
        raise HTTPException(status_code=400, detail="Invalid conflict_action.")

    safe_sub = _safe_subfolder(subfolder)
    clean_bytes, _kind, safe_ext, canonical_mime = await validate_upload(
        file,
        allowed_kinds=("png", "jpeg", "gif", "webp", "pdf", "svg"),
        max_bytes=MAX_PDF_BYTES,
        strip_exif=True,
    )

    raw_name = custom_name.strip() if custom_name and custom_name.strip() else (file.filename or f"upload{safe_ext}")
    target_name = _safe_filename(raw_name)
    # Normalize extension to match validated magic bytes
    if Path(target_name).suffix.lower() != safe_ext:
        target_name = f"{Path(target_name).stem}{safe_ext}"

    conflict = await asyncio.to_thread(_collect_existing_info, target_name, safe_sub)
    if conflict["exists"]:
        if conflict_action == "ask":
            return JSONResponse(
                status_code=409,
                content={
                    "detail": f'A file named "{target_name}" already exists.',
                    **conflict,
                },
            )
        if conflict_action == "rename":
            target_name = conflict["suggested_rename"]

    if conflict["exists"] and conflict_action == "overwrite" and conflict["location"] == "google_drive":
        meta, drive_warning = await asyncio.to_thread(
            try_overwrite_drive_file, conflict["existing_file"]["id"], clean_bytes, canonical_mime
        )
        if meta:
            return {
                "storage": "google_drive",
                "action": "overwritten",
                "file_id": meta["id"],
                "filename": meta["name"],
                "url": f"/api/v1/storage/drive/{meta['id']}",
                "web_view_link": meta.get("webViewLink"),
            }
    else:
        meta, drive_warning = await asyncio.to_thread(
            try_upload_bytes_to_drive, clean_bytes, target_name, canonical_mime, safe_sub
        )
        if meta:
            return {
                "storage": "google_drive",
                "action": "renamed" if conflict["exists"] and conflict_action == "rename" else "created",
                "file_id": meta["id"],
                "filename": meta["name"],
                "url": f"/api/v1/storage/drive/{meta['id']}",
                "web_view_link": meta.get("webViewLink"),
            }

    dest = _local_dir(safe_sub) / target_name
    dest.write_bytes(clean_bytes)
    url = (
        f"/api/v1/payments/receipts/local/{target_name}"
        if safe_sub == "receipts"
        else f"/uploads/{safe_sub}/{target_name}"
    )
    return {
        "storage": "private_local" if safe_sub == "receipts" else "local",
        "action": conflict_action if conflict["exists"] else "created",
        "filename": target_name,
        "url": url,
        "warning": drive_warning,
    }
