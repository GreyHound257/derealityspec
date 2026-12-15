import io
import json
import os
from typing import Optional, Tuple, List, Dict, Any
from google.oauth2 import service_account
from google.oauth2.credentials import Credentials as OAuthCredentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaIoBaseUpload, MediaIoBaseDownload
from core.config import (
    GOOGLE_DRIVE_FOLDER_ID,
    GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE,
    GOOGLE_DRIVE_CREDENTIALS_JSON,
)

DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]
_SHARED_DRIVE_CACHE: Dict[str, bool] = {}
_SUBFOLDER_CACHE: Dict[Tuple[str, str], str] = {}


def _clean_env(name: str) -> str:
    return os.getenv(name, "").strip().strip('"').strip("'")


def _has_oauth_creds() -> bool:
    return bool(
        _clean_env("GOOGLE_DRIVE_CLIENT_ID")
        and _clean_env("GOOGLE_DRIVE_CLIENT_SECRET")
        and _clean_env("GOOGLE_DRIVE_REFRESH_TOKEN")
    )


def is_gdrive_configured() -> bool:
    """Return True if a Google Drive folder ID and OAuth or service account credentials are provided."""
    has_folder = bool(GOOGLE_DRIVE_FOLDER_ID.strip())
    has_sa = bool(GOOGLE_DRIVE_CREDENTIALS_JSON.strip()) or (
        bool(GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip())
        and os.path.exists(GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip())
    )
    return has_folder and (_has_oauth_creds() or has_sa)


def get_gdrive_auth_mode() -> str:
    """Return 'oauth', 'service_account', or 'none'."""
    if not GOOGLE_DRIVE_FOLDER_ID.strip():
        return "none"
    if _has_oauth_creds():
        return "oauth"
    if GOOGLE_DRIVE_CREDENTIALS_JSON.strip() or (
        bool(GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip())
        and os.path.exists(GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE.strip())
    ):
        return "service_account"
    return "none"


