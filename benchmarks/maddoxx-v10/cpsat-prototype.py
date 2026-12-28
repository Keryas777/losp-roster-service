#!/usr/bin/env python3
"""Synthetic time-expanded CP-SAT prototype for Maddoxx reward cascades."""

import json
import os
import platform
import statistics
import subprocess
import sys
import time
from pathlib import Path

import ortools
from ortools.sat.python import cp_model

NOW = 1_800_000_000
HORIZON = 32
WARMUPS = int(os.environ.get("MADDOXX_CPSAT_WARMUPS", "2"))
REPEATS = int(os.environ.get("MADDOXX_CPSAT_REPEATS", "5"))
WORKERS = max(1, int(os.environ.get("MADDOXX_CPSAT_WORKERS", str(min(4, os.cpu_count() or 1)))))


def event_row(event_id, tier_count, rewards=False):
    tiers = []
    for index in range(tier_count):
        reward_rows = []
        if rewards and index < tier_count - 1:
            reward_rows = [{"resource": "CHAIN_" + str(index + 1), "quantity": 1}]
        tiers.append({"tier": index + 1, "goal": (index + 1) * 10, "rewards": reward_rows})
    return {"id": event_id, "tiers": tiers}


def upgrade(index, event_count, resource_count, points=10):
    gains = {}
    width = min(event_count, 1 + (index % min(3, event_count)))
    for offset in range(width):
        event_id = "event-" + str((index + offset) % event_count)
        gains[event_id] = points
    return {
        "id": "upgrade-" + str(index),
        "gains": gains,
        "costs": [{"resource": "MAT-" + str(index % resource_count), "quantity": 1 + (index % 2)}],
    }


def scenarios():
    case_a = {
        "id": "A",
        "events": [event_row("event-0", 4)],
        "actions": [upgrade(index, 1, 2) for index in range(5)],
        "stock": {"MAT-0": 8, "MAT-1": 8},
        "targets": {"event-0": 4},
        "expected": None,
        "label": "un événement, cinq améliorations, oracle exhaustif"
    }
    case_b = {
        "id": "B",
        "events": [event_row("event-" + str(index), 10) for index in range(4)],
        "actions": [upgrade(index, 4, 6) for index in range(36)],
        "stock": {"MAT-" + str(index): 30 for index in range(6)},
        "targets": {"event-" + str(index): 10 for index in range(4)},
        "expected": None,
        "label": "quatre événements, gains mutualisés, 36 améliorations"
    }
    tiers = []
    for index in range(13):
        rewards = [{"resource": "CHAIN_" + str(index + 1), "quantity": 1}] if index < 12 else []
        tiers.append({"tier": index + 1, "goal": (index + 1) * 10, "rewards": rewards})
    case_d = {
        "id": "D",
        "events": [{"id": "event-0", "tiers": tiers}],
        "actions": [{
            "id": "cascade-upgrade-" + str(index),
            "gains": {"event-0": 10},
            "costs": [{"resource": "CHAIN_" + str(index), "quantity": 1}]
        } for index in range(13)],
        "stock": {"CHAIN_0": 1},
        "targets": {"event-0": 13},
        "expected": {"tiersReached": 13, "actions": 13, "claims": 12, "steps": 25, "totalCost": 13},
        "label": "cascade profonde, réclamation manuelle et financement en chaîne"
    }
    return [case_a, case_b, case_d]


