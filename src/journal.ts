import { z } from "zod";

const amount = z.number().nonnegative().optional();
const values = z.strictObject({
  weight: amount,
  protein: amount,
  calories: amount,
  steps: amount,
  water: amount,
  sleep: amount,
});
const daySchema = values.extend({
  busy: z.boolean().optional(),
  breakfast: z.boolean().optional(),
  rounds: z.number().int().min(0).max(4).optional(),
  moved: z.boolean().optional(),
  goals: values.optional(),
});
export const journalSchema = z.strictObject({
  waterUnit: z.literal("bottles"),
  targets: values.optional(),
  days: z.record(z.iso.date(), daySchema),
});
export const checklistFile = z.strictObject({
  version: z.literal(1),
  units: z.strictObject({
    weight: z.literal("lb"),
    protein: z.literal("g"),
    calories: z.literal("kcal"),
    steps: z.literal("steps"),
    water: z.literal("26 US fl oz bottles"),
    sleep: z.literal("h"),
  }),
  journal: journalSchema,
});
export type Journal = z.infer<typeof journalSchema>;
export type Day = z.infer<typeof daySchema>;
export type Values = z.infer<typeof values>;
export const defaults: Values = { steps: 10000, water: 3, sleep: 7 };
export const empty: Journal = { waterUnit: "bottles", days: {} };
const cacheSchema = journalSchema.extend({ base: journalSchema.optional() });
type Cache = z.infer<typeof cacheSchema>;
// Older journals stored liters. Convert historical values and their goals together.
const fromLiters = (n: number) =>
  Number((n / (26 * 0.0295735295625)).toFixed(10));
export function cached(key: string, today: string): Cache {
  const journal: Cache = JSON.parse(localStorage.getItem(key) ?? '{"days":{}}');
  if (journal.waterUnit !== "bottles") {
    if (journal.targets) delete journal.targets.water;
    for (const [date, day] of Object.entries(journal.days)) {
      if (day.water !== undefined) day.water = fromLiters(day.water);
      if (day.goals?.water !== undefined)
        day.goals.water =
          date === today ? defaults.water : fromLiters(day.goals.water);
    }
    journal.waterUnit = "bottles";
  }

  return cacheSchema.parse(journal);
}
export function data(key: string, today: string): Cache {
  try {
    return cached(key, today);
  } catch {
    return empty;
  }
}

// Replay only fields edited since the last acknowledgment, including clears.
// Concurrent edits to the same value favor this device's pending entry.
function overlay(base: unknown, local: unknown, remote: unknown): unknown {
  if (base === local) return remote;
  if (!local || typeof local !== "object") return local;
  const previous = (base ?? {}) as Record<string, unknown>;
  const edits = local as Record<string, unknown>;
  const merged = { ...(remote as Record<string, unknown>) };
  for (const k of new Set([...Object.keys(previous), ...Object.keys(edits)])) {
    const next = overlay(previous[k], edits[k], merged[k]);
    if (next === undefined) delete merged[k];
    else merged[k] = next;
  }
  return merged;
}
export function merge(base: Journal, local: Journal, remote: Journal) {
  return journalSchema.parse(overlay(base, local, remote));
}
