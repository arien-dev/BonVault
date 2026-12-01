# BonVault

BonVault is a self-hostable receipt, warranty and household inventory PWA. The application uses Next.js, TypeScript, Drizzle schema definitions, PostgreSQL or SQLite, S3-compatible file storage, and a separate OCR worker.

## Local development

Requirements: Node.js 22+, npm, Python 3.11+, Tesseract with German and English data, Poppler for PDF input, and a running S3-compatible endpoint (or Docker Compose).

```sh
cp .env.example .env
npm install
npm run db:migrate
npm run dev
```

The local defaults use SQLite at `./data/bonvault.db`. Set `DATABASE_DIALECT=postgresql` and `DATABASE_URL` to use PostgreSQL. The database migration is shared across both drivers; SQLite stores its database file at the configured path.

For local OCR, install worker dependencies and run the worker in another terminal:

```sh
python -m venv .venv
. .venv/bin/activate
pip install -r worker/requirements.txt
python -m worker.main
```

The worker requires the same database and S3 environment variables as the app. `OCR_ENGINE=tesseract` is the default. To use PaddleOCR locally, install `worker/requirements-paddle.txt`; for Docker, set `INSTALL_PADDLEOCR=true` when building the worker and set `OCR_ENGINE=paddle`.

## Self-hosted Docker deployment

Create `.env`, set unique strong secrets and passwords, then start the services:

```sh
cp .env.example .env
```

Set at least `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, `SESSION_SECRET` (32+ random characters) and `CRON_SECRET` in `.env`, then run:

```sh
docker compose up -d --build
docker compose logs -f app ocr-worker
```

Open `http://localhost:3000` and create the first account. PostgreSQL and MinIO data are persisted in named Docker volumes. Use URL-safe characters in `POSTGRES_PASSWORD` because Compose places it in the PostgreSQL connection URL. For a public deployment, terminate TLS at a reverse proxy, set `APP_URL` to its HTTPS origin, protect the host and backups, and configure email and VAPID keys if those notification channels are needed.

## Cloud deployment configuration

Set `DEPLOYMENT_MODE=cloud`, use PostgreSQL, configure an S3-compatible private bucket, and provide Stripe keys and price IDs. The included webhook maps subscription prices through `STRIPE_PRO_PRICE_ID` and `STRIPE_FAMILY_PRICE_ID`; route Stripe events to `/api/webhooks/stripe`. Registration is available in both deployment modes, with cloud receipt limits and Stripe billing enabled only in cloud mode.

## Main endpoints

| Endpoint | Purpose |
| --- | --- |
| `POST /api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Local account and session |
| `GET/POST /api/receipts` | Search receipts and securely upload a receipt into the OCR queue |
| `POST /api/receipts/:id/resale-certificate` | Export a selected item's privacy-filtered certificate |
| `POST /api/workspaces/:id/insurance-export` | Export inventory PDF and source receipt files as ZIP |
| `POST /api/inbound/email` | Accept trusted inbound-email attachment webhook payloads |
| `POST /api/cron/notifications` | Dispatch configured reminders using `CRON_SECRET` |
| `POST /api/webhooks/stripe` | Verify Stripe subscription webhook events |

Run checks with `npm test`, `npx tsc --noEmit`, and `python -m unittest tests/worker_parser.test.py`.
