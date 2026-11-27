"""Import exported Fly Stable PostgreSQL content from CSV files.

Run from the backend project root:
    python -m app.import_seed_data

The importer is intentionally separate from app.seed_demo. It only imports the
seven curriculum/content tables and refuses to run if any destination table
already contains rows.
"""
from __future__ import annotations

import csv
import json
import sys
import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, DateTime, Integer, Uuid, func, insert, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import BASE_DIR
from app.core.database import SessionLocal, pending_migrations
from app.models import (
    Book,
    Module,
    ModuleContentBlock,
    Part,
    Question,
    QuestionOption,
    Subject,
)

EXPORT_DIR = BASE_DIR / "seeds_data" / "exports"

# Parent records must be inserted before records that reference them.
IMPORT_ORDER = (
    ("subjects.csv", Subject),
    ("books.csv", Book),
    ("parts.csv", Part),
    ("modules.csv", Module),
    ("module_content_blocks.csv", ModuleContentBlock),
    ("questions.csv", Question),
    ("question_options.csv", QuestionOption),
)


class SeedImportError(Exception):
    """Raised when seed files are invalid or the destination is not safe."""


def _parse_value(value: str, column_type: Any, column_name: str) -> Any:
    if value == "":
        return None

    if isinstance(column_type, Uuid):
        return uuid.UUID(value)
    if isinstance(column_type, Boolean):
        normalized = value.strip().lower()
        if normalized in {"true", "t", "1", "yes"}:
            return True
        if normalized in {"false", "f", "0", "no"}:
            return False
        raise SeedImportError(f"Invalid boolean in {column_name}: {value!r}")
    if isinstance(column_type, DateTime):
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    if isinstance(column_type, Integer):
        return int(value)
    if isinstance(column_type, JSONB):
        try:
            return json.loads(value)
        except json.JSONDecodeError as exc:
            raise SeedImportError(
                f"Invalid JSON in column {column_name}: {exc}"
            ) from exc
    return value


def _load_csv(filename: str, model: Any) -> list[dict[str, Any]]:
    path = EXPORT_DIR / filename
    if not path.is_file():
        raise SeedImportError(f"Missing CSV file: {path}")

    table = model.__table__
    with path.open("r", encoding="utf-8-sig", newline="") as csv_file:
        reader = csv.DictReader(csv_file)
        if not reader.fieldnames:
            raise SeedImportError(f"{filename} is empty or has no CSV header.")

        unknown = set(reader.fieldnames) - set(table.columns.keys())
        if unknown:
            raise SeedImportError(
                f"{filename} contains columns not present in the model: "
                + ", ".join(sorted(unknown))
            )

        required = {
            column.name
            for column in table.columns
            if not column.nullable
            and column.default is None
            and column.server_default is None
            and not column.autoincrement
        }
        missing = required - set(reader.fieldnames)
        if missing:
            raise SeedImportError(
                f"{filename} is missing required columns: "
                + ", ".join(sorted(missing))
            )

        rows: list[dict[str, Any]] = []
        for line_number, raw_row in enumerate(reader, start=2):
            if None in raw_row:
                raise SeedImportError(
                    f"{filename}:{line_number} has more CSV values than headers."
                )
            row = {}
            for name, value in raw_row.items():
                column = table.columns[name]
                row[name] = _parse_value(value, column.type, f"{filename}:{line_number}:{name}")
            rows.append(row)

    if not rows:
        raise SeedImportError(f"{filename} contains no data rows.")
    return rows


def _load_all() -> list[tuple[Any, list[dict[str, Any]]]]:
    loaded = []
    for filename, model in IMPORT_ORDER:
        rows = _load_csv(filename, model)
        loaded.append((model, rows))
    return loaded


def run_import() -> None:
    if not EXPORT_DIR.is_dir():
        raise SeedImportError(
            f"Export folder not found: {EXPORT_DIR}. "
            "Place the CSV files in seeds_data/exports/."
        )

    loaded = _load_all()
    print("CSV validation successful:")
    for (filename, _), (model, rows) in zip(IMPORT_ORDER, loaded):
        print(f"  {filename}: {len(rows):,} rows")

    current_revision, head_revision = pending_migrations()
    if current_revision != head_revision:
        raise SeedImportError(
            "Database migrations are not up to date. "
            f"Database revision: {current_revision or 'none'}; "
            f"code head: {head_revision or 'none'}. "
            "Run `alembic upgrade head` before importing."
        )

    table_models = [model for _, model in IMPORT_ORDER]
    try:
        # One transaction for all seven tables: any error rolls everything back.
        with SessionLocal.begin() as db:
            existing = {}
            for model in table_models:
                count = db.scalar(select(func.count()).select_from(model.__table__))
                existing[model.__tablename__] = count or 0

            occupied = {name: count for name, count in existing.items() if count}
            if occupied:
                details = ", ".join(f"{name}={count}" for name, count in occupied.items())
                raise SeedImportError(
                    "Import stopped because destination content tables are not empty "
                    f"({details}). This importer will not overwrite existing data. "
                    "Use a fresh database or ask the developer to plan a safe merge."
                )

            for model, rows in loaded:
                db.execute(insert(model.__table__), rows)
                print(f"  Imported {len(rows):,} rows into {model.__tablename__}")

        print("\nSeed content import completed successfully.")
    except SeedImportError:
        raise
    except SQLAlchemyError as exc:
        raise SeedImportError(
            "Database import failed. The transaction was rolled back; "
            f"no partial import was committed. Details: {exc}"
        ) from exc


def main() -> int:
    print("Fly Stable CSV content importer")
    print(f"Reading CSV files from: {EXPORT_DIR}")
    try:
        run_import()
        return 0
    except (SeedImportError, OSError, ValueError) as exc:
        print(f"\nIMPORT STOPPED: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
