import asyncio
import mimetypes
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile, File, Form
from fastapi.responses import JSONResponse
from core.security import get_current_user
from core.config import GOOGLE_DRIVE_FOLDER_ID, UPLOAD_DIR
from core.gdrive import (
    get_gdrive_auth_mode,
    is_gdrive_configured,
    is_gdrive_write_capable,
    list_drive_files,
    read_bytes_from_drive,
    try_upload_bytes_to_drive,
    find_drive_file_by_name,
    try_overwrite_drive_file,
)
from models.all import User

router = APIRouter()


def _safe_filename(name: str) -> str:
    base = Path(name).name.strip()
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", base) or "upload.bin"


def _local_dir(subfolder: str) -> Path:
    safe_sub = re.sub(r"[^a-zA-Z0-9_-]", "", subfolder or "documents") or "documents"
    d = UPLOAD_DIR / safe_sub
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
    safe_sub = re.sub(r"[^a-zA-Z0-9_-]", "", subfolder or "documents") or "documents"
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
        return {
            "exists": True,
            "location": "local",
            "existing_file": {
                "id": f"local:{safe_sub}/{safe_name}",
                "name": safe_name,
                "size": stat.st_size,
                "mimeType": mime,
                "modifiedTime": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                "view_url": f"/uploads/{safe_sub}/{safe_name}",
                "webViewLink": None,
            },
            "suggested_rename": _suggest_rename(safe_name, existing_names),
        }

    return {"exists": False, "location": None, "existing_file": None, "suggested_rename": safe_name}


def _list_local_files(limit: int = 50) -> list[dict]:
    items = []
    if not UPLOAD_DIR.exists():
        return items
    for root, _, files in os.walk(UPLOAD_DIR):
        rel = Path(root).relative_to(UPLOAD_DIR)
        folder = str(rel).replace("\\", "/") if str(rel) != "." else "root"
        for fname in files:
            fpath = Path(root) / fname
            stat = fpath.stat()
            url_path = f"/uploads/{folder}/{fname}" if folder != "root" else f"/uploads/{fname}"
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
    """List files in Google Drive (with storage='google_drive') and local uploads fallback (storage='local')."""
    local_files = _list_local_files(limit=50)
    drive_files = []
    drive_error = None
    configured = is_gdrive_configured()
    if configured:
        try:
            raw_drive = await asyncio.to_thread(list_drive_files, 50)
            drive_files = [
                {
                    **f,
                    "storage": "google_drive",
                    "proxy_url": f"/api/v1/storage/drive/{f['id']}",
                }
                for f in raw_drive
            ]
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
    return await asyncio.to_thread(_collect_existing_info, filename, subfolder)


@router.get("/drive/{file_id}")
async def read_google_drive_file(file_id: str):
    """Stream/read a file directly from Google Drive so portal & verification previews work seamlessly."""
    if not is_gdrive_configured():
        raise HTTPException(status_code=503, detail="Google Drive storage is not configured")
    try:
        content, mime_type, filename = await asyncio.to_thread(read_bytes_from_drive, file_id)
        return Response(
            content=content,
            media_type=mime_type,
            headers={"Content-Disposition": f'inline; filename="{filename}"'},
        )
    except Exception as exc:
        raise HTTPException(status_code=404, detail=f"Could not read file from Google Drive: {exc}")


@router.post("/drive/upload")
async def upload_to_drive_endpoint(
    file: UploadFile = File(...),
    subfolder: str = Form("documents"),
    conflict_action: str = Form("ask"),  # ask | rename | overwrite
    custom_name: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """Upload a file to Google Drive (or local fallback) with duplicate-file conflict handling."""
    raw = await file.read()
    safe_sub = re.sub(r"[^a-zA-Z0-9_-]", "", subfolder or "documents") or "documents"
    target_name = _safe_filename(custom_name.strip() if custom_name and custom_name.strip() else (file.filename or "upload.bin"))
    mime_type = file.content_type or mimetypes.guess_type(target_name)[0] or "application/octet-stream"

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
            try_overwrite_drive_file, conflict["existing_file"]["id"], raw, mime_type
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
            try_upload_bytes_to_drive, raw, target_name, mime_type, safe_sub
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
    dest.write_bytes(raw)
    return {
        "storage": "local",
        "action": conflict_action if conflict["exists"] else "created",
        "filename": target_name,
        "url": f"/uploads/{safe_sub}/{target_name}",
        "warning": drive_warning,
    }
