import ssl
from collections.abc import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import BASE_DIR, settings
from app.core.timezone import IST


class Base(DeclarativeBase):
    pass


def _ssl_context() -> ssl.SSLContext | bool:
    """TLS settings for the pure-Python pg8000 driver (no native libpq needed).

    pg8000 refuses to connect without TLS when given a context; False turns TLS off.
    """
    if settings.DB_SSLMODE == "disable":
        return False
    if settings.DB_SSL_CA_CERT:
        # Verified TLS, e.g. with the AWS RDS certificate bundle (global-bundle.pem).
        return ssl.create_default_context(cafile=settings.DB_SSL_CA_CERT)
    if settings.DB_SSLMODE == "verify-full":
        # Verified against the system CA store (e.g. Neon's publicly trusted certificate).
        return ssl.create_default_context()
    # Encrypted but unverified, the same protection as libpq sslmode=require.
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    return context


database_url = URL.create(
    drivername="postgresql+pg8000",
    username=settings.DB_USER,
    password=settings.DB_PASSWORD,
    host=settings.DB_HOST,
    port=settings.DB_PORT,
    database=settings.DB_NAME,
)

engine = create_engine(
    database_url,
    pool_pre_ping=True,
    connect_args={
        "ssl_context": _ssl_context(),
        "timeout": 10,
        # Sessions report timestamps in India time; TIMESTAMPTZ still stores the exact instant.
        "startup_params": {"TimeZone": IST.key},
    },
)

SessionLocal = sessionmaker(bind=engine, autoflush=False)


def get_db() -> Generator[Session, None, None]:
    with SessionLocal() as db:
        yield db


def test_database_connection() -> int:
    with engine.connect() as connection:
        return connection.execute(text("SELECT 1")).scalar_one()


def pending_migrations() -> tuple[str | None, str | None]:
    """The database's Alembic revision and the code's head revision (equal when up to date)."""
    from alembic.runtime.migration import MigrationContext
    from alembic.script import ScriptDirectory

    head = ScriptDirectory(str(BASE_DIR / "alembic")).get_current_head()
    with engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_revision()
    return current, head