def _get_drive_service():
    if _has_oauth_creds():
        creds = OAuthCredentials(
            token=None,
            refresh_token=_clean_env("GOOGLE_DRIVE_REFRESH_TOKEN"),
            token_uri="https://oauth2.googleapis.com/token",
            client_id=_clean_env("GOOGLE_DRIVE_CLIENT_ID"),
            client_secret=_clean_env("GOOGLE_DRIVE_CLIENT_SECRET"),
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


def _is_folder_on_shared_drive(folder_id: str) -> bool:
    """Return True if folder_id resides inside a Google Workspace Shared Drive (has driveId)."""
    fid = folder_id.strip()
    if fid in _SHARED_DRIVE_CACHE:
        return _SHARED_DRIVE_CACHE[fid]
    try:
        meta = (
            _get_drive_service()
            .files()
            .get(fileId=fid, fields="id, driveId", supportsAllDrives=True)
            .execute()
        )
        is_shared = bool(meta.get("driveId"))
    except Exception:
        is_shared = False
    _SHARED_DRIVE_CACHE[fid] = is_shared
    return is_shared


def is_gdrive_write_capable() -> Tuple[bool, Optional[str]]:
    """Return (can_write, reason_if_not) for configured Google Drive target."""
    if not is_gdrive_configured():
        return False, "Google Drive credentials are not configured."
    mode = get_gdrive_auth_mode()
    if mode == "oauth":
        return True, None
    if mode == "service_account":
        if _is_folder_on_shared_drive(GOOGLE_DRIVE_FOLDER_ID):
            return True, None
        return (
            False,
            "Google Drive Service Account has no storage quota on personal My Drive folders; saved locally instead. Use a Shared Drive or OAuth user credentials.",
        )
    return False, "Google Drive credentials are not configured."


def _escape_drive_query(value: str) -> str:
    return (value or "").replace("\\", "\\\\").replace("'", "\\'")


def _get_or_create_subfolder(service, parent_id: str, folder_name: str) -> str:
    cache_key = (parent_id, folder_name)
    if cache_key in _SUBFOLDER_CACHE:
        return _SUBFOLDER_CACHE[cache_key]
    escaped_name = _escape_drive_query(folder_name)
    escaped_parent = _escape_drive_query(parent_id)
    query = (
        f"name = '{escaped_name}' and '{escaped_parent}' in parents "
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
        _SUBFOLDER_CACHE[cache_key] = files[0]["id"]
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
    _SUBFOLDER_CACHE[cache_key] = created["id"]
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
    visibility = "private" if (subfolder or "").strip().lower() == "receipts" else "public"
    if subfolder:
        parent_id = _get_or_create_subfolder(service, parent_id, subfolder)

    media = MediaIoBaseUpload(io.BytesIO(content), mimetype=mime_type, resumable=False)
    created = (
        service.files()
        .create(
            body={
                "name": filename,
                "parents": [parent_id],
                "appProperties": {"drs_visibility": visibility, "drs_subfolder": (subfolder or "root")[:40]},
            },
            media_body=media,
            fields="id, name, mimeType, size, webViewLink, createdTime, parents, appProperties",
            supportsAllDrives=True,
        )
        .execute()
    )
    return created


def _format_drive_error(action: str, exc: Exception) -> str:
    msg = str(exc)
    if "storageQuotaExceeded" in msg:
        return (
            "Google Drive Service Account has no storage quota on personal My Drive folders; "
            "saved locally instead. Use a Shared Drive or OAuth user credentials."
        )
    if "unauthorized_client" in msg:
        return (
            "Google Drive OAuth error (unauthorized_client): GOOGLE_DRIVE_REFRESH_TOKEN does not match "
            "GOOGLE_DRIVE_CLIENT_ID / GOOGLE_DRIVE_CLIENT_SECRET. Re-generate the refresh token in "
            "OAuth Playground with 'Use your own OAuth credentials' checked using the exact same Client ID "
            "& Secret configured on your backend, then redeploy."
        )
    if "invalid_grant" in msg:
        return (
            "Google Drive OAuth refresh token expired or revoked (invalid_grant). "
            "Re-authorize in OAuth Playground and update GOOGLE_DRIVE_REFRESH_TOKEN."
        )
    return f"Google Drive {action} failed: {msg[:200]}"


def try_upload_bytes_to_drive(
    content: bytes,
    filename: str,
    mime_type: str,
    subfolder: Optional[str] = None,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Best-effort Drive upload returning (metadata, error_message) so quota/auth errors degrade gracefully."""
    if not is_gdrive_configured():
        return None, None
    writable, reason = is_gdrive_write_capable()
    if not writable:
        return None, reason
    try:
        return upload_bytes_to_drive(content, filename, mime_type, subfolder=subfolder), None
    except Exception as exc:
        return None, _format_drive_error("upload", exc)


def _is_within_configured_root(service, meta: Dict[str, Any]) -> bool:
    """Verify a Drive file lives directly inside GOOGLE_DRIVE_FOLDER_ID or one of its immediate subfolders."""
    root_id = GOOGLE_DRIVE_FOLDER_ID.strip()
    if not root_id:
        return False
    parents = meta.get("parents") or []
    if root_id in parents:
        return True
    for p in parents:
        try:
            p_meta = (
                service.files()
                .get(fileId=p, fields="id, parents", supportsAllDrives=True)
                .execute()
            )
            if root_id in (p_meta.get("parents") or []):
                return True
        except Exception:
            continue
    return False


def _is_private_drive_file(service, meta: Dict[str, Any]) -> bool:
    """Treat receipts subfolder or explicitly tagged private files as private (auth-gated)."""
    props = meta.get("appProperties") or {}
    if props.get("drs_visibility") == "private" or (props.get("drs_subfolder") or "").lower() == "receipts":
        return True
    name = (meta.get("name") or "").lower()
    if name.startswith("receipt"):
        return True
    for p in meta.get("parents") or []:
        try:
            p_meta = (
                service.files()
                .get(fileId=p, fields="id, name", supportsAllDrives=True)
                .execute()
            )
            if (p_meta.get("name") or "").strip().lower() == "receipts":
                return True
        except Exception:
            continue
    return False


def read_bytes_from_drive_checked(file_id: str) -> Tuple[bytes, str, str, bool]:
    """Read bytes, mime_type, filename, and is_private flag after verifying configured Drive folder containment."""
    service = _get_drive_service()
    meta = (
        service.files()
        .get(fileId=file_id, fields="id, name, mimeType, parents, appProperties", supportsAllDrives=True)
        .execute()
    )
    if not _is_within_configured_root(service, meta):
        raise PermissionError("Requested file is outside the configured storage root.")
    is_private = _is_private_drive_file(service, meta)
    request = service.files().get_media(fileId=file_id, supportsAllDrives=True)
    buf = io.BytesIO()
    downloader = MediaIoBaseDownload(buf, request)
    done = False
    while not done:
        _, done = downloader.next_chunk()
    return buf.getvalue(), meta.get("mimeType", "application/octet-stream"), meta.get("name", file_id), is_private


def read_bytes_from_drive(file_id: str) -> Tuple[bytes, str, str]:
    """Read a file's bytes, mimeType, and filename directly from the configured Google Drive folder."""
    data, mime_type, name, _ = read_bytes_from_drive_checked(file_id)
    return data, mime_type, name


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


def find_drive_file_by_name(filename: str, subfolder: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Return Drive file metadata if a non-trashed file with this exact name exists in the target folder."""
    if not is_gdrive_configured():
        return None
    service = _get_drive_service()
    parent_id = GOOGLE_DRIVE_FOLDER_ID.strip()
    if subfolder:
        escaped_sub = _escape_drive_query(subfolder)
        escaped_parent = _escape_drive_query(parent_id)
        sub_res = (
            service.files()
            .list(
                q=(
                    f"name = '{escaped_sub}' and '{escaped_parent}' in parents "
                    "and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
                ),
                fields="files(id)",
                pageSize=1,
                supportsAllDrives=True,
                includeItemsFromAllDrives=True,
            )
            .execute()
        )
        sub_files = sub_res.get("files", [])
        if not sub_files:
            return None
        parent_id = sub_files[0]["id"]

    escaped_name = _escape_drive_query(filename)
    escaped_parent = _escape_drive_query(parent_id)
    res = (
        service.files()
        .list(
            q=f"name = '{escaped_name}' and '{escaped_parent}' in parents and trashed = false",
            fields="files(id, name, mimeType, size, webViewLink, createdTime, modifiedTime)",
            pageSize=1,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        )
        .execute()
    )
    files = res.get("files", [])
    return files[0] if files else None


def try_overwrite_drive_file(
    file_id: str, content: bytes, mime_type: str
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Update an existing Google Drive file's content in-place."""
    if not is_gdrive_configured():
        return None, None
    try:
        service = _get_drive_service()
        media = MediaIoBaseUpload(io.BytesIO(content), mimetype=mime_type, resumable=False)
        updated = (
            service.files()
            .update(
                fileId=file_id,
                media_body=media,
                fields="id, name, mimeType, size, webViewLink, createdTime, modifiedTime",
                supportsAllDrives=True,
            )
            .execute()
        )
        return updated, None
    except Exception as exc:
        return None, _format_drive_error("update", exc)
