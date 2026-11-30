# Mad Planner

Mad Planner is a self-hosted meal-planning, recipe-management, and grocery-planning application.

The project is being built incrementally as a modular monolith:

- React and TypeScript frontend
- FastAPI backend
- PostgreSQL database
- Docker Compose deployment

For recipe photographs, see [Book scanning](docs/book-scanning.md). OCR runs locally with bundled English, Danish, and Dutch models.

For optional recipe photo variants, sign in as a system administrator and save an API key in **Admin → OpenAI integration**. The key is encrypted in this instance’s database using the existing `MFA_ENCRYPTION_KEY` and is never returned to the browser. Keep that encryption key when restoring a backup. A saved key takes precedence over an existing `OPENAI_API_KEY` server environment setting. Removing the saved key restores that environment fallback if it is set.

Use an OpenAI project key with access to the ChatGPT image model. Camera capture and file uploads work without a key. An editor must choose **Generate four variants** before Mad Planner sends a photo to OpenAI. Generated previews are temporary and only the chosen photo is saved.

## Run the complete application

For opt-in notifications while the app is closed, see [Background Web Push](docs/background-push.md). Administrator signing-key setup and HTTPS are required.

Copy the example environment file, then build and start all three services:

```powershell
Copy-Item .env.example .env
docker compose up --build -d
```

Open <http://localhost:8080>. The web container serves the React application and proxies `/api` requests internally to FastAPI. PostgreSQL data is retained in the named `postgres_data` volume.

On a brand-new database, the first-owner screen asks how the recipe collection should begin. Choose **Start with example recipes** to add five editable recipes for trying the planner and grocery list, or **Start with an empty collection** for a clean installation. This choice appears only during initial setup and never replaces recipes in an existing database.

Open **Family → Help → Welcome guide** for interactive tips on recipes, imports,
planning, groceries, feedback, and Updates. Use **Try this page** to explore while
the guide stays open. **Family settings guide** starts with personal settings.
Future feature work must review the translated tips in
`apps/web/src/components/welcomeGuideContent.ts` as required by `AGENTS.md`.

Check container health with:

```powershell
docker compose ps
```

Stop the application without deleting its database data:

```powershell
docker compose down
```

The `.env` file is ignored by Git. Change its password before deploying outside local development.

## TrueNAS SCALE deployment

The production override stores PostgreSQL in a TrueNAS dataset and makes the network bind address configurable. Follow the complete [TrueNAS deployment guide](docs/truenas-deployment.md) for setup, backups, restores, and updates.

Before exposing Mad Planner beyond localhost, follow the [HTTPS setup guide](docs/https-setup.md). It includes the optional Cloudflare Tunnel Compose deployment as well as Caddy and TrueNAS guidance. HTTPS is required for secure production cookies and reliable phone notifications.

Create a portable local database backup with `.\scripts\backup-database.ps1` on Windows or `sh scripts/backup-database.sh` on Linux/TrueNAS.

## Database migrations

Run schema migrations from `apps/api` with:

```powershell
alembic upgrade head
```

Inside the Compose stack, use:

```powershell
docker compose exec api alembic upgrade head
```

Every database schema change must be represented by an Alembic migration.
The API container applies pending migrations automatically before it starts serving requests.

## Recipe API

The initial recipe API is available under `/api/v1/recipes`:

```text
GET    /api/v1/recipes
POST   /api/v1/recipes
GET    /api/v1/recipes/{recipe_id}
PUT    /api/v1/recipes/{recipe_id}
DELETE /api/v1/recipes/{recipe_id}
```

Interactive API documentation is available at <http://localhost:8080/api/docs> when the Compose stack is running.

## Current status

Phases 1–7 are complete. Mad Planner includes recipe management and importing, tags, weekly meal planning, smart suggestions, leftovers, and grocery-list generation. Phase 8 prepares the Compose stack for TrueNAS SCALE deployment.

## Backend development

From `apps/api`, create and activate a virtual environment, then install the development dependencies:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
```

Run the API:

```powershell
uvicorn madplanner.main:app --reload
```

Open <http://127.0.0.1:8000/api/v1/health>. A healthy API returns:

```json
{"status":"ok","service":"madplanner-api","database":"not_checked"}
```

The database-aware readiness check is available at <http://127.0.0.1:8000/api/v1/health/ready>. It returns HTTP `200` when PostgreSQL is reachable and HTTP `503` otherwise.

Run the tests:

```powershell
pytest
```

## Frontend development

From `apps/web`, install dependencies and run the development server:

```powershell
npm install
npm run dev
```

Vite opens the frontend at <http://127.0.0.1:5173> and proxies `/api` requests to the locally running backend. Use `npm test`, `npm run lint`, and `npm run build` to verify frontend changes.

## Roadmap

See [TODO.md](TODO.md) for phase boundaries and progress. The [expanded product roadmap](docs/product-roadmap.md) covers family settings, recipe classification, persistent groceries, media/OCR, languages, strong authentication, and deployment resilience.
