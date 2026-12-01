from __future__ import annotations

import asyncio
import calendar
import json
import logging
import os
import re
import sqlite3
import uuid
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import boto3
import pytesseract
from botocore.config import Config as S3Config
from fastapi import FastAPI
from PIL import Image, ImageOps
from pdf2image import convert_from_bytes
from pytesseract import Output

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("bonvault.ocr")

DB_DIALECT = os.getenv("DATABASE_DIALECT", "sqlite")
DATABASE_URL = os.getenv("DATABASE_URL", "./data/bonvault.db")
MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_PDF_PAGES = 5
MAX_ATTEMPTS = 5

s3 = boto3.client(
    "s3",
    endpoint_url=os.getenv("S3_ENDPOINT", "http://localhost:9000"),
    region_name=os.getenv("S3_REGION", "us-east-1"),
    aws_access_key_id=os.getenv("S3_ACCESS_KEY_ID", "minioadmin"),
    aws_secret_access_key=os.getenv("S3_SECRET_ACCESS_KEY", "minioadmin"),
    config=S3Config(s3={"addressing_style": "path" if os.getenv("S3_FORCE_PATH_STYLE", "true") == "true" else "virtual"}),
)
S3_BUCKET = os.getenv("S3_BUCKET", "bonvault")


def connect_db():
    if DB_DIALECT == "postgresql":
        import psycopg
        from psycopg.rows import dict_row

        return psycopg.connect(DATABASE_URL, row_factory=dict_row)
    if DB_DIALECT != "sqlite":
        raise ValueError(f"Unsupported DATABASE_DIALECT: {DB_DIALECT}")
    path = DATABASE_URL[5:] if DATABASE_URL.startswith("file:") else DATABASE_URL
    Path(path).expanduser().resolve().parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=30, isolation_level=None)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def sql_placeholders(statement: str) -> str:
    if DB_DIALECT == "postgresql":
        return statement.replace("?", "%s")
    return statement


def claim_job() -> dict[str, Any] | None:
    now = datetime.now(timezone.utc).isoformat()
    stale_before = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    connection = connect_db()
    try:
        if DB_DIALECT == "postgresql":
            with connection.transaction():
                connection.execute(
                    "UPDATE jobs SET status='queued',locked_at=NULL,run_after=? "
                    "WHERE status='processing' AND locked_at < ?",
                    (now, stale_before),
                )
                cursor = connection.execute(
                    "SELECT id,type,payload_json,attempts FROM jobs "
                    "WHERE status='queued' AND run_after <= ? ORDER BY created_at "
                    "LIMIT 1 FOR UPDATE SKIP LOCKED",
                    (now,),
                )
                job = cursor.fetchone()
                if not job:
                    return None
                connection.execute(
                    "UPDATE jobs SET status='processing',locked_at=?,attempts=attempts+1 WHERE id=?",
                    (now, job["id"]),
                )
                return dict(job)
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            "UPDATE jobs SET status='queued',locked_at=NULL,run_after=? "
            "WHERE status='processing' AND locked_at < ?",
            (now, stale_before),
        )
        job = connection.execute(
            "SELECT id,type,payload_json,attempts FROM jobs "
            "WHERE status='queued' AND run_after <= ? ORDER BY created_at LIMIT 1",
            (now,),
        ).fetchone()
        if not job:
            connection.execute("COMMIT")
            return None
        connection.execute(
            "UPDATE jobs SET status='processing',locked_at=?,attempts=attempts+1 WHERE id=?",
            (now, job["id"]),
        )
        connection.execute("COMMIT")
        return dict(job)
    except Exception:
        if DB_DIALECT != "postgresql" and connection.in_transaction:
            connection.execute("ROLLBACK")
        raise
    finally:
        connection.close()


