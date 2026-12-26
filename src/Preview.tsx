import { BikeWorkout } from "./Bike";
import type { Workout } from "./contract";
import { ComplexPrescription, duration, intervalTarget } from "./Other";
import { weights } from "./Strength";

export function Preview({
  workout: w,
  reasons,
}: {
  workout: Workout;
  reasons?: Map<string, string>;
}) {
  if (w.type === "bike") return <BikeWorkout w={w} />;
  if (w.type === "complex") return <ComplexPrescription w={w} />;
  if (w.type === "strength")
    return (
      <section>
        <h2>Exercises</h2>
        {w.exercises.map((e) => (
          <div className="record" key={e.id}>
            <strong>{e.name}</strong>
            <small>
              {e.sets} × {e.repsMin}
              {e.repsMax !== e.repsMin ? "–" + e.repsMax : ""} ·{" "}
              {e.weightLb !== null ? e.weightLb + " lb " : ""}
              {weights[e.convention]}
            </small>
            {reasons?.has(e.id) && <small>{reasons.get(e.id)}</small>}
          </div>
        ))}
      </section>
    );
  if (w.type === "run")
    return (
      <section>
        <div className="row">
          <h2>{w.mode === "outdoor" ? "Outdoor run" : "Treadmill"}</h2>
          <span className="num">
            {duration(w.intervals.reduce((sum, r) => sum + r.seconds, 0))}
          </span>
        </div>
        {w.intervals.map((r, i) => (
          <div className="record" key={r.id}>
            <strong>
              {i + 1}. {r.phase}
            </strong>
            <small>{intervalTarget(r)}</small>
          </div>
        ))}
      </section>
    );
  return null;
}