def build_and_solve(case, worker_count=WORKERS):
    model = cp_model.CpModel()
    actions = case["actions"]
    events = case["events"]
    slots = range(HORIZON)
    x = {(action["id"], t): model.NewBoolVar("x_" + action["id"] + "_" + str(t))
         for action in actions for t in slots}

    tiers_by_event = {}
    claim_vars = {}
    pending_by_tier = {}
    for event in events:
        event_id = event["id"]
        tiers_by_event[event_id] = []
        for tier in event["tiers"]:
            tier_id = (event_id, tier["tier"])
            reached = model.NewBoolVar("tier_" + event_id + "_" + str(tier["tier"]))
            tiers_by_event[event_id].append((tier, reached))
            if tier.get("rewards"):
                for t in slots:
                    claim_vars[(event_id, tier["tier"], t)] = model.NewBoolVar(
                        "claim_" + event_id + "_" + str(tier["tier"]) + "_" + str(t)
                    )

    action_by_id = {action["id"]: action for action in actions}
    for action in actions:
        model.Add(sum(x[(action["id"], t)] for t in slots) <= 1)

    operations_by_slot = {t: [] for t in slots}
    for action in actions:
        for t in slots:
            operations_by_slot[t].append(x[(action["id"], t)])
    for key, var in claim_vars.items():
        operations_by_slot[key[2]].append(var)

    used = {t: model.NewBoolVar("used_" + str(t)) for t in slots}
    for t in slots:
        model.Add(sum(operations_by_slot[t]) == used[t])
        if t + 1 < HORIZON:
            model.Add(used[t + 1] <= used[t])

    score_terms = {}
    for event in events:
        event_id = event["id"]
        for tier, reached in tiers_by_event[event_id]:
            terms = []
            for action in actions:
                points = action.get("gains", {}).get(event_id, 0)
                if points:
                    terms.extend(points * x[(action["id"], t)] for t in slots)
            score = sum(terms) if terms else 0
            model.Add(score >= tier["goal"]).OnlyEnforceIf(reached)
            model.Add(score <= tier["goal"] - 1).OnlyEnforceIf(reached.Not())

            tier_claims = [claim_vars[(event_id, tier["tier"], t)]
                           for t in slots if (event_id, tier["tier"], t) in claim_vars]
            if tier_claims:
                model.Add(sum(tier_claims) <= reached)
                pending = model.NewBoolVar("pending_" + event_id + "_" + str(tier["tier"]))
                pending_by_tier[(event_id, tier["tier"])] = pending
                model.Add(pending + sum(tier_claims) == reached)
                for t, claim in enumerate(tier_claims):
                    score_before = []
                    for action in actions:
                        points = action.get("gains", {}).get(event_id, 0)
                        if points:
                            for prior_slot in range(t):
                                score_before.append(points * x[(action["id"], prior_slot)])
                    model.Add((sum(score_before) if score_before else 0) >= tier["goal"]).OnlyEnforceIf(claim)

    resources = set(case["stock"])
    for action in actions:
        resources.update(row["resource"] for row in action.get("costs", []))
    for event in events:
        for tier in event["tiers"]:
            resources.update(row["resource"] for row in tier.get("rewards", []))

    for resource in sorted(resources):
        for t in slots:
            spent = []
            for action in actions:
                quantity = sum(row["quantity"] for row in action.get("costs", []) if row["resource"] == resource)
                if quantity:
                    for action_slot in range(t + 1):
                        spent.append(quantity * x[(action["id"], action_slot)])
            receipts = []
            for event in events:
                for tier in event["tiers"]:
                    quantity = sum(row["quantity"] for row in tier.get("rewards", []) if row["resource"] == resource)
                    if quantity:
                        for claim_slot in range(t):
                            claim = claim_vars.get((event["id"], tier["tier"], claim_slot))
                            if claim is not None:
                                receipts.append(quantity * claim)
            model.Add((sum(spent) if spent else 0) <= case["stock"].get(resource, 0) +
                      (sum(receipts) if receipts else 0))

    event_has_tiers = []
    tier_reached = []
    target_reached = []
    pending_vars = []
    for event in events:
        event_tiers = [reached for _, reached in tiers_by_event[event["id"]]]
        event_has = model.NewBoolVar("event_has_" + event["id"])
        model.AddMaxEquality(event_has, event_tiers)
        event_has_tiers.append(event_has)
        tier_reached.extend(event_tiers)
        target_tier = case["targets"][event["id"]]
        target_reached.extend(reached for tier, reached in tiers_by_event[event["id"]]
                              if tier["tier"] == target_tier)
        for tier, reached in tiers_by_event[event["id"]]:
            if tier.get("rewards"):
                pending_vars.append(pending_by_tier[(event["id"], tier["tier"])])

    total_cost = sum(row["quantity"] * sum(x[(action["id"], t)] for t in slots)
                     for action in actions for row in action.get("costs", []))
    total_steps = sum(used.values())
    cost_bound = sum(row["quantity"] for action in actions for row in action.get("costs", []))
    tier_count = len(tier_reached)
    event_count = len(events)
    pending_bound = tier_count
    w_cost = HORIZON + 1
    w_pending = (cost_bound + 1) * w_cost
    w_target = (pending_bound + 1) * w_pending
    w_tier = (event_count + 1) * w_target
    w_event = (tier_count + 1) * w_tier
    model.Maximize(
        sum(event_has_tiers) * w_event +
        sum(tier_reached) * w_tier +
        sum(target_reached) * w_target -
        sum(pending_vars) * w_pending -
        total_cost * w_cost -
        total_steps
    )

    build_ms = (time.perf_counter() - build_start) * 1000
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 10.0
    solver.parameters.num_search_workers = worker_count
    solver.parameters.random_seed = 17
    solve_start = time.perf_counter()
    status = solver.Solve(model)
    solve_ms = (time.perf_counter() - solve_start) * 1000
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return {
            "buildMs": build_ms,
            "solveMs": solve_ms,
            "status": solver.StatusName(status),
            "tiersReached": None,
            "targetsReached": None,
            "actions": None,
            "claims": None,
            "steps": None,
            "totalCost": None,
            "branches": solver.NumBranches(),
            "conflicts": solver.NumConflicts(),
            "modelVariables": len(model.Proto().variables),
            "modelConstraints": len(model.Proto().constraints)
        }

    selected_actions = [action["id"] for action in actions
                        if any(solver.Value(x[(action["id"], t)]) for t in slots)]
    selected_claims = [key for key, var in claim_vars.items() if solver.Value(var)]
    tiers_value = sum(solver.Value(value) for value in tier_reached)
    targets_value = sum(solver.Value(value) for value in target_reached)
    events_value = sum(solver.Value(value) for value in event_has_tiers)
    cost_value = sum(row["quantity"] for action in actions if action["id"] in selected_actions
                     for row in action.get("costs", []))
    return {
        "buildMs": build_ms,
        "solveMs": solve_ms,
        "status": solver.StatusName(status),
        "tiersReached": tiers_value,
        "targetsReached": targets_value,
        "eventsWithTiers": events_value,
        "actions": len(selected_actions),
        "claims": len(selected_claims),
        "steps": len(selected_actions) + len(selected_claims),
        "totalCost": cost_value,
        "selectedActions": selected_actions,
        "selectedClaims": [list(key) for key in selected_claims],
        "branches": solver.NumBranches(),
        "conflicts": solver.NumConflicts(),
        "modelVariables": len(model.Proto().variables),
        "modelConstraints": len(model.Proto().constraints),
        "solverWallSeconds": solver.WallTime()
    }


