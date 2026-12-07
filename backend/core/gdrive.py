import io
import json
import os
from typing import Optional, Tuple, List, Dict, Any
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials as OAuthCredentials
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaIoBaseUpload, MediaIoBaseDownload
from core.config import (
    GOOGLE_DRIVE_FOLDER_ID,
    GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE,
    GOOGLE_DRIVE_CREDENTIALS_JSON,
)

DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]


def _has_oauth_creds() -> bool:
    return bool(
        os.getenv("GOOGLE_DRIVE_CLIENT_ID", "").strip()
        and os.getenv("GOOGLE_DRIVE_CLIENT_SECRET", "").strip()
        and os.getenv("GOOGLE_DRIVE_REFRESH_TOKEN", "").strip()
    )


def is_gdrive_configured() -> bool:
    """Return True if a Google Drive folder ID and OAuth or service account credentials are provided."""
    has_folder = bool(GOOGLE_DRIVE_FOLDER_ID.strip())
    has_sa = bool(GOOGLE_DRIVE_CREDENTIALS_JSON.strip()) or (
        bool(GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip())
        and os.path.exists(GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip())
    )
    return has_folder and (_has_oauth_creds() or has_sa)


def _get_drive_service():
    if _has_oauth_creds():
        creds = OAuthCredentials(
            token=None,
            refresh_token=os.getenv("GOOGLE_DRIVE_REFRESH_TOKEN", "").strip(),
            token_uri="https://oauth2.googleapis.com/token",
            client_id=os.getenv("GOOGLE_DRIVE_CLIENT_ID", "").strip(),
            client_secret=os.getenv("GOOGLE_DRIVE_CLIENT_SECRET", "").strip(),
            scopes=DRIVE_SCOPES,
        )
    elif GOOGLE_DRIVE_CREDENTIALS_JSON.strip():
        info = json.loads(GOOGLE_DRIVE_CREDENTIALS_JSON.strip())
        creds = service_account.Credentials.from_service_account_info(info, scopes=DRIVE_SCOPES)
    elif GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip():
        creds = service_account.Credentials.from_service_account_file(
            GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip(), scopes=DRIVE_SCOPES
        )
    else:
        raise RuntimeError("Google Drive credentials are not configured.")
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def _get_or_create_subfolder(service, parent_id: str, folder_name: str) -> str:
    query = (
        f"name = '{folder_name}' and '{parent_id}' in parents "
        "and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    )
    res = (
        service.files()
        .list(
            q=query,
            fields="files(id, name)",
            pageSize=1,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        )
        .execute()
    )
    files = res.get("files", [])
    if files:
        return files[0]["id"]

    created = (
        service.files()
        .create(
            body={
                "name": folder_name,
                "mimeType": "application/vnd.google-apps.folder",
                "parents": [parent_id],
            },
            fields="id",
            supportsAllDrives=True,
        )
        .execute()
    )
    return created["id"]


def upload_bytes_to_drive(
    content: bytes,
    filename: str,
    mime_type: str,
    subfolder: Optional[str] = None,
) -> Dict[str, Any]:
    """Upload raw bytes to the configured Google Drive folder and return Drive file metadata."""
    service = _get_drive_service()
    parent_id = GOOGLE_DRIVE_FOLDER_ID.strip()
    if subfolder:
        parent_id = _get_or_create_subfolder(service, parent_id, subfolder)

    media = MediaIoBaseUpload(io.BytesIO(content), mimetype=mime_type, resumable=False)
    created = (
        service.files()
        .create(
            body={"name": filename, "parents": [parent_id]},
            media_body=media,
            fields="id, name, mimeType, size, webViewLink, createdTime",
            supportsAllDrives=True,
        )
        .execute()
    )
    return created


def try_upload_bytes_to_drive(
    content: bytes,
    filename: str,
    mime_type: str,
    subfolder: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Best-effort Drive upload returning (metadata, error_message) so quota errors degrade gracefully."""
    if not is_gdrive_configured():
        return None, None
    try:
        return upload_bytes_to_drive(content, filename, mime_type, subfolder=subfolder), None
    except HttpError as exc:
        msg = str(exc)
        if "storageQuotaExceeded" in msg:
            return (
                None,
                "Google Drive Service Account has no storage quota on personal My Drive folders; saved locally instead. Use a Shared Drive or OAuth user credentials.",
            )
        return None, f"Google Drive upload failed: {msg[:200]}"
    except Exception as exc:
        return None, f"Google Drive upload failed: {str(exc)[:200]}"


def read_bytes_from_drive(file_id: str) -> Tuple[bytes, str, str]:
    """Read a file's bytes, mimeType, and filename directly from Google Drive."""
    service = _get_drive_service()
    meta = (
        service.files()
        .get(fileId=file_id, fields="id, name, mimeType", supportsAllDrives=True)
        .execute()
    )
    request = service.files().get_media(fileId=file_id, supportsAllDrives=True)
    buf = io.BytesIO()
    downloader = MediaIoBaseDownload(buf, request)
    done = False
    while not done:
        _, done = downloader.next_chunk()
    return buf.getvalue(), meta.get("mimeType", "application/octet-stream"), meta.get("name", file_id)


def list_drive_files(limit: int = 50) -> List[Dict[str, Any]]:
    """List files inside the configured Google Drive root folder (and immediate subfolders)."""
    service = _get_drive_service()
    root_id = GOOGLE_DRIVE_FOLDER_ID.strip()
    res = (
        service.files()
        .list(
            q=f"'{root_id}' in parents and trashed = false",
            fields="files(id, name, mimeType, size, webViewLink, createdTime)",
            orderBy="createdTime desc",
            pageSize=limit,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        )
        .execute()
    )
    items = []
    for f in res.get("files", []):
        if f.get("mimeType") == "application/vnd.google-apps.folder":
            sub_res = (
                service.files()
                .list(
                    q=f"'{f['id']}' in parents and trashed = false",
                    fields="files(id, name, mimeType, size, webViewLink, createdTime)",
                    orderBy="createdTime desc",
                    pageSize=limit,
                    supportsAllDrives=True,
                    includeItemsFromAllDrives=True,
                )
                .execute()
            )
            for sf in sub_res.get("files", []):
                sf["folder"] = f["name"]
                items.append(sf)
        else:
            f["folder"] = "root"
            items.append(f)
    return items
