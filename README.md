# PortSync - Digital Twin of a Port

PortSync models a container port as a live digital twin: ships, docks, berths,
cranes, vehicles, drivers, warehouses, containers, operations, dispatch,
maintenance and alerts, with optimization-based recommendations, what-if
simulations and a WebSocket event stream.

The repository contains two parts:

- **`backend/`** - FastAPI + PostgreSQL API: OR-Tools recommendation engine,
  JWT authentication, WebSocket stream and an automated pytest suite.
- **`frontend/`** - React + TypeScript + Vite single-page app: dashboard,
  live digital-twin map and a management screen for every resource.

---

## Important adaptation note

The master development prompt described an SQLite prototype. The project
owner explicitly required **PostgreSQL installed on drive D:** and the schema
from `Postgres database.txt`, so the delivered backend uses **PostgreSQL**.
Everything else in the specification (18 tables, 2 views, 14 indexes, the
ship-to-dispatch flow, dashboard, digital twin, recommendations, simulations,
WebSocket stream and tests) is implemented.

The PostgreSQL DDL and seed data are kept in
`backend/app/database/schema.sql`. A verbatim copy of the source schema is in
`database/schema.sql`.

---

## Verified environment

| Component | Version / location |
| --- | --- |
| Operating system | Windows (win32) |
| Python | 3.12.9 at `D:\Python\Python312` |
| Virtual environment | `backend\.venv` (on drive D:) |
| Node.js / npm | 26.13.1 / 11.20.0 (frontend dev server and build) |
| PostgreSQL | 18.6 at `D:\PostgreSQL\18`, cluster `D:\PostgreSQL\data`, port 5432 |
| Database | `portsync` (tests use `portsync_test`) |
| OR-Tools | 9.15.6755 (CP-SAT) |
| FastAPI / SQLAlchemy | 0.165.0 / 2.1.9 |

> Python 3.15 was present on the machine but has no OR-Tools wheels, which is
> why Python 3.12 is used for the virtual environment.

---

## Features

- **18 relational tables, 2 views, 14 indexes** created idempotently.
- **Ship-to-dispatch workflow**: arrival, berth planning, operations,
  crane/vehicle/driver assignment, container movement, warehouse storage,
  road dispatch and delivery.
- **Recommendation engine** using Google OR-Tools CP-SAT:
  - dock allocation, crane allocation, vehicle allocation, driver allocation,
    warehouse allocation, dispatch load planning and a full workflow planner.
- **Atomic workflow approval**: a reviewed plan is re-validated and applied in
  one transaction (berth, assignments, warehouse storage, dispatch).
- **What-if simulations**: crane failure, vehicle failure, dock closure and
  delay scenarios. Simulating is read-only; applying requires explicit
  `APPROVED` status.
- **Live dashboard** aggregates and a **digital twin** state/summary endpoint.
- **Alert engine** for low fuel, low health, low warehouse capacity, delayed
  ships, delayed containers and equipment failures.
- **JWT authentication** with three roles: `ADMIN`, `PORT_MANAGER`, `OPERATOR`.
- **WebSocket stream** at `/ws/portsync` broadcasting domain events.
- **React single-page frontend**: dashboard, live Leaflet port map, digital
  twin view and a CRUD screen for every resource, with JWT session handling
  and live WebSocket updates.
- **Automated tests** against an isolated PostgreSQL test database.

---

## Project layout

```
PortSync/
  backend/
    app/
      algorithms/        OR-Tools CP-SAT allocators + workflow planner
      database/          connection, idempotent schema.sql, initialization
      models/            SQLAlchemy entities
      routes/            20 API routers (auth, resources, ops, simulations...)
      schemas/           Pydantic request/response models
      security/          bcrypt passwords, JWT, role dependencies
      services/          business rules and status synchronisation
      utils/             errors, responses, serialization, time helpers
      websocket/         connection manager
      config.py          environment-driven settings
      main.py            FastAPI app, routers, error handlers, lifespan
    tests/               pytest suite with isolated test database
    requirements.txt
    .env.example
  frontend/
    src/
      api/               typed API clients (one per resource)
      components/        layout, UI primitives, charts, Leaflet map
      hooks/             auth, fetch, WebSocket, permissions
      pages/             dashboard, digital twin and resource screens
      store/             Zustand stores (auth, live twin, alerts, UI)
      types/             shared API types
    package.json
    vite.config.ts
    .env.example
  database/
    schema.sql           original PostgreSQL schema (verbatim)
  simulation/
    port_simulator.py    end-to-end HTTP simulator against a running API
  setup.ps1              one-shot Windows setup script (backend + frontend)
  README.md
```

