import type { Plan, Workout } from "./contract";
import type { Entry } from "./storage";

type Lift = Extract<Workout, { type: "strength" }>["exercises"][number];
const eligible = (e: Lift) =>
  e.sets === 3 &&
  ((e.repsMin === 4 && e.repsMax === 6) ||
    (e.repsMin === 6 && e.repsMax === 8) ||
    ([8, 10].includes(e.repsMin) && e.repsMax === 12)) &&
  ["barbellTotal", "perHand", "machineDisplay"].includes(e.convention);

// Resolve blank loads from earlier scheduled sessions. The session snapshot freezes
// the resolved workout, while future previews can reflect corrected results.
export function resolveLoads(
  w: Workout,
  plan: Plan,
  plans: Plan[],
  entries: Entry[],
) {
  const reasons = new Map<string, string>();
  if (w.type !== "strength") return { workout: w, reasons };
  const prior = plans
    .filter((p) => p.weekStart < plan.weekStart)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const exercises = w.exercises.map((e) => {
    if (e.weightLb !== null || !eligible(e)) return e;
    const matches = (x: Lift) =>
      x.id === e.id &&
      x.convention === e.convention &&
      x.repsMin === e.repsMin &&
      x.repsMax === e.repsMax &&
      eligible(x);
    let nextMonday = plan.weekStart;
    for (const p of [plan, ...prior]) {
      if (p !== plan) {
        if (Date.parse(nextMonday) - Date.parse(p.weekEnd) !== 86400000) break;
        nextMonday = p.weekStart;
      }
      const candidates = p.workouts
        .filter(
          (x) =>
            (p !== plan || x.scheduledDate < w.scheduledDate) &&
            x.type === "strength" &&
            x.exercises.some(matches),
        )
        .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate));
      if (p !== plan && !candidates.length) break;
      for (const previous of candidates) {
        if (previous.type !== "strength") continue;
        const target = previous.exercises.find(matches);
        if (!target) break;
        const entry = entries
          .filter(
            ({ s }) =>
              s.planId === p.id &&
              s.isoWeek === p.isoWeek &&
              s.prescription.id === previous.id &&
              s.status !== "active" &&
              s.endedAt,
          )
          .sort(
            (a, b) => Date.parse(b.s.startedAt) - Date.parse(a.s.startedAt),
          )[0];
        if (entry && entry.sync !== "conflict") {
          const s = entry.s,
            snapshot = s.prescription;
          const original =
            snapshot.type === "strength" && snapshot.exercises.find(matches);
          if (original) {
            const rows = [1, 2, 3].map((i) =>
              s.sets.find((r) => r.id === e.id + "-set-" + i),
            );
            const load = rows[0]?.weightLb;
            if (
              load != null &&
              load > 0 &&
              rows.every(
                (r) =>
                  r &&
                  r.status === "done" &&
                  r.kind === "working" &&
                  r.prescriptionId === e.id &&
                  r.exerciseId === e.id &&
                  r.convention === e.convention &&
                  r.weightLb === load &&
                  r.reps != null,
              )
            ) {
              const reps = rows.map((r) => r!.reps!);
              const step = e.convention === "machineDisplay" ? 10 : 5;
              const change =
                Math.min(...reps) < e.repsMin && load > step
                  ? -step
                  : Math.min(...reps) >= e.repsMax
                    ? step
                    : 0;
              const action =
                change > 0
                  ? "+" + step + " lb"
                  : change < 0
                    ? "−" + step + " lb"
                    : "Hold";
              reasons.set(
                e.id,
                "Last · " + load + " lb × " + reps.join("/") + " · " + action,
              );
              return { ...e, weightLb: load + change };
            }
            if (original.weightLb !== null) {
              reasons.set(e.id, "Held · Incomplete or mixed sets");
              return { ...e, weightLb: original.weightLb };
            }
          }
        }
        if (target.weightLb !== null) {
          reasons.set(e.id, "Carried forward from " + p.isoWeek);
          return { ...e, weightLb: target.weightLb };
        }
      }
    }
    return e;
  });
  return { workout: { ...w, exercises }, reasons };
}