def download_source(file_key: str) -> bytes:
    response = s3.get_object(Bucket=S3_BUCKET, Key=file_key)
    body = response["Body"]
    content = body.read(MAX_FILE_BYTES + 1)
    body.close()
    if not content or len(content) > MAX_FILE_BYTES:
        raise ValueError("File is empty or exceeds the 20 MB worker limit")
    return content


def image_pages(data: bytes, mime_type: str) -> list[Image.Image]:
    if mime_type == "application/pdf":
        return convert_from_bytes(data, dpi=220, first_page=1, last_page=MAX_PDF_PAGES)
    import io

    image = Image.open(io.BytesIO(data))
    image = ImageOps.exif_transpose(image).convert("RGB")
    image.thumbnail((2600, 3600))
    return [image]


def tesseract_text(image: Image.Image) -> tuple[str, float]:
    normalized = ImageOps.autocontrast(ImageOps.grayscale(image))
    data = pytesseract.image_to_data(normalized, lang=os.getenv("TESSERACT_LANG", "deu+eng"), output_type=Output.DICT)
    confidence_values = []
    for raw in data.get("conf", []):
        try:
            value = float(raw)
            if value >= 0:
                confidence_values.append(value / 100)
        except (TypeError, ValueError):
            continue
    return pytesseract.image_to_string(normalized, lang=os.getenv("TESSERACT_LANG", "deu+eng")), (
        sum(confidence_values) / len(confidence_values) if confidence_values else 0.0
    )


def paddle_text(image: Image.Image) -> tuple[str, float]:
    from paddleocr import PaddleOCR

    global _PADDLE_READER
    if "_PADDLE_READER" not in globals():
        _PADDLE_READER = PaddleOCR(use_angle_cls=True, lang="german", show_log=False)
    result = _PADDLE_READER.ocr(image, cls=True)
    lines: list[str] = []
    scores: list[float] = []
    for page in result or []:
        for line in page or []:
            if len(line) > 1:
                lines.append(str(line[1][0]))
                scores.append(float(line[1][1]))
    return "\n".join(lines), sum(scores) / len(scores) if scores else 0.0


def extract_text(data: bytes, mime_type: str) -> tuple[str, float]:
    pages = image_pages(data, mime_type)
    engine = os.getenv("OCR_ENGINE", "tesseract").lower()
    extractor = paddle_text if engine == "paddle" else tesseract_text
    if engine not in {"paddle", "tesseract"}:
        raise ValueError("OCR_ENGINE must be 'tesseract' or 'paddle'")
    results = [extractor(page) for page in pages]
    return "\n\n".join(text for text, _ in results).strip(), (
        sum(score for _, score in results) / len(results) if results else 0.0
    )


AMOUNT_RE = re.compile(r"(?<!\d)(\d{1,3}(?:[. ]\d{3})*|\d+)[,.](\d{2})(?!\d)")
DATE_PATTERNS = (
    re.compile(r"\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b"),
    re.compile(r"\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b"),
)
TOTAL_WORDS = ("summe", "gesamt", "total", "zu zahlen", "endbetrag", "betrag", "kartenzahlung")
IGNORE_ITEM_WORDS = ("mwst", "ust", "steuer", "summe", "gesamt", "total", "gegeben", "rückgeld", "karte", "visa", "mastercard")


def amount_cents(raw: str) -> int:
    compact = raw.replace(" ", "")
    if "," in compact:
        compact = compact.replace(".", "").replace(",", ".")
    elif compact.count(".") > 1:
        compact = compact.replace(".", "")
    whole, fraction = compact.split(".", 1)
    return int(whole) * 100 + int(fraction[:2].ljust(2, "0"))


def parse_date(text: str) -> date | None:
    for pattern in DATE_PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        values = [int(value) for value in match.groups()]
        try:
            if pattern is DATE_PATTERNS[0]:
                return date(values[0], values[1], values[2])
            return date(values[2], values[1], values[0])
        except ValueError:
            continue
    return None


