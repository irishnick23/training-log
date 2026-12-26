import { z } from "zod";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/);
const positive = z.number().positive(),
  quantity = z.number().nonnegative();
const count = z.number().int().positive().max(999);
const date = z.iso.date(),
  instant = z.iso.datetime({ offset: true });
const week = z.string().regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/);
const common = {
  id,
  title: z.string().min(1),
  scheduledDate: date,
  note: z.string().optional(),
};
const convention = z.enum([
  "barbellTotal",
  "perHand",
  "machineDisplay",
  "bodyweight",
  "addedBodyweight",
]);
export const exercise = z.strictObject({
  id,
  name: z.string().min(1),
  convention,
  sets: count,
  repsMin: count,
  repsMax: count,
  weightLb: quantity.nullable(),
});
const strength = z.strictObject({
  ...common,
  type: z.literal("strength"),
  exercises: z.array(exercise).min(1),
});
const interval = z.strictObject({
  id,
  phase: z.enum(["Warm-up", "Work", "Recovery", "Cool-down"]),
  seconds: positive,
  speedMph: positive.optional(),
  inclinePct: z.number().optional(),
  paceSecPerMile: positive.optional(),
  hrBpm: z.tuple([count, count]).optional(),
});
const run = z.strictObject({
  ...common,
  type: z.literal("run"),
  mode: z.enum(["treadmill", "outdoor"]),
  intervals: z.array(interval).min(1),
});
const movement = z.strictObject({
  id,
  name: z.string().min(1),
  reps: count,
  basis: z.enum(["total", "per side", "alternating total", "unconfirmed"]),
  equipment: z.enum(["bell", "bodyweight"]),
});
const bell = z.strictObject({
  ...common,
  type: z.literal("complex"),
  rounds: count,
  weightLb: quantity.nullable(),
  restSec: z.tuple([quantity, quantity]),
  movements: z.array(movement).min(1),
});
export const workout = z.discriminatedUnion("type", [
  strength,
  run,
  z.strictObject({
    ...common,
    type: z.literal("bike"),
    rounds: count.max(30),
    repeats: count.max(60),
    hardSec: count,
    easySec: count,
    restSec: count,
    warmupSec: count,
    cooldownSec: count,
    intervals: z.array(interval).min(1),
  }),
  bell,
  z.strictObject({ ...common, type: z.literal("recovery") }),
  z.strictObject({ ...common, type: z.literal("rest") }),
]);
export const plan = z.strictObject({
  schemaVersion: z.literal(1),
  id,
  isoWeek: week,
  weekStart: date,
  weekEnd: date,
  createdAt: instant,
  workouts: z.array(workout).min(1),
});
const status = z.enum(["open", "done", "partial", "skipped"]);
export const set = z.strictObject({
  id,
  prescriptionId: id.nullable(),
  exerciseId: id,
  name: z.string(),
  convention,
  kind: z.enum(["working", "warmup"]),
  status,
  reps: quantity.int().nullable(),
  weightLb: quantity.nullable(),
});
const segment = z.strictObject({
  id,
  status,
  seconds: quantity.nullable(),
  speedMph: positive.nullable(),
  inclinePct: z.number().nullable(),
  distanceMiles: quantity.nullable(),
  paceSecPerMile: positive.nullable(),
});
const round = z.strictObject({
  id,
  status,
  weightLb: quantity.nullable(),
  restSec: quantity.nullable(),
  movements: z.array(
    z.strictObject({
      id,
      reps: quantity.int().nullable(),
      basis: movement.shape.basis,
    }),
  ),
});
export const session = z.strictObject({
  schemaVersion: z.literal(1),
  id,
  planId: id,
  isoWeek: week,
  prescription: workout,
  startedAt: instant,
  endedAt: instant.nullable(),
  actualDate: date,
  updatedAt: instant,
  status: z.enum(["active", "partial", "complete"]),
  notes: z.string(),
  sets: z.array(set),
  intervals: z.array(segment),
  rounds: z.array(round),
  executionOrder: z.array(id),
});
export type Plan = z.infer<typeof plan>;
export type Workout = z.infer<typeof workout>;
export type Session = z.infer<typeof session>;
export type SetRow = z.infer<typeof set>;
export function localDate(d: Date) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export function isoWeek(day: string) {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear(),
    n = Math.ceil(((+d - Date.UTC(year, 0, 1)) / 86400000 + 0.5) / 7);
  return year + "-W" + String(n).padStart(2, "0");
}
export function readPlan(input: unknown) {
  const p = plan.parse(input);
  const start = new Date(p.weekStart + "T12:00:00Z"),
    end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  if (
    start.getUTCDay() !== 1 ||
    end.toISOString().slice(0, 10) !== p.weekEnd ||
    isoWeek(p.weekStart) !== p.isoWeek
  )
    throw Error("Check the week dates.");
  function unique(items: { id: string }[]) {
    if (new Set(items.map((x) => x.id)).size !== items.length)
      throw Error("Repeated prescription ID.");
  }
  unique(p.workouts);
  for (const w of p.workouts) {
    if (w.scheduledDate < p.weekStart || w.scheduledDate > p.weekEnd)
      throw Error("Workout outside the plan week.");
    if (w.type === "strength") {
      unique(w.exercises);
      if (w.exercises.some((e) => e.repsMin > e.repsMax))
        throw Error("Invalid rep range.");
    }
    if (w.type === "run" || w.type === "bike") unique(w.intervals);
    if (w.type === "bike") {
      const expected: [string, number][] = [["Warm-up", w.warmupSec]];
      for (let i = 0; i < w.rounds; i++) {
        if (i) expected.push(["Recovery", w.restSec]);
        expected.push(["Work", w.repeats * (w.hardSec + w.easySec)]);
      }
      expected.push(["Cool-down", w.cooldownSec]);
      if (
        expected.length !== w.intervals.length ||
        expected.some(
          ([phase, sec], i) =>
            w.intervals[i].phase !== phase || w.intervals[i].seconds !== sec,
        )
      )
        throw Error("Bike timing mismatch.");
    }
    if (w.type === "complex") unique(w.movements);
  }
  return p;
}
export function start(p: Plan, w: Workout): Session {
  const now = new Date();
  return {
    schemaVersion: 1,
    id: crypto.randomUUID(),
    planId: p.id,
    isoWeek: p.isoWeek,
    prescription: structuredClone(w),
    startedAt: now.toISOString(),
    actualDate: localDate(now),
    endedAt: null,
    updatedAt: now.toISOString(),
    notes: "",
    status: "active",
    executionOrder: [],
    sets:
      w.type === "strength"
        ? w.exercises.flatMap((e) =>
            Array.from({ length: e.sets }, (_, i) => ({
              id: e.id + "-set-" + (i + 1),
              prescriptionId: e.id,
              exerciseId: e.id,
              name: e.name,
              convention: e.convention,
              kind: "working" as const,
              status: "open" as const,
              reps: null,
              weightLb: null,
            })),
          )
        : [],
    intervals:
      w.type === "run" || w.type === "bike"
        ? w.intervals.map((i) => ({
            id: i.id,
            status: "open",
            seconds: null,
            speedMph: null,
            inclinePct: null,
            distanceMiles: null,
            paceSecPerMile: null,
          }))
        : [],
    rounds:
      w.type === "complex"
        ? Array.from({ length: w.rounds }, (_, i) => ({
            id: "round-" + (i + 1),
            status: "open",
            weightLb: null,
            restSec: null,
            movements: w.movements.map((m) => ({
              id: m.id,
              reps: null,
              basis: m.basis,
            })),
          }))
        : [],
  };
}
export function outcome(s: Session) {
  const w = s.prescription;
  let complete = false;
  if (w.type === "strength") {
    const done = new Set(
      s.sets
        .filter((r) => r.status === "done" && r.kind === "working")
        .map((r) => r.id),
    );
    complete = w.exercises.every((e) =>
      Array.from({ length: e.sets }, (_, i) => e.id + "-set-" + (i + 1)).every(
        (id) => done.has(id),
      ),
    );
  } else if (w.type === "run" || w.type === "bike")
    complete = w.intervals.every((i) =>
      s.intervals.some((r) => r.id === i.id && r.status === "done"),
    );
  else if (w.type === "complex")
    complete =
      s.rounds.length >= w.rounds &&
      s.rounds.slice(0, w.rounds).every((r) => r.status === "done");
  return complete ? "complete" : "partial";
}
export function pace(seconds: number | null, miles: number | null) {
  return seconds && miles ? seconds / miles : null;
}
export function readSession(input: unknown) {
  const s = session.parse(input),
    w = s.prescription;
  const ids = [...s.sets, ...s.intervals, ...s.rounds].map((v) => v.id);
  if (
    new Set(ids).size !== ids.length ||
    s.executionOrder.some((id) => !ids.includes(id))
  )
    throw Error("Invalid result IDs.");
  if (w.type === "rest" || w.type === "recovery")
    throw Error("Unsupported workout result.");
  if (
    (w.type === "run" || w.type === "bike") &&
    (w.intervals.length !== s.intervals.length ||
      w.intervals.some((v, i) => v.id !== s.intervals[i].id))
  )
    throw Error("Interval snapshot mismatch.");
  if (
    w.type === "complex" &&
    (s.rounds.length < w.rounds ||
      s.rounds.some(
        (r) =>
          r.movements.length !== w.movements.length ||
          r.movements.some((m, i) => m.id !== w.movements[i].id),
      ))
  )
    throw Error("Round snapshot mismatch.");
  if (
    w.type === "strength" &&
    w.exercises.some((e) => !s.sets.some((r) => r.prescriptionId === e.id))
  )
    throw Error("Set snapshot mismatch.");
  if (
    s.status !== "active" &&
    (!s.endedAt ||
      Date.parse(s.endedAt) < Date.parse(s.startedAt) ||
      s.status !== outcome(s))
  )
    throw Error("Invalid finished session.");
  return s;
}
export function completeMeasurements(
  v: Session["intervals"][number],
  mode: "outdoor" | "treadmill",
) {
  if (mode === "treadmill" && v.speedMph && v.seconds != null) {
    v.distanceMiles = (v.speedMph * v.seconds) / 3600;
    v.paceSecPerMile = 3600 / v.speedMph;
  }
  if (mode === "outdoor") {
    if (v.seconds && v.distanceMiles)
      v.paceSecPerMile = v.seconds / v.distanceMiles;
    else if (v.seconds && v.paceSecPerMile)
      v.distanceMiles = v.seconds / v.paceSecPerMile;
    else if (v.paceSecPerMile && v.distanceMiles)
      v.seconds = v.paceSecPerMile * v.distanceMiles;
  }
}
