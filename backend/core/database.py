import os
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base
from dotenv import load_dotenv

# 1. YOU MUST CALL THIS FUNCTION to actually read the .env file
load_dotenv()

# 2. Now Python can find the variable
DATABASE_URL = os.getenv("DATABASE_URL")

# 3. Add a quick check so it doesn't crash cryptically if the .env file goes missing
if DATABASE_URL is None:
    raise ValueError("DATABASE_URL is missing. Make sure your .env file exists and has the correct variable.")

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