def parse_receipt(text: str) -> dict[str, Any]:
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines() if line.strip()]
    merchant = None
    for line in lines[:8]:
        if len(line) >= 3 and not AMOUNT_RE.search(line) and not re.search(r"\d{1,2}[./-]\d{1,2}[./-]\d{2,4}", line):
            merchant = line[:200]
            break
    candidates: list[tuple[int, int, str]] = []
    for index, line in enumerate(lines):
        amounts = list(AMOUNT_RE.finditer(line))
        if not amounts:
            continue
        cents = amount_cents(amounts[-1].group(0))
        if cents < 0 or cents > 100_000_000:
            continue
        lowered = line.lower()
        priority = 2 if any(word in lowered for word in TOTAL_WORDS) else 0
        candidates.append((priority, cents, lowered))
    total = max(candidates, key=lambda row: (row[0], row[1]))[1] if candidates else None
    vat = None
    for line in lines:
        lowered = line.lower()
        if "mwst" in lowered or "ust" in lowered or "steuer" in lowered:
            matches = list(AMOUNT_RE.finditer(line))
            if matches:
                vat = amount_cents(matches[-1].group(0))
                break
    currency = "EUR"
    if re.search(r"\bCHF\b|Fr\.", text, re.IGNORECASE):
        currency = "CHF"
    elif re.search(r"\bUSD\b|\$", text, re.IGNORECASE):
        currency = "USD"
    elif re.search(r"\bGBP\b|£", text, re.IGNORECASE):
        currency = "GBP"

    items: list[dict[str, Any]] = []
    for line in lines:
        matches = list(AMOUNT_RE.finditer(line))
        if not matches or len(items) >= 100:
            continue
        lowered = line.lower()
        if any(word in lowered for word in IGNORE_ITEM_WORDS):
            continue
        label = line[:matches[-1].start()].strip(" -*\t")
        if len(label) < 2 or len(label) > 200 or not re.search(r"[a-zA-ZÀ-ÿ]", label):
            continue
        items.append({"name": label, "quantity": 1.0, "unit_price_cents": amount_cents(matches[-1].group(0))})
    return {
        "merchant_name": merchant,
        "purchase_date": parse_date(text),
        "total_amount_cents": total,
        "vat_amount_cents": vat,
        "currency": currency,
        "items": items,
    }


def add_months(value: date, months: int) -> date:
    month = value.month - 1 + months
    year = value.year + month // 12
    month = month % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def timestamp(value: date | None) -> str | None:
    return f"{value.isoformat()}T00:00:00.000Z" if value else None


