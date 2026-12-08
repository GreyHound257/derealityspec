import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(override=True)

PROJECT_NAME = "De Reality Spec API"
API_V1_STR = "/api/v1"
SECRET_KEY = os.getenv("SECRET_KEY", "CHANGE-ME-IN-PRODUCTION-this-is-not-safe")
NODEMAILER_API_URL = os.getenv("NODEMAILER_API_URL", "http://127.0.0.1:3000/api/nodemailer/send")
NODEMAILER_API_KEY = os.getenv("NODEMAILER_API_KEY", "")
GOOGLE_DRIVE_FOLDER_ID = os.getenv("GOOGLE_DRIVE_FOLDER_ID", "")
GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE = os.getenv("GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE", "")
GOOGLE_DRIVE_CREDENTIALS_JSON = os.getenv("GOOGLE_DRIVE_CREDENTIALS_JSON", "")
BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "receipts").mkdir(parents=True, exist_ok=True)
(UPLOAD_DIR / "estates").mkdir(parents=True, exist_ok=True)