def solve_once(case, worker_count=WORKERS):
    global build_start
    build_start = time.perf_counter()
    return build_and_solve(case, worker_count)


def percentile(values, fraction):
    ordered = sorted(values)
    return ordered[max(0, min(len(ordered) - 1, int((len(ordered) - 1) * fraction + 0.999999)))]


def summary(values):
    return {
        "n": len(values),
        "medianMs": statistics.median(values),
        "p95Ms": percentile(values, 0.95),
        "maxMs": max(values),
        "samplesMs": values
    }


def oracle_a():
    best = None
    for mask in range(1 << 5):
        chosen = [index for index in range(5) if mask & (1 << index)]
        points = len(chosen) * 10
        tiers = min(4, points // 10)
        cost = sum(1 + (index % 2) for index in chosen)
        row = (1 if tiers else 0, tiers, 1 if tiers >= 4 else 0, -cost, -len(chosen))
        candidate = {"rank": row, "tiersReached": tiers, "targetsReached": 1 if tiers >= 4 else 0,
                     "totalCost": cost, "actions": len(chosen)}
        if best is None or row > best["rank"]:
            best = candidate
    return best


def run_case(case):
    command = [sys.executable, str(Path(__file__).resolve()), "--single", case["id"]]
    cold_start = time.perf_counter()
    child = subprocess.run(command, capture_output=True, text=True, check=False)
    cold_process_ms = (time.perf_counter() - cold_start) * 1000
    if child.returncode != 0:
        raise RuntimeError(
            "Cold-process run failed for " + case["id"] +
            "\\nstdout:\\n" + child.stdout + "\\nstderr:\\n" + child.stderr
        )
    first = json.loads(child.stdout.strip().splitlines()[-1])
    first["processWallMs"] = cold_process_ms
    first["processStartupAndExitMs"] = max(
        0.0, cold_process_ms - first["buildMs"] - first["solveMs"]
    )
    for _ in range(WARMUPS):
        solve_once(case)
    runs = [solve_once(case) for _ in range(REPEATS)]
    first["totalMs"] = first["buildMs"] + first["solveMs"]
    warm_totals = [row["buildMs"] + row["solveMs"] for row in runs]
    result = {
        "id": case["id"],
        "label": case["label"],
        "firstInvocation": first,
        "warm": {
            "total": summary(warm_totals),
            "modelBuild": summary([row["buildMs"] for row in runs]),
            "solve": summary([row["solveMs"] for row in runs]),
            "status": runs[-1]["status"],
            "tiersReached": runs[-1]["tiersReached"],
            "targetsReached": runs[-1]["targetsReached"],
            "eventsWithTiers": runs[-1].get("eventsWithTiers"),
            "actions": runs[-1]["actions"],
            "claims": runs[-1]["claims"],
            "steps": runs[-1]["steps"],
            "totalCost": runs[-1]["totalCost"],
            "branches": runs[-1]["branches"],
            "conflicts": runs[-1]["conflicts"],
            "modelVariables": runs[-1]["modelVariables"],
            "modelConstraints": runs[-1]["modelConstraints"]
        },
        "rawWarmRuns": runs,
        "personalDataUsed": False
    }
    if case["id"] == "A":
        result["oracle"] = oracle_a()
        result["qualityMatchesOracle"] = (
            result["warm"]["tiersReached"] == result["oracle"]["tiersReached"] and
            result["warm"]["targetsReached"] == result["oracle"]["targetsReached"] and
            result["warm"]["totalCost"] == result["oracle"]["totalCost"]
        )
    if case.get("expected"):
        result["expectedCascade"] = case["expected"]
        result["qualityMatchesExpected"] = all(result["warm"].get(key) == value
                                                for key, value in case["expected"].items())
    return result


if __name__ == "__main__":
    all_cases = scenarios()
    if len(sys.argv) > 2 and sys.argv[1] == "--single":
        case = next(row for row in all_cases if row["id"] == sys.argv[2])
        result = solve_once(case)
        print(json.dumps(result))
    else:
        output_path = Path(sys.argv[1] if len(sys.argv) > 1 else
                           "artifacts/maddoxx-v10/cpsat-prototype.json")
        output_path.parent.mkdir(parents=True, exist_ok=True)
        report = {
            "schemaVersion": 1,
            "label": "synthetic-only time-expanded CP-SAT prototype",
            "sourceCommit": os.environ.get("GITHUB_SHA", "local-unpinned"),
            "runtime": {
                "python": platform.python_version(),
                "ortools": ortools.__version__,
                "platform": platform.platform(),
                "cpuCount": os.cpu_count()
            },
            "horizon": HORIZON,
            "parallelWorkers": WORKERS,
            "repeats": REPEATS,
            "warmups": WARMUPS,
            "personalDataUsed": False,
            "scenarios": [run_case(case) for case in all_cases]
        }
        output_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
        for row in report["scenarios"]:
            print(json.dumps({
                "scenario": row["id"],
                "medianMs": round(row["warm"]["total"]["medianMs"], 3),
                "p95Ms": round(row["warm"]["total"]["p95Ms"], 3),
                "status": row["warm"]["status"],
                "tiers": row["warm"]["tiersReached"],
                "actions": row["warm"]["actions"],
                "claims": row["warm"]["claims"],
                "steps": row["warm"]["steps"],
                "qualityMatchesOracle": row.get("qualityMatchesOracle"),
                "qualityMatchesExpected": row.get("qualityMatchesExpected")
            }))