def process_job(job: dict[str, Any]) -> None:
    payload = json.loads(job["payload_json"])
    if job["type"] != "ocr":
        raise ValueError(f"Unsupported background job type: {job['type']}")
    receipt_id = payload["receiptId"]
    file_key = payload["fileKey"]
    connection = connect_db()
    try:
        row = connection.execute(
            sql_placeholders("SELECT mime_type FROM receipts WHERE id=?"), (receipt_id,)
        ).fetchone()
        if not row:
            raise ValueError("Receipt record no longer exists")
        source = download_source(file_key)
        text, confidence = extract_text(source, row["mime_type"])
        result = parse_receipt(text)
        purchase_date = result["purchase_date"]
        return_days = payload.get("returnDays")
        manufacturer_months = payload.get("manufacturerWarrantyMonths")
        return_deadline = (
            timestamp(purchase_date + timedelta(days=int(return_days)))
            if purchase_date and isinstance(return_days, int) and 0 <= return_days <= 365
            else None
        )
        manufacturer_deadline = (
            timestamp(add_months(purchase_date, int(manufacturer_months)))
            if purchase_date and isinstance(manufacturer_months, int) and 1 <= manufacturer_months <= 1200
            else None
        )
        if DB_DIALECT == "postgresql":
            connection.commit()
        connection.execute("BEGIN")
        connection.execute(
            sql_placeholders(
                "UPDATE receipts SET merchant_name=COALESCE(?,merchant_name),purchase_date=COALESCE(?,purchase_date),"
                "total_amount_cents=COALESCE(?,total_amount_cents),vat_amount_cents=COALESCE(?,vat_amount_cents),"
                "currency=?,ocr_raw_text=?,ocr_confidence=?,ocr_status='done',warranty_ends_at=COALESCE(?,warranty_ends_at),"
                "burden_reversal_ends_at=COALESCE(?,burden_reversal_ends_at),return_deadline_at=COALESCE(?,return_deadline_at),"
                "manufacturer_warranty_ends_at=COALESCE(?,manufacturer_warranty_ends_at),updated_at=? WHERE id=?"
            ),
            (
                result["merchant_name"], purchase_date.isoformat() if purchase_date else None,
                result["total_amount_cents"], result["vat_amount_cents"], result["currency"],
                text[:100_000], round(confidence, 4),
                timestamp(add_months(purchase_date, 24)) if purchase_date else None,
                timestamp(add_months(purchase_date, 12)) if purchase_date else None,
                return_deadline,
                manufacturer_deadline,
                datetime.now(timezone.utc).isoformat(), receipt_id,
            ),
        )
        for item in result["items"]:
            connection.execute(
                sql_placeholders(
                    "INSERT INTO receipt_items(id,receipt_id,workspace_id,name,quantity,unit_price_cents,is_insured_asset) "
                    "SELECT ?,id,workspace_id,?,?,?,TRUE FROM receipts WHERE id=?"
                ),
                (str(uuid.uuid4()), item["name"], item["quantity"], item["unit_price_cents"], receipt_id),
            )
        connection.execute(
            sql_placeholders("UPDATE jobs SET status='completed',last_error=NULL,locked_at=NULL WHERE id=?"),
            (job["id"],),
        )
        connection.commit()
        logger.info("OCR job completed: %s", job["id"])
    except Exception:
        if DB_DIALECT == "postgresql" or connection.in_transaction:
            connection.rollback()
        raise
    finally:
        connection.close()


def fail_job(job: dict[str, Any], error: Exception) -> None:
    attempts = int(job.get("attempts", 0)) + 1
    permanent = attempts >= MAX_ATTEMPTS
    retry_at = datetime.now(timezone.utc) + timedelta(seconds=min(3600, 15 * (2 ** max(0, attempts - 1))))
    connection = connect_db()
    try:
        connection.execute("BEGIN")
        connection.execute(
            sql_placeholders(
                "UPDATE jobs SET status=?,last_error=?,locked_at=NULL,run_after=? WHERE id=?"
            ),
            ("failed" if permanent else "queued", str(error)[:2000], retry_at.isoformat(), job["id"]),
        )
        try:
            payload = json.loads(job["payload_json"])
            connection.execute(
                sql_placeholders("UPDATE receipts SET ocr_status=?,updated_at=? WHERE id=?"),
                ("failed" if permanent else "pending", datetime.now(timezone.utc).isoformat(), payload.get("receiptId")),
            )
        except (KeyError, json.JSONDecodeError):
            pass
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


async def poll_forever() -> None:
    while True:
        try:
            job = await asyncio.to_thread(claim_job)
            if not job:
                await asyncio.sleep(2)
                continue
            payload = json.loads(job["payload_json"])
            connection = connect_db()
            try:
                connection.execute(
                    sql_placeholders("UPDATE receipts SET ocr_status='processing' WHERE id=?"),
                    (payload.get("receiptId"),),
                )
                if DB_DIALECT == "postgresql":
                    connection.commit()
            finally:
                connection.close()
            try:
                await asyncio.to_thread(process_job, job)
            except Exception as error:
                logger.exception("OCR job %s failed", job["id"])
                await asyncio.to_thread(fail_job, job, error)
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Worker polling cycle failed")
            await asyncio.sleep(5)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(poll_forever())
    yield
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


app = FastAPI(title="BonVault OCR Worker", docs_url=None, redoc_url=None, lifespan=lifespan)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8080")))
