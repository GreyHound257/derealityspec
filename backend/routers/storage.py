import mimetypes
from fastapi import APIRouter, Depends, HTTPException, Response, UploadFile, File
from core.security import get_current_user
from core.config import GOOGLE_DRIVE_FOLDER_ID, UPLOAD_DIR
from core.gdrive import (
    is_gdrive_configured,
    list_drive_files,
    read_bytes_from_drive,
    try_upload_bytes_to_drive,
)
from models.all import User
import uuid

router = APIRouter()


@router.get("/status")
async def get_storage_status(current_user: User = Depends(get_current_user)):
    """Report whether Google Drive storage is active or using local fallback."""
    configured = is_gdrive_configured()
    return {
        "mode": "google_drive" if configured else "local",
        "gdrive_configured": configured,
        "folder_id": GOOGLE_DRIVE_FOLDER_ID if configured else None,
    }


@router.get("/drive/files")
async def list_google_drive_files(current_user: User = Depends(get_current_user)):
    """List files stored in the configured Google Drive folder."""
    if not is_gdrive_configured():
        return {"configured": False, "files": []}
    try:
        files = list_drive_files(limit=50)
        return {
            "configured": True,
            "files": [
                {
                    **f,
                    "proxy_url": f"/api/v1/storage/drive/{f['id']}",
                }
                for f in files
            ],
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Google Drive error: {exc}")


@router.get("/drive/{file_id}")
async def read_google_drive_file(file_id: str):
    """Stream/read a file directly from Google Drive so portal & verification previews work seamlessly."""
    if not is_gdrive_configured():
        raise HTTPException(status_code=503, detail="Google Drive storage is not configured")
    try:
        content, mime_type, filename = read_bytes_from_drive(file_id)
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
    subfolder: str = "documents",
    current_user: User = Depends(get_current_user),
):
    """Upload a file directly to Google Drive (or local uploads fallback)."""
    raw = await file.read()
    filename = file.filename or f"upload-{uuid.uuid4().hex}"
    mime_type = file.content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"

    meta, drive_warning = try_upload_bytes_to_drive(raw, filename, mime_type, subfolder=subfolder)
    if meta:
        return {
            "storage": "google_drive",
            "file_id": meta["id"],
            "filename": meta["name"],
            "url": f"/api/v1/storage/drive/{meta['id']}",
            "web_view_link": meta.get("webViewLink"),
        }

    ext = filename.split(".")[-1].lower() if "." in filename else "bin"
    saved_name = f"{uuid.uuid4().hex}.{ext}"
    dest = UPLOAD_DIR / saved_name
    dest.write_bytes(raw)
    return {
        "storage": "local",
        "filename": filename,
        "url": f"/uploads/{saved_name}",
        "warning": drive_warning,
    }
