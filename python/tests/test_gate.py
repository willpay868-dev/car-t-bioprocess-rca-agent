"""Tests for gate.py — the named-human sign-off gate.

The shipped sample report is UNSIGNED and must stay that way; these
tests exercise the gate on in-memory report dicts only.
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import bio_agent_swarm as swarm
import gate

FIXTURE = Path(__file__).parent / "fixture_pubmed.json"


def passed_report():
    return swarm.run_pipeline(offline_fixture=FIXTURE, output_dir=None)


def failed_report():
    return swarm.run_pipeline(simulate_fake_pmid=True,
                              offline_fixture=FIXTURE, output_dir=None)


class TestSignoffGate(unittest.TestCase):
    def test_fresh_passed_report_awaits_signoff(self):
        report = passed_report()
        self.assertEqual(gate.signoff_status(report), "awaiting_signoff")
        self.assertIsNone(report["hitl_signoff"]["qa_reviewer"]["signature"])
        self.assertIsNone(report["hitl_signoff"]["msat_reviewer"]["signature"])

    def test_failed_gate_report_is_blocked(self):
        report = failed_report()
        self.assertEqual(gate.signoff_status(report), "blocked")
        with self.assertRaises(gate.SignoffBlocked) as ctx:
            gate.approve_signoff(report, "A. Reviewer", "QA")
        self.assertEqual(ctx.exception.reason, "critic_gate_not_passed")

    def test_missing_name_blocked(self):
        with self.assertRaises(gate.SignoffBlocked) as ctx:
            gate.approve_signoff(passed_report(), "  ", "QA")
        self.assertEqual(ctx.exception.reason, "missing_approver_name")

    def test_invalid_role_blocked(self):
        with self.assertRaises(gate.SignoffBlocked) as ctx:
            gate.approve_signoff(passed_report(), "A. Reviewer", "CEO")
        self.assertEqual(ctx.exception.reason, "invalid_role")

    def test_two_roles_complete_approval(self):
        report = passed_report()
        report = gate.approve_signoff(report, "A. Reviewer", "QA",
                                      on_date="2026-12-27")
        self.assertEqual(gate.signoff_status(report), "partially_signed")
        self.assertEqual(report["hitl_signoff"]["qa_reviewer"]["name"],
                         "A. Reviewer")
        report = gate.approve_signoff(report, "B. Reviewer", "MSAT",
                                      on_date="2026-12-27")
        self.assertEqual(gate.signoff_status(report), "approved")
        self.assertEqual(report["hitl_signoff"]["status"], "approved")

    def test_double_sign_same_role_blocked(self):
        report = gate.approve_signoff(passed_report(), "A. Reviewer", "QA")
        with self.assertRaises(gate.SignoffBlocked) as ctx:
            gate.approve_signoff(report, "C. Reviewer", "QA")
        self.assertEqual(ctx.exception.reason, "role_already_signed")

    def test_input_report_not_mutated(self):
        report = passed_report()
        gate.approve_signoff(report, "A. Reviewer", "QA")
        self.assertIsNone(report["hitl_signoff"]["qa_reviewer"]["signature"])


if __name__ == "__main__":
    unittest.main()
