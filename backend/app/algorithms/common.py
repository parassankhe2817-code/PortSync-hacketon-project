"""Shared recommendation helpers built on Google OR-Tools CP-SAT."""

from __future__ import annotations

from typing import Any

from ortools.sat.python import cp_model

PRIORITY_WEIGHT = {"LOW": 1, "NORMAL": 2, "HIGH": 3, "URGENT": 4}


def priority_weight(priority: str | None) -> int:
    return PRIORITY_WEIGHT.get(priority or "NORMAL", 2)


def clamp(value: float, low: float = 0.0, high: float = 100.0) -> float:
    return max(low, min(high, value))


def solve_assignment(
    scores: list[list[float]],
    allowed: list[list[bool]] | None = None,
) -> list[tuple[int, int]]:
    """Maximum-score assignment with optional unassigned rows (CP-SAT).

    Rows are items, columns are resources. Each row is assigned at most once
    and each column at most once. This is used instead of the OR-Tools graph
    module, which crashes on this Windows build; CP-SAT is the same library.
    """
    rows = len(scores)
    if rows == 0:
        return []
    cols = len(scores[0]) if scores else 0
    if cols == 0:
        return []
    if allowed is None:
        allowed = [[True] * cols for _ in range(rows)]

    model = cp_model.CpModel()
    x: dict[tuple[int, int], Any] = {}
    y: dict[int, Any] = {}
    for i in range(rows):
        y[i] = model.new_bool_var(f"row_{i}")
        row_terms = []
        for j in range(cols):
            if allowed[i][j]:
                x[i, j] = model.new_bool_var(f"x_{i}_{j}")
                row_terms.append(x[i, j])
        if row_terms:
            model.add(sum(row_terms) == y[i])
        else:
            model.add(y[i] == 0)
    for j in range(cols):
        model.add(sum(x[i, j] for i in range(rows) if (i, j) in x) <= 1)

    objective = []
    for (i, j), var in x.items():
        objective.append(int(round(scores[i][j] * 100)) * var)
    for var in y.values():
        objective.append(1 * var)
    model.maximize(sum(objective))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 3.0
    solver.parameters.num_search_workers = 1
    status = solver.solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return []
    return [
        (i, j)
        for (i, j), var in x.items()
        if solver.value(var) == 1
    ]


def recommendation(
    step: str,
    candidates: list[dict],
    *,
    reason: str,
    impact: str,
    conflicts: list[str] | None = None,
) -> dict:
    available = [c for c in candidates if c.get("available")]
    ranked = sorted(available or candidates, key=lambda c: c["score"], reverse=True)
    best = ranked[0] if ranked else None
    return {
        "step": step,
        "recommended": best["resource"] if best else None,
        "allocation_score": round(best["score"], 2) if best else 0.0,
        "reason": best["reason"] if best else reason,
        "availability": bool(best and best.get("available")),
        "potential_conflicts": conflicts or [],
        "estimated_operational_impact": impact,
        "alternatives": [
            {
                "resource": c["resource"],
                "allocation_score": round(c["score"], 2),
                "reason": c["reason"],
                "available": c.get("available", False),
            }
            for c in ranked[:5]
        ],
    }