---

## Database model

**Tables (18):** `app_user`, `ship`, `dock`, `berth_assignment`, `equipment`,
`crane`, `vehicle`, `driver`, `warehouse`, `container`, `port_operation`,
`resource_assignment`, `dispatch`, `dispatch_container`, `container_event`,
`maintenance`, `alert`, `simulation_log`.

**Views (2):** `v_container_status`, `v_resource_availability`.

**Indexes (14):** `idx_berth_dock_time`, `idx_berth_ship`,
`idx_container_status`, `idx_container_ship`, `idx_container_warehouse`,
`idx_operation_status`, `idx_operation_ship`,
`idx_assignment_equipment_status`, `idx_assignment_operation`,
`idx_dispatch_status`, `idx_event_container_time`,
`idx_maintenance_equipment_status`, `idx_alert_status_severity`,
`idx_simulation_created`.

Initialisation is idempotent: `CREATE TABLE IF NOT EXISTS`, `CREATE VIEW OR
REPLACE` and `CREATE INDEX IF NOT EXISTS`. Sample data is inserted **only when
all 18 tables are empty**, so restarting the API never overwrites real data.

Seed counts: 2 users, 2 ships, 3 docks, 1 berth, 4 equipment (2 cranes, 2
vehicles), 2 drivers, 2 warehouses, 3 containers, 2 operations, 2 resource
assignments, 1 dispatch, 1 dispatch container, 2 container events,
1 maintenance record, 1 alert, 1 simulation.

---

## Setup (Windows / PowerShell)

### 1. Start PostgreSQL

The cluster is not registered as a Windows service:

```powershell
& "D:\PostgreSQL\18\bin\pg_ctl.exe" -D "D:\PostgreSQL\data" `
  -l "D:\PostgreSQL\data\server.log" start
& "D:\PostgreSQL\18\bin\pg_isready.exe" -h localhost -p 5432
```

### 2. One-shot setup

```powershell
cd "D:\hacketon project\PortSync"
.\setup.ps1
```

The script:

1. Locates Python 3.12.
2. Creates `backend\.venv` and installs `requirements.txt`.
3. Creates `backend\.env` from `.env.example` if missing.
4. Starts PostgreSQL if needed.
5. Runs the schema initialiser and prints the verification report.
6. Installs the frontend dependencies with `npm install`.
7. Starts uvicorn on `http://127.0.0.1:8000` and Vite on
   `http://127.0.0.1:5173` (Ctrl+C stops both).

Useful switches: `-SkipInstall` (reuse the venv and `node_modules`),
`-SkipFrontend` (backend only), `-NoStart` (set up only), `-Python <path>`,
`-PgBin <path>`, `-PgData <path>`.

### 3. Manual setup

Backend:

```powershell
cd "D:\hacketon project\PortSync\backend"
D:\Python\Python312\python.exe -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env   # then edit DATABASE_URL and JWT_SECRET_KEY
$env:PYTHONPATH = (Get-Location).Path
.\.venv\Scripts\python.exe -m app.database.initialization
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Frontend (second terminal):

```powershell
cd "D:\hacketon project\PortSync\frontend"
npm.cmd install
Copy-Item .env.example .env   # optional; defaults point at 127.0.0.1:8000
npm.cmd run dev               # http://127.0.0.1:5173
```

> If PowerShell blocks `npm.ps1`, call `npm.cmd` (as shown) or run
> `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`.

Expected initialiser output:

```
[init] verified: 18/18 tables, 2/2 views, 14/14 indexes
[init] database ready
```

### 4. Open the app

- Web UI: <http://127.0.0.1:5173>
- Swagger UI: <http://127.0.0.1:8000/docs>
- OpenAPI JSON: <http://127.0.0.1:8000/openapi.json>
- Health: <http://127.0.0.1:8000/api/health>

---

## Configuration

Settings are read from environment variables and `backend/.env` (see
`.env.example`). The important ones:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLAlchemy PostgreSQL URL. Encode `@` as `%40`. |
| `JWT_SECRET_KEY` | Signing key; use at least 32 random characters. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime (default 480). |
| `WS_REQUIRE_TOKEN` | Require a JWT for the WebSocket (default true). |
| `DEV_ADMIN_PASSWORD` / `DEV_MANAGER_PASSWORD` | Passwords used only when seeding an empty database. |
| `LOW_FUEL_THRESHOLD`, `LOW_HEALTH_THRESHOLD`, `LOW_CAPACITY_THRESHOLD` | Alert thresholds. |
| `CONTAINER_DELAY_HOURS` | Container delay alert window. |
| `CORS_ORIGINS` | Comma-separated allowed browser origins. |

> The application stores **naive UTC**. The SQLAlchemy engine and the
> initialiser force the PostgreSQL session timezone to `UTC`
> (`-c timezone=UTC`), so `NOW()`, `CURRENT_DATE` and Python agree.

---

## Authentication and roles

Seed accounts (created only on an empty database):

| Email | Password | Role |
| --- | --- | --- |
| `admin@portsync.local` | `Admin@12345` | `ADMIN` |
| `manager@portsync.local` | `Manager@12345` | `PORT_MANAGER` |

`POST /api/auth/register` creates `OPERATOR` users. Send the token as
`Authorization: Bearer <token>`.

Role rules:

- **OPERATOR** - day-to-day reads, operations, containers, dispatch,
  maintenance reporting, alerts, recommendations, simulations.
- **PORT_MANAGER** - everything an operator can do, plus workflow approval and
  applying approved simulations.
- **ADMIN** - user management and all manager actions.

---

## API overview

All responses use one envelope:

```json
{ "success": true, "data": {}, "message": "...", "meta": {} }
```

Errors use:

```json
{ "success": false, "error": { "code": "ERROR_CODE", "message": "...", "details": {} } }
```

| Prefix | Highlights |
| --- | --- |
| `/api/auth` | register, login, profile |
| `/api/users` | user administration (admin) |
| `/api/ships` | CRUD, status transitions, arrival, departure |
| `/api/docks` | CRUD, availability, occupancy |
| `/api/berths` | plan, activate, complete, cancel |
| `/api/cranes` | CRUD, available, health, availability, assign |
| `/api/vehicles` | CRUD, available, fuel, availability, assign |
| `/api/drivers` | CRUD, duty status, availability, assignments, assign |
| `/api/warehouses` | CRUD, capacity, incoming, outgoing |
| `/api/containers` | CRUD, events, track, move, warehouse assign/remove, ready-for-dispatch |
| `/api/operations` | CRUD, progress, start, complete, cancel, delayed |
| `/api/assignments` | create, update, activate, complete, cancel, reassign |
| `/api/dispatch` | create, containers, status, delayed |
| `/api/maintenance` | report, start, complete, cancel |
| `/api/alerts` | list, summary, create, generate, acknowledge, resolve |
| `/api/simulations` | create (read-only), status, apply |
| `/api/recommendations` | dock/crane/vehicle/driver/warehouse/dispatch, workflow, approve |
| `/api/dashboard` | live aggregates and crane utilisation |
| `/api/digital-twin` | full state and summary |
| `/ws/portsync` | WebSocket event stream |

List endpoints accept `page` and `page_size`; most accept resource filters
(`status`, `ship_id`, `equipment_id`, ...).

---

## Recommendation engine

All allocators use **OR-Tools CP-SAT** exclusively. The graph
`SimpleLinearSumAssignment` solver crashes with an access violation on this
Windows build, so it is not used.

Each recommendation response contains:

- `step` - `DOCK`, `CRANE`, `VEHICLE`, `DRIVER`, `WAREHOUSE`, `DISPATCH`.
- `recommended` - the best feasible candidate.
- `alternatives` - ranked feasible candidates.
- `availability` - whether an automatic recommendation exists.
- `reason` / diagnostics - why candidates were excluded.

Scoring combines health, capacity headroom, distance/locality, fuel, shift
coverage, warehouse occupancy and priority.

**Workflow approval** (`POST /api/recommendations/workflow/{ship_id}/approve`)
rebuilds the plan, re-validates every step, then applies the requested parts in
a single transaction:

- `create_berth` - plan a berth for the ship.
- `create_assignments` - assign the recommended crane and vehicle/driver.
- `assign_warehouse` - store the ship's unassigned containers.
- `create_dispatch` - create planned road dispatches for ready containers.

You can override any recommendation by supplying `dock_id`,
`crane_equipment_id`, `vehicle_equipment_id`, `driver_id` or `warehouse_id`.

---

## Simulations

`POST /api/simulations` evaluates a scenario and stores a log without changing
operational data. Types: `CRANE_FAILURE`, `VEHICLE_FAILURE`, `DOCK_CLOSURE`,
`DELAY_SCENARIO`, `OTHER`.

Status lifecycle: `CREATED -> REVIEWED -> APPROVED -> REJECTED` (terminal).
`POST /api/simulations/{id}/apply` refuses anything that is not `APPROVED`
(`409 SIMULATION_NOT_APPROVED`). Applying executes the stored `apply_plan`
(reassign equipment or close/move a dock) with re-validation.

---

## WebSocket

Connect with a JWT:

```
ws://127.0.0.1:8000/ws/portsync?token=<access_token>
```

On connect the server sends:

```json
{ "event": "connected", "entity": "portsync", "id": null,
  "data": { "user_id": 1, "role": "ADMIN", "token_required": true } }
