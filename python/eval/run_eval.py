#!/usr/bin/env python3
"""Golden eval runner for the CAR-T RCA flagship package.

Runs the cases in eval/golden_cases.json against the real pipeline and
gates. Every expectation is checked with a plain comparison; there is no
logic in this runner that can force a pass — a mismatch is a FAIL and
the process exits 1.

The frame_consistency case recomputes every z-score with an INDEPENDENT
leave-one-out implementation (statistics.pstdev, written here, not
imported from bio_agent_swarm) and compares it against the report, so a
second hidden computation frame in the engine would be caught.

Run: python3 eval/run_eval.py   (from the python/ directory)
"""

from __future__ import annotations

import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import bio_agent_swarm as swarm
import gate as signoff_gate

HERE = Path(__file__).parent
FIXTURE = HERE.parent / "tests" / "fixture_pubmed.json"
CASES = json.loads((HERE / "golden_cases.json").read_text())["cases"]


def loo_recompute(telemetry):
    """Independent LOO z-score implementation for cross-checking."""
    out = {}
    params = ["vcd", "viability", "lactate", "osmolality", "fold_expansion"]
    for param in params:
        recorded = [(row["lot"], float(row[param]))
                    for row in telemetry if row.get(param) is not None]
        if len(recorded) < 3:
            continue
        for i, (lot, value) in enumerate(recorded):
            baseline = [v for j, (_, v) in enumerate(recorded) if j != i]
            mean = statistics.fmean(baseline)
            sd = statistics.pstdev(baseline)
            if sd == 0:
                continue
            out[(lot, param)] = {
                "mean": mean, "sd": sd, "z": (value - mean) / sd,
            }
    return out


class Failures:
    def __init__(self):
        self.items = []

    def check(self, cond, label):
        if not cond:
            self.items.append(label)


def run_pipeline_case(case, f):
    report = swarm.run_pipeline(
        simulate_fake_pmid=case.get("simulate_fake_pmid", False),
        offline_fixture=FIXTURE,
        output_dir=None,
        telemetry=case.get("telemetry"),
    )
    exp = case["expect"]
    gate = report["stage4_critic_gate"]
    if "verdict" in exp:
        f.check(gate["verdict"] == exp["verdict"],
                f"verdict {gate['verdict']!r} != {exp['verdict']!r}")
    if "oot_lots" in exp:
        f.check(report["oot_lots"] == exp["oot_lots"],
                f"oot_lots {report['oot_lots']} != {exp['oot_lots']}")
    if "doc_id" in exp:
        f.check(report["doc_id"] == exp["doc_id"],
                f"doc_id {report['doc_id']!r} != {exp['doc_id']!r}")
    if "gate_blocked_contains" in exp:
        for pmid in exp["gate_blocked_contains"]:
            f.check(pmid in gate["ungrounded_pmids_blocked"],
                    f"{pmid} not in blocked {gate['ungrounded_pmids_blocked']}")
    if "signoff_status" in exp:
        actual = signoff_gate.signoff_status(report)
        f.check(actual == exp["signoff_status"],
                f"signoff_status {actual!r} != {exp['signoff_status']!r}")
    if "reference_values" in exp:
        f.check(report["lot009_reference_values"] == exp["reference_values"],
                "lot009_reference_values mismatch")
    mech = report["stage3_synthesis"]["mechanism"]
    for text in exp.get("mechanism_contains", []):
        f.check(text in mech, f"mechanism missing {text!r}")
    for text in exp.get("mechanism_not_contains", []):
        f.check(text not in mech, f"mechanism must not contain {text!r}")
    findings = "\n".join(report["stage3_synthesis"]["findings"])
    for lot in exp.get("findings_mention_lots", []):
        f.check(lot in findings, f"findings missing {lot}")
    entries = {e["lot"]: e for e in report["stage1_oot_detection"]}
    for zc in exp.get("z_checks", []):
        actual = entries[zc["lot"]]["parameters"][zc["param"]]["z"]
        f.check(abs(actual - zc["approx"]) <= zc["tol"],
                f"z[{zc['lot']}][{zc['param']}] {actual:.4f} "
                f"not within {zc['tol']} of {zc['approx']}")


def run_gate_case(case, f):
    records = swarm.load_fixture(FIXTURE)
    if "cited" in case:
        cited = list(case["cited"])
    else:
        cited = [r["pmid"] for r in records[:case["cited_from_fixture_first"]]]
        cited += case.get("cited_extra", [])
    gate = swarm.critic_gate(cited, records)
    exp = case["expect"]
    f.check(gate["verdict"] == exp["verdict"],
            f"verdict {gate['verdict']!r} != {exp['verdict']!r}")
    if "blocked" in exp:
        f.check(gate["ungrounded_pmids_blocked"] == exp["blocked"],
                f"blocked {gate['ungrounded_pmids_blocked']} != {exp['blocked']}")


def run_signoff_case(case, f):
    report = swarm.run_pipeline(
        simulate_fake_pmid=case.get("simulate_fake_pmid", False),
        offline_fixture=FIXTURE,
        output_dir=None,
    )
    for step in case["steps"]:
        try:
            report = signoff_gate.approve_signoff(
                report, step["name"], step["role"])
        except signoff_gate.SignoffBlocked as exc:
            f.check(step["expect"] == "blocked",
                    f"step {step} unexpectedly blocked: {exc.reason}")
            f.check(exc.reason == step.get("reason"),
                    f"block reason {exc.reason!r} != {step.get('reason')!r}")
        else:
            f.check(step["expect"] == "ok",
                    f"step {step} unexpectedly succeeded")
    actual = signoff_gate.signoff_status(report)
    f.check(actual == case["expect"]["final_status"],
            f"final_status {actual!r} != {case['expect']['final_status']!r}")


def run_frame_case(case, f):
    report = swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None)
    expected = loo_recompute(report["telemetry"])
    tol = case["expect"]["tol"]
    compared = 0
    for entry in report["stage1_oot_detection"]:
        for param, r in entry["parameters"].items():
            exp = expected.get((entry["lot"], param))
            f.check(exp is not None,
                    f"no recompute for {entry['lot']}/{param}")
            if exp is None:
                continue
            compared += 1
            f.check(abs(r["z"] - exp["z"]) <= tol,
                    f"z mismatch {entry['lot']}/{param}: "
                    f"{r['z']} vs recompute {exp['z']}")
            f.check(abs(r["baseline_mean"] - exp["mean"]) <= tol,
                    f"mean mismatch {entry['lot']}/{param}")
            f.check(abs(r["baseline_sd"] - exp["sd"]) <= tol,
                    f"sd mismatch {entry['lot']}/{param}")
    f.check(compared > 0, "frame case compared zero values")


RUNNERS = {
    "pipeline": run_pipeline_case,
    "gate": run_gate_case,
    "signoff": run_signoff_case,
    "frame_consistency": run_frame_case,
}


def main() -> int:
    passed = 0
    for case in CASES:
        f = Failures()
        try:
            RUNNERS[case["kind"]](case, f)
        except Exception as exc:  # a crash is a failure, never a pass
            f.items.append(f"exception: {type(exc).__name__}: {exc}")
        if f.items:
            print(f"FAIL {case['id']}")
            for item in f.items:
                print(f"     - {item}")
        else:
            passed += 1
            print(f"PASS {case['id']}")
    print(f"EVAL: {passed}/{len(CASES)} passed")
    return 0 if passed == len(CASES) else 1


if __name__ == "__main__":
    sys.exit(main())
