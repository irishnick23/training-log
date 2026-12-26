import { describe, it, expect } from "vitest";
import {
  isoWeek,
  readPlan,
  start,
  outcome,
  pace,
  session,
} from "../src/contract";
import fixture from "./fixtures/plan.json";
describe("portable workout data", () => {
  it("uses ISO weeks across the calendar year", () => {
    expect(isoWeek("2021-01-01")).toBe("2020-W53");
    expect(isoWeek("2026-12-06")).toBe("2026-W49");
  });
  it("rejects invalid week ranges and duplicate exercise identities", () => {
    expect(() => readPlan({ ...fixture, weekEnd: "2030-01-07" })).toThrow();
    const copy = structuredClone(fixture);
    copy.workouts[0].exercises![1].id = "squat";
    expect(() => readPlan(copy)).toThrow();
  });
  it("separates actuals, substitutions, prescription and warmups", () => {
    const p = readPlan(fixture),
      s = start(p, p.workouts[0]);
    expect(s.sets.every((x) => x.reps === null)).toBe(true);
    s.sets[0].exerciseId = "substitute";
    s.sets[0].reps = 12;
    s.sets[0].status = "done";
    s.sets[1].status = "skipped";
    expect(outcome(s)).toBe("partial");
    expect(s.prescription).toEqual(fixture.workouts[0]);
    expect(session.parse(s).sets[0].exerciseId).toBe("substitute");
    s.sets.forEach((x) => (x.status = "done"));
    s.sets.push({ ...s.sets[0], id: "warmup", kind: "warmup", status: "open" });
    expect(outcome(s)).toBe("complete");
  });
  it("calculates seconds per mile only with measurements", () => {
    expect(pace(240, 0.5)).toBe(480);
    expect(pace(240, null)).toBeNull();
    expect(pace(240, 0)).toBeNull();
  });
});

it("checks bike block durations and requires explicit completion", () => {
  const p = readPlan(fixture);
  const bike = {
    type: "bike" as const,
    title: "Bike",
    id: "bike",
    scheduledDate: p.weekStart,
    rounds: 1,
    repeats: 2,
    hardSec: 20,
    easySec: 40,
    restSec: 30,
    warmupSec: 180,
    cooldownSec: 120,
    intervals: [
      { id: "start", phase: "Warm-up" as const, seconds: 180 },
      { id: "efforts", phase: "Work" as const, seconds: 120 },
      { id: "end", phase: "Cool-down" as const, seconds: 120 },
    ],
  };
  const valid = readPlan({ ...p, workouts: [bike] });
  expect(() =>
    readPlan({ ...p, workouts: [{ ...bike, repeats: 3 }] }),
  ).toThrow();
  const s = start(valid, valid.workouts[0]);
  expect(outcome(s)).toBe("partial");
  for (const r of s.intervals) r.status = "done";
  expect(outcome(s)).toBe("complete");
  expect(session.parse(s).intervals).toHaveLength(3);
});