```

Send `ping` to receive `pong`. Domain mutations broadcast events such as
`ship.arrived`, `berth.created`, `assignment.created`, `dispatch.created`,
`maintenance.completed`, `alert.created` and `simulation.applied`.

---

## Tests

The suite uses an isolated `portsync_test` database: it is created if missing,
the schema is verified, every test runs against a clean truncate + reseed, and
the development `portsync` database is never touched.

```powershell
cd "D:\hacketon project\PortSync\backend"
$env:PYTHONPATH = (Get-Location).Path
.\.venv\Scripts\python.exe -m pytest -q
```

**Result on this machine: `31 passed`** (about 45 seconds).

The frontend has no unit-test suite; type checking and linting are the
gates:

```powershell
cd "D:\hacketon project\PortSync\frontend"
node .\node_modules\typescript\bin\tsc --noEmit
node .\node_modules\eslint\bin\eslint.js . --ext ts,tsx --report-unused-disable-directives --max-warnings 0
npm.cmd run build
```

Coverage includes:

- authentication, registration, invalid credentials, role enforcement;
- CRUD and lifecycle for ships, berths (including overlap rejection),
  operations, assignments, containers, dispatch (load capacity and driver
  shift), maintenance (equipment status restore) and alerts;
- recommendation endpoints and full workflow planning;
- atomic workflow approval creating a berth;
- simulation approval gate and explicit apply;
- dashboard counts and digital-twin state;
- WebSocket authentication, `connected`, `ping`/`pong` and rejection without a
  token.

---

## End-to-end simulator

With the API running:

```powershell
cd "D:\hacketon project\PortSync\backend"
.\.venv\Scripts\python.exe ..\simulation\port_simulator.py
```

Options:

- `--base-url http://127.0.0.1:8000`
- `--email` / `--password`
- `--scenario full|flow|simulation`
  - `flow` - ship arrival through dispatch delivery only
  - `simulation` - crane-failure what-if only
  - `full` - both (default)

The script creates real rows in the target database. Use a development
database. It widens the selected driver's shift to `00:00-23:59` so dispatch
validation is time-independent.

---

## Design decisions and known limitations

1. **PostgreSQL instead of SQLite** - explicit project-owner requirement; see
   the adaptation note above.
2. **Python 3.12** - required because OR-Tools has no wheels for the system
   Python 3.15.
3. **CP-SAT only** - the OR-Tools graph assignment solver crashes on this
   Windows build; all optimization uses CP-SAT.
4. **Naive UTC everywhere** - the app and the database session both use UTC to
   avoid timezone drift.
5. **Road-only dispatch** - dispatch models trucks; there is no sea/rail leg.
   Route coordinates are not available, so responses omit geometry.
6. **Frontend is a separate Vite app** - it talks to the API over HTTP and
   WebSocket only, so it can be served independently of FastAPI.
7. **Seed inconsistencies are preserved** - the supplied seed has driver 1 with
   an active assignment but `duty_status=AVAILABLE`, and shifts in UTC. Tests
   and the simulator normalise shifts when needed rather than rewriting seed
   data.
8. **`dispatch_container` ORM-only unique constraint** - the ORM model has a
   redundant unique constraint that the database schema does not; it does not
   affect behaviour.
9. **The initialiser never resets data** - once tables contain rows, seeding is
   skipped. To start over, drop and recreate the `portsync` database (or use
   the test database).

---

## Troubleshooting

- **`could not connect to server`** - start PostgreSQL (see step 1) and check
  `D:\PostgreSQL\data\server.log`.
- **`password authentication failed`** - the `@` in the password must be
  `%40` inside `DATABASE_URL`.
- **`No module named app`** - set `PYTHONPATH` to the `backend` directory or run
  from `backend`.
- **OR-Tools install fails** - confirm the venv uses Python 3.12
  (`python -V`).
- **WebSocket closes with 4401** - pass a valid `?token=<access_token>` or set
  `WS_REQUIRE_TOKEN=false` for local debugging only.
