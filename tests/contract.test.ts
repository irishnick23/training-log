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

import { resolveLoads } from "../src/progression";
import type { Entry } from "../src/storage";
import type { Plan, Workout } from "../src/contract";

describe("weekly lift progression", () => {
  function setup(mixed = false) {
    const previous = readPlan(fixture);
    const w = previous.workouts[0];
    if (w.type !== "strength") throw Error("Missing fixture");
    w.exercises = w.exercises.slice(0, 2).map((x, i) => ({
      ...x,
      sets: 3,
      repsMin: mixed && i ? 8 : 4,
      repsMax: mixed && i ? 12 : 6,
      weightLb: 50,
      convention: i ? "machineDisplay" : "barbellTotal",
    }));
    const next: Plan = {
      ...previous,
      id: "next",
      isoWeek: "2030-W02",
      weekStart: "2030-01-07",
      weekEnd: "2030-01-13",
      workouts: [
        {
          ...w,
          scheduledDate: "2030-01-07",
          exercises: w.exercises.map((x) => ({ ...x, weightLb: null })),
        },
      ],
    };
    const s = start(previous, w);
    s.endedAt = s.startedAt;
    s.status = "complete";
    for (const r of s.sets) {
      r.status = "done";
      r.weightLb = 50;
      r.reps = 6;
      s.executionOrder.push(r.id);
    }
    const entry: Entry = { s, sha: null, rev: 1, sync: "pending" };
    const resolve = (
      workout: Workout = next.workouts[0],
      plans = [previous, next],
      entries = [entry],
      plan = next,
    ) => {
      const result = resolveLoads(workout, plan, plans, entries).workout;
      if (result.type !== "strength") throw Error("Expected lift");
      return result.exercises.map((x) => x.weightLb);
    };
    return { s, entry, resolve, previous, next, w };
  }
  it("uses the limits for each lift in a mixed session", () => {
    const { s, resolve, next } = setup(true);
    for (const r of s.sets.slice(3)) r.reps = 12;
    expect(resolve()).toEqual([55, 60]);
    s.sets[4].reps = 11;
    expect(resolve()).toEqual([55, 50]);
    s.sets[4].reps = 8;
    expect(resolve()).toEqual([55, 50]);
    s.sets[4].reps = 7;
    expect(resolve()).toEqual([55, 40]);
    const workout = next.workouts[0];
    if (workout.type !== "strength") throw Error("Missing lift");
    Object.assign(workout.exercises[1], { repsMin: 4, repsMax: 6 });
    expect(resolve()).toEqual([55, null]);
  });
  it("adjusts independently and uses actual loads without changing saved plans", () => {
    const { s, resolve, next } = setup();
    expect(resolve()).toEqual([55, 60]);
    s.sets[1].reps = 5;
    s.sets[4].reps = 3;
    expect(resolve()).toEqual([50, 40]);
    s.sets.slice(0, 3).forEach((r) => (r.weightLb = 65));
    expect(resolve()).toEqual([65, 40]);
    s.sets[1].reps = 3;
    expect(resolve()).toEqual([60, 40]);
    expect(next.workouts[0]).toMatchObject({
      exercises: [{ weightLb: null }, { weightLb: null }],
    });
  });
  it("ignores incomplete, substituted, mixed and unconfirmed results per lift", () => {
    for (const patch of [
      { status: "skipped" },
      { status: "open" },
      { kind: "warmup" },
      { exerciseId: "other" },
      { reps: null },
      { weightLb: null },
      { weightLb: 55 },
      { convention: "perHand" },
    ]) {
      const { s, resolve } = setup();
      s.status = "partial";
      Object.assign(s.sets[0], patch);
      expect(resolve()).toEqual([50, 60]);
    }
  });
  it("keeps manual weights and avoids conflicted, active or missed sessions", () => {
    const { w, s, entry, resolve } = setup();
    expect(resolve(w)).toEqual([50, 50]);
    expect(resolve(undefined, undefined, [])).toEqual([50, 50]);
    entry.sync = "conflict";
    expect(resolve()).toEqual([50, 50]);
    entry.sync = "local";
    s.status = "active";
    s.endedAt = null;
    expect(resolve()).toEqual([50, 50]);
  });
  it("carries progress over a skipped week only once and freezes started sessions", () => {
    const { previous, next, s, entry, resolve } = setup();
    const later = {
      ...next,
      id: "later",
      weekStart: "2030-01-14",
      weekEnd: "2030-01-20",
      isoWeek: "2030-W03",
    };
    expect(resolve(undefined, [previous, next, later], [entry], later)).toEqual(
      [55, 60],
    );
    const frozen = start(
      next,
      resolveLoads(next.workouts[0], next, [previous, next], [entry]).workout,
    );
    s.sets[1].reps = 4;
    expect(resolve()).toEqual([50, 60]);
    expect(frozen.prescription).toMatchObject({
      exercises: [{ weightLb: 55 }, { weightLb: 60 }],
    });
  });

  it("uses earlier days across different workout IDs and new ranges", () => {
    const { previous, w, s, resolve, entry } = setup();
    w.exercises.forEach((e, i) =>
      Object.assign(
        e,
        i ? { repsMin: 10, repsMax: 12 } : { repsMin: 6, repsMax: 8 },
      ),
    );
    s.prescription = structuredClone(w);
    s.sets.forEach((r, i) => (r.reps = i < 3 ? 8 : 9));
    const repeat = {
      ...w,
      id: "repeat",
      scheduledDate: "2030-01-05",
      exercises: w.exercises.map((e) => ({ ...e, weightLb: null })),
    };
    previous.workouts.push(repeat);
    expect(resolve(repeat, [previous], [entry], previous)).toEqual([55, 40]);
    expect(resolve(repeat, [previous], [], previous)).toEqual([50, 50]);
  });
});
