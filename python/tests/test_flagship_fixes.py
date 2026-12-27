"""Flagship-fix tests (Dec 27, 2026): dynamic Stage 3 synthesis.

Guards the removal of the hardcoded LOT-009 narrative from synthesize():
the mechanism/CAPAs must be computed from whichever lots are actually
flagged, all flagged lots must flow through (no first-lot truncation),
the LOT-009 reference values may appear only when LOT-009 is flagged,
and the doc ID must derive from the flagged lots.
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import bio_agent_swarm as swarm

FIXTURE = Path(__file__).parent / "fixture_pubmed.json"


def spaced_base():
    """Evenly spaced 10-lot dataset: max LOO |z| ~1.94, nothing flags."""
    def spaced(lo, hi):
        return [round(lo + (hi - lo) * i / 9, 3) for i in range(10)]
    vcd, via, lac = spaced(4.60, 5.20), spaced(92.8, 95.4), spaced(0.90, 1.30)
    return [{"lot": f"LOT-{i + 1:03d}", "vcd": vcd[i],
             "viability": round(via[i], 2), "lactate": lac[i],
             "osmolality": None, "fold_expansion": None}
            for i in range(10)]


def alt_telemetry():
    telemetry = spaced_base()
    for row in telemetry:
        if row["lot"] == "LOT-004":
            row.update(vcd=2.3, viability=78.0, lactate=3.10)
    return telemetry


class TestDynamicSynthesis(unittest.TestCase):
    def test_alternate_lot_has_no_lot009_narrative(self):
        report = swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None,
                                    telemetry=alt_telemetry())
        self.assertEqual(report["oot_lots"], ["LOT-004"])
        mech = report["stage3_synthesis"]["mechanism"]
        self.assertIn("LOT-004", mech)
        self.assertNotIn("LOT-009", mech)
        self.assertNotIn("3.40", mech)
        self.assertNotIn("368", mech)
        self.assertIsNone(report["lot009_reference_values"])
        self.assertEqual(report["doc_id"], "DEV-CART-2026-Q4-LOT-004")

    def test_capa_limits_are_computed_not_hardcoded(self):
        report = swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None,
                                    telemetry=alt_telemetry())
        entry = next(e for e in report["stage1_oot_detection"]
                     if e["lot"] == "LOT-004")
        lac = entry["parameters"]["lactate"]
        expected_limit = f"{lac['baseline_mean'] + 2 * lac['baseline_sd']:.2f}"
        capas = "\n".join(report["stage3_synthesis"]["capas"])
        self.assertIn(expected_limit, capas)

    def test_in_control_dataset(self):
        report = swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None,
                                    telemetry=spaced_base())
        self.assertEqual(report["oot_lots"], [])
        self.assertIn("state of control",
                      report["stage3_synthesis"]["mechanism"])
        self.assertEqual(report["doc_id"], "DEV-CART-2026-Q4-IN-CONTROL")

    def test_multi_lot_all_flagged_no_truncation(self):
        telemetry = [dict(r) for r in swarm.DEFAULT_TELEMETRY]
        for row in telemetry:
            if row["lot"] == "LOT-004":
                row["lactate"] = 3.10
        report = swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None,
                                    telemetry=telemetry)
        self.assertEqual(report["oot_lots"], ["LOT-004", "LOT-009"])
        findings = "\n".join(report["stage3_synthesis"]["findings"])
        self.assertIn("LOT-004", findings)
        self.assertIn("LOT-009", findings)
        self.assertEqual(report["doc_id"], "DEV-CART-2026-Q4-MULTI-2-LOTS")
        self.assertIsNotNone(report["lot009_reference_values"])


if __name__ == "__main__":
    unittest.main()
