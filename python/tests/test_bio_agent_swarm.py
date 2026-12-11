"""Tests for bio_agent_swarm.py (unittest; pytest not required).

Run: python3 -m unittest discover -s tests -v
Stage 2/4 logic is verified against the recorded fixture payload from the
verified Dec 8, 2026 live run — no network needed for the test suite.
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import bio_agent_swarm as swarm

FIXTURE = Path(__file__).parent / "fixture_pubmed.json"


class TestTelemetryIntegrity(unittest.TestCase):
    def test_ten_lots(self):
        self.assertEqual(len(swarm.DEFAULT_TELEMETRY), 10)

    def test_lot009_values_exact(self):
        lot = next(r for r in swarm.DEFAULT_TELEMETRY if r["lot"] == "LOT-009")
        self.assertEqual(lot["vcd"], 2.1)
        self.assertEqual(lot["viability"], 76.4)
        self.assertEqual(lot["lactate"], 3.40)

    def test_no_invented_osmolality_or_fold(self):
        for row in swarm.DEFAULT_TELEMETRY:
            self.assertIsNone(row["osmolality"])
            self.assertIsNone(row["fold_expansion"])


class TestZScores(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.results = {lr.lot: lr for lr in swarm.loo_zscores(swarm.DEFAULT_TELEMETRY)}

    def test_lot009_lactate_z(self):
        r = self.results["LOT-009"].parameters["lactate"]
        self.assertAlmostEqual(r.baseline_mean, 1.111, places=3)
        self.assertAlmostEqual(r.baseline_sd, 0.110, places=3)
        self.assertAlmostEqual(r.z, 20.81, delta=0.05)

    def test_lot009_oot_on_all_three(self):
        self.assertEqual(
            sorted(self.results["LOT-009"].oot_parameters),
            ["lactate", "vcd", "viability"],
        )
        self.assertLess(self.results["LOT-009"].parameters["vcd"].z, -2)
        self.assertLess(self.results["LOT-009"].parameters["viability"].z, -2)

    def test_no_other_lot_oot_on_lactate(self):
        for lot, lr in self.results.items():
            if lot != "LOT-009":
                self.assertFalse(lr.parameters["lactate"].oot, lot)


class TestCriticGate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = swarm.load_fixture(FIXTURE)

    def test_gate_pass_on_real_citations(self):
        cited = [r["pmid"] for r in self.records[:4]]
        gate = swarm.critic_gate(cited, self.records)
        self.assertEqual(gate["verdict"], "PASS_VERIFIED")
        self.assertEqual(gate["verified_count"], 4)
        self.assertEqual(gate["ungrounded_pmids_blocked"], [])

    def test_gate_fail_with_fake_pmid(self):
        cited = [r["pmid"] for r in self.records[:4]] + [swarm.FAKE_PMID]
        gate = swarm.critic_gate(cited, self.records)
        self.assertEqual(gate["verdict"], "FAILED")
        self.assertEqual(gate["ungrounded_pmids_blocked"], [swarm.FAKE_PMID])

    def test_gate_fail_closed_on_zero_citations(self):
        gate = swarm.critic_gate([], self.records)
        self.assertEqual(gate["verdict"], "FAILED")


class TestPipelineOffline(unittest.TestCase):
    def test_full_pipeline_with_fixture(self):
        report = swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None)
        self.assertEqual(report["doc_id"], "DEV-CART-2026-Q4-LOT-009")
        self.assertEqual(report["oot_lots"], ["LOT-009"])
        self.assertEqual(report["stage4_critic_gate"]["verdict"], "PASS_VERIFIED")
        self.assertIsNone(report["hitl_signoff"]["qa_reviewer"]["signature"])

    def test_full_pipeline_fake_pmid_blocked(self):
        report = swarm.run_pipeline(simulate_fake_pmid=True,
                                    offline_fixture=FIXTURE, output_dir=None)
        gate = report["stage4_critic_gate"]
        self.assertEqual(gate["verdict"], "FAILED")
        self.assertIn(swarm.FAKE_PMID, gate["ungrounded_pmids_blocked"])


if __name__ == "__main__":
    unittest.main()
