import os
import warnings
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(override=True)

PROJECT_NAME = "De Reality Spec API"
API_V1_STR = "/api/v1"

DEFAULT_INSECURE_SECRET = "CHANGE-ME-IN-PRODUCTION-this-is-not-safe"
SECRET_KEY = os.getenv("SECRET_KEY", DEFAULT_INSECURE_SECRET)
ENVIRONMENT = os.getenv("ENVIRONMENT") or os.getenv("RAILWAY_ENVIRONMENT") or "development"
IS_PRODUCTION = ENVIRONMENT.lower() in {"production", "prod", "staging"} or bool(os.getenv("RAILWAY_ENVIRONMENT"))

if SECRET_KEY == DEFAULT_INSECURE_SECRET or len(SECRET_KEY) < 32:
    if IS_PRODUCTION:
        raise RuntimeError(
            "CRITICAL SECURITY ERROR: SECRET_KEY is missing, weak (<32 chars), or using the insecure default in production."
        )
    warnings.warn(
        "SECURITY WARNING: SECRET_KEY is missing or weak (<32 chars). Set a strong random SECRET_KEY in .env before deploying.",
        RuntimeWarning,
        stacklevel=2,
    )

TRUST_PROXY_HEADERS = os.getenv("TRUST_PROXY_HEADERS", "false").lower() in {"1", "true", "yes"}
NODEMAILER_API_URL = os.getenv("NODEMAILER_API_URL", "http://127.0.0.1:3000/api/nodemailer/send")
NODEMAILER_API_KEY = os.getenv("NODEMAILER_API_KEY", "")
GOOGLE_DRIVE_FOLDER_ID = os.getenv("GOOGLE_DRIVE_FOLDER_ID", "")
GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE = os.getenv("GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE", "")
GOOGLE_DRIVE_CREDENTIALS_JSON = os.getenv("GOOGLE_DRIVE_CREDENTIALS_JSON", "")

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "estates").mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "receipts").mkdir(parents=True, exist_ok=True)

# Isolated private directory NOT mounted under public /uploads StaticFiles
PRIVATE_UPLOAD_DIR = BASE_DIR / "private_uploads"
PRIVATE_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
(PRIVATE_UPLOAD_DIR / "receipts").mkdir(parents=True, exist_ok=True)
