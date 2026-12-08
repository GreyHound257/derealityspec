import os
from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base
from dotenv import load_dotenv

# 1. YOU MUST CALL THIS FUNCTION to actually read the .env file
load_dotenv()


def normalize_asyncpg_url(url: str) -> str:
    """Normalize Neon/Railway Postgres URLs for SQLAlchemy asyncpg."""
    cleaned = url.strip().strip('"').strip("'")
    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgres://"):]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgresql://"):]

    parsed = urlparse(cleaned)
    if parsed.query:
        params = []
        for k, v in parse_qsl(parsed.query, keep_blank_values=True):
            if k == "channel_binding":
                continue
            if k == "sslmode":
                params.append(("ssl", "require" if v in ("require", "verify-full", "verify-ca") else v))
            else:
                params.append((k, v))
        cleaned = urlunparse(parsed._replace(query=urlencode(params)))
    return cleaned


# 2. Now Python can find the variable
RAW_DATABASE_URL = os.getenv("DATABASE_URL")

# 3. Add a quick check so it doesn't crash cryptically if the .env file goes missing
if not RAW_DATABASE_URL:
    raise ValueError("DATABASE_URL is missing. Make sure your .env file or environment variables include DATABASE_URL.")

DATABASE_URL = normalize_asyncpg_url(RAW_DATABASE_URL)

# Async engine
engine = create_async_engine(
    DATABASE_URL,
    pool_size=5,
    max_overflow=10,
    pool_timeout=30,
    pool_recycle=300,
    pool_pre_ping=True,
    echo=False
)

AsyncSessionLocal = async_sessionmaker(
    engine, class_=AsyncSession, expire_on_commit=False, autoflush=False, autocommit=False
)

Base = declarative_base()

async def get_db():
    async with AsyncSessionLocal() as db:
        try:
            yield db
        finally:
            await db.close()