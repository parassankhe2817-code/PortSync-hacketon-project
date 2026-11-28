# PortSync Frontend - Backend Gaps

This file lists the places where the frontend needed something from the backend
that does not exist in the OpenAPI contract. The UI shows an honest state for
each of these instead of faking data.

## Authentication and users

- **User deactivation is not supported.** The backend only exposes
  `DELETE /api/users/{user_id}` (and refuses deletion when the user is
  referenced by alerts or simulations). There is no `is_active` / deactivate
  endpoint, so the User Management page can only delete accounts, never
  deactivate them.
- **User email cannot be changed.** `PATCH /api/users/{user_id}` accepts
  `full_name`, `role` and `password` only. The edit form therefore disables
  email editing.
- **No "current password" requirement on admin password resets.** Admins can
  reset any user's password without the old password; only the self-service
  profile endpoint requires `current_password`.

## Ships

- **No ship delay field.** Delay tracking exists for operations and dispatches
  only. Ship status transitions are enforced by the backend, but there is no
  `is_delayed` or estimated-delay value on a ship. The Ships page therefore
  does not show a delay badge for ships.
- **No endpoint to list delayed ships.** Only `/api/operations/delayed` and
  `/api/dispatch/delayed` exist.

## Docks and berths

- **Dock list does not include current ship.** `GET /api/docks` returns dock
  records only; current occupancy is derived in the frontend from the active
  berth assignments (`GET /api/berths?status=ACTIVE`) and the ships list. The
  dedicated `GET /api/docks/{id}/occupancy` endpoint exists and can be used for
  a single dock if needed.
- **No berth "assign ship to dock" shortcut endpoint.** Berths are created
  through `POST /api/berths` with `ship_id`, `dock_id`, `planned_start` and
  `planned_end`; activation/completion/cancellation are separate actions. The
  UI exposes these as distinct steps, matching the backend.

## Equipment, vehicles and drivers

- **No combined equipment endpoint.** Cranes and vehicles are exposed through
  `/api/cranes` and `/api/vehicles`; the digital twin merges them client-side
  for the map and for assignment dropdowns.
- **Crane/vehicle utilisation is only available through the dashboard.**
  `GET /api/dashboard/crane-utilization` is used; there is no per-crane
  utilisation history endpoint beyond that.
- **No endpoint to attach a driver to a crane assignment directly.** The crane
  assign endpoint accepts an optional `driver_id`, but driver-vehicle pairings
  are derived by the backend from assignments and dispatches.

## Containers

- **No container search endpoint beyond list filters.** Filtering by ship,
  warehouse, status, type and priority is supported via query parameters; free
  text search is matched against `container_number` by the backend.
- **Container movement history is read-only.** Events are created implicitly by
  `POST /api/containers/{id}/move` and `POST /api/containers/{id}/warehouse`;
  there is no edit/delete event endpoint.

## Operations and assignments

- **Operation progress is backend-computed.** `progress_percent` and
  `is_delayed` come from the backend and are only displayed.
- **No "approve assignment" endpoint separate from activate.** Approval is
  represented by activating an assignment; the role matrix gates this to
  PORT_MANAGER/ADMIN in the UI even though the backend allows operators.

## Alerts

- **No alert search or free-text filter.** Filtering is by severity, type,
  status, equipment, ship and container only.
- **No bulk acknowledge/resolve.** Each alert is handled individually.

## Recommendations and simulations

- **Recommendations never change data by themselves.** Only
  `POST /api/recommendations/workflow/{ship_id}/approve` mutates records, and
  only for PORT_MANAGER/ADMIN. The UI keeps a clear "recommendation only"
  banner and a confirmation dialog.
- **Simulation apply is only allowed when status is APPROVED.** The backend
  rejects other states; the Apply button is disabled otherwise.
- **No simulation edit endpoint.** A simulation can only have its status
  changed or be applied; scenario fields are immutable after creation.

## Map (digital twin)

- **No latitude/longitude fields exist anywhere in the backend.** The map uses
  `src/config/portLayout.ts`, an illustrative layout. Docks, warehouses and
  equipment without an entry in that file are placed in a clearly marked
  "Unmapped resources" area. Positions are never stored in or sent to the
  backend.
- **Dispatch is road-only.** There is no transport-mode field; the destination
  text may name a rail yard but no rail option is modelled.

## General

- **Pagination caps.** List endpoints accept `page_size` up to 100. Pages that
  need all records (for example dock/ship selectors) request 100 and note the
  cap in the UI where relevant.
- **WebSocket is the only push channel.** If it is down, pages continue to work
  through normal REST calls and show a "Reconnecting"/"Offline" indicator.
- **No deactivate endpoint for users** (see above); deletion is the only
  removal option and is refused for referenced accounts.
