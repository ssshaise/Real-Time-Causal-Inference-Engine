from datetime import datetime
import json
import logging
import os

from dotenv import load_dotenv
from sqlalchemy import Column, Integer, String, Text, create_engine, desc
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

logger = logging.getLogger(__name__)


def _sqlite_engine():
    os.makedirs("data", exist_ok=True)
    return create_engine(
        "sqlite:///./data/users.db", connect_args={"check_same_thread": False}
    )


def _normalize_postgres_url(url: str) -> str:
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql://", 1)
    # SQLAlchemy 2.1+ defaults bare postgresql:// to psycopg (v3); force installed psycopg2 driver
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return url


DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    engine = _sqlite_engine()
    logger.info("Using local SQLite database for analysis history.")
else:
    try:
        normalized_url = _normalize_postgres_url(DATABASE_URL)
        engine = create_engine(
            normalized_url,
            pool_pre_ping=True,
            pool_recycle=300,
        )
        logger.info("Using PostgreSQL database for analysis history.")
    except Exception as exc:
        logger.warning(
            "PostgreSQL engine init failed (%s); falling back to local SQLite.", exc
        )
        engine = _sqlite_engine()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class History(Base):
    __tablename__ = "history"
    id = Column(Integer, primary_key=True, index=True)
    user_email = Column(String, index=True)
    type = Column(String)
    timestamp = Column(String)
    inputs = Column(Text)
    results = Column(Text)


def init_db():
    """Creates tables if they don't exist. Called by main.py on startup."""
    global engine, SessionLocal
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as exc:
        logger.warning(
            "Database initialization failed (%s); falling back to local SQLite.", exc
        )
        engine = _sqlite_engine()
        SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        Base.metadata.create_all(bind=engine)


def save_history(email, analysis_type, inputs, results):
    session = SessionLocal()
    try:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        record = History(
            user_email=email,
            type=analysis_type,
            timestamp=timestamp,
            inputs=json.dumps(inputs),
            results=json.dumps(results),
        )
        session.add(record)
        session.commit()
    finally:
        session.close()


def get_history(email):
    session = SessionLocal()
    try:
        rows = (
            session.query(History)
            .filter(History.user_email == email)
            .order_by(desc(History.id))
            .limit(20)
            .all()
        )
        return [
            {
                "id": r.id,
                "type": r.type,
                "timestamp": r.timestamp,
                "inputs": json.loads(r.inputs),
                "results": json.loads(r.results),
            }
            for r in rows
        ]
    finally:
        session.close()


def delete_history(email):
    session = SessionLocal()
    try:
        session.query(History).filter(History.user_email == email).delete()
        session.commit()
    finally:
        session.close()
