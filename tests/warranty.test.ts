import test from "node:test";
import assert from "node:assert/strict";
import { addCalendarMonths, classifyExpiry, daysRemaining, getDeadlines } from "../src/lib/warranty";

test("calendar month addition clamps month-end dates", () => {
  assert.equal(addCalendarMonths(new Date("2024-01-31T00:00:00.000Z"), 1).toISOString(), "2024-02-29T00:00:00.000Z");
  assert.equal(addCalendarMonths(new Date("2023-08-31T00:00:00.000Z"), 6).toISOString(), "2024-02-29T00:00:00.000Z");
});

test("the receipt deadlines distinguish return, reversal and statutory warranty", () => {
  const deadlines = getDeadlines(new Date("2024-02-29T00:00:00.000Z"), {
    returnDays: 14,
    manufacturerWarrantyMonths: 36
  });
  assert.equal(deadlines.return?.toISOString(), "2024-03-14T00:00:00.000Z");
  assert.equal(deadlines.reversal?.toISOString(), "2025-02-28T00:00:00.000Z");
  assert.equal(deadlines.warranty?.toISOString(), "2026-02-28T00:00:00.000Z");
  assert.equal(deadlines.manufacturer?.toISOString(), "2027-02-28T00:00:00.000Z");
});

test("deadline status uses calendar days, including same-day deadlines", () => {
  const now = new Date("2026-05-01T22:00:00.000Z");
  assert.equal(daysRemaining("2026-05-01T00:00:00.000Z", now), 0);
  assert.equal(classifyExpiry("2026-05-01T00:00:00.000Z", now), "critical");
  assert.equal(classifyExpiry("2026-05-15T00:00:00.000Z", now), "critical");
  assert.equal(classifyExpiry("2026-06-30T00:00:00.000Z", now), "warning");
  assert.equal(classifyExpiry("2026-08-01T00:00:00.000Z", now), "safe");
  assert.equal(classifyExpiry("2026-04-30T00:00:00.000Z", now), "expired");
});
