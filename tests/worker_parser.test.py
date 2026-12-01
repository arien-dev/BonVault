import importlib.util
import unittest
from datetime import date
from pathlib import Path

WORKER_PATH = Path(__file__).parents[1] / "worker" / "main.py"
SPEC = importlib.util.spec_from_file_location("bonvault_worker", WORKER_PATH)
worker = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(worker)


class ReceiptParserTests(unittest.TestCase):
    def test_extracts_german_receipt_fields_and_items(self):
        parsed = worker.parse_receipt(
            "SUPERMARKT MUSTER\n01.03.2026 15:32\n"
            "Bio Milch 1,29\nBrot Vollkorn 2,49\nMwSt 19% 0,60\n"
            "Summe EUR 3,78\n"
        )
        self.assertEqual(parsed["merchant_name"], "SUPERMARKT MUSTER")
        self.assertEqual(parsed["purchase_date"], date(2026, 3, 1))
        self.assertEqual(parsed["total_amount_cents"], 378)
        self.assertEqual(parsed["vat_amount_cents"], 60)
        self.assertEqual(parsed["items"][0]["name"], "Bio Milch")

    def test_calendar_deadline_handles_leap_years(self):
        self.assertEqual(worker.add_months(date(2024, 2, 29), 12), date(2025, 2, 28))


if __name__ == "__main__":
    unittest.main()
