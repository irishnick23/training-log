import { BikeWorkout } from "./Bike";
import { StatusBadge } from "./StatusBadge";
import {
  completeMeasurements,
  pace,
  type Session,
  type Workout,
} from "./contract";
import { NumberField, mark, type Edit } from "./Strength";

export function duration(sec: number) {
  const m = Math.floor(sec / 60);
  return m + "m" + (sec % 60 ? " " + (sec % 60) + "s" : "");
}
export function Other({ s, edit }: { s: Session; edit: Edit }) {
  const w = s.prescription;
  if (w.type === "bike") return <BikeWorkout w={w} s={s} edit={edit} />;
  if (w.type === "run")
    return (
      <section>
        <div className="row">
          <h2>{w.mode === "outdoor" ? "Outdoor run" : "Treadmill"}</h2>
          <span className="num">
            {duration(w.intervals.reduce((n, i) => n + i.seconds, 0))}
          </span>
        </div>
        {w.intervals.map((p, i) => {
          const r = s.intervals[i],
            update = (fn: (v: typeof r) => void) =>
              edit((d) => {
                const v = d.intervals[i];
                fn(v);
                if (v.status === "done" || v.status === "partial") {
                  if (w.mode === "treadmill") {
                    v.distanceMiles = null;
                    v.paceSecPerMile = null;
                  }
                  if (
                    w.mode === "outdoor" &&
                    v.seconds &&
                    v.paceSecPerMile !== r.paceSecPerMile
                  )
                    v.distanceMiles = null;
                  completeMeasurements(v, w.mode);
                }
              });
          function confirm(status: typeof r.status) {
            edit((d) => {
              const v = d.intervals[i];
              v.status = status;
              if (status === "done") {
                v.seconds ??= p.seconds;
                if (w.type === "run" && w.mode === "treadmill") {
                  v.speedMph ??= p.speedMph ?? null;
                  v.inclinePct ??= p.inclinePct ?? null;
                }
              }
              if (
                w.type === "run" &&
                (status === "done" || status === "partial")
              )
                completeMeasurements(v, w.mode);
              mark(d, v.id, v.status);
            });
          }
          return (
            <div className="record" key={p.id}>
              <div className="row">
                <b>
                  {i + 1}. {p.phase}
                </b>
                <StatusBadge status={r.status} />
              </div>
              <p className="meta">{intervalTarget(p)}</p>
              <details>
                <summary>Interval actuals</summary>
                <div className="fields">
                  <NumberField
                    name="Duration (sec)"
                    value={r.seconds}
                    hint={p.seconds}
                    onChange={(n) =>
                      update((v) => {
                        v.seconds = n;
                      })
                    }
                  />
                  {w.mode === "treadmill" ? (
                    <>
                      <NumberField
                        name="Speed (mph)"
                        min={0.000001}
                        value={r.speedMph}
                        hint={p.speedMph}
                        onChange={(n) =>
                          update((v) => {
                            v.speedMph = n;
                          })
                        }
                      />
                      <NumberField
                        name="Treadmill incline (%)"
                        min={null}
                        value={r.inclinePct}
                        hint={p.inclinePct}
                        onChange={(n) =>
                          update((v) => {
                            v.inclinePct = n;
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <NumberField
                        name="Distance (mi)"
                        value={r.distanceMiles}
                        onChange={(n) =>
                          update((v) => {
                            v.distanceMiles = n;
                          })
                        }
                      />
                      <NumberField
                        name="Pace (sec/mi)"
                        min={0.000001}
                        value={r.paceSecPerMile}
                        hint={
                          pace(r.seconds, r.distanceMiles) ?? p.paceSecPerMile
                        }
                        onChange={(n) =>
                          update((v) => {
                            v.paceSecPerMile = n;
                          })
                        }
                      />
                    </>
                  )}
                </div>
                <button onClick={() => confirm("partial")}>Mark partial</button>
                <button onClick={() => confirm("skipped")}>
                  Skip interval
                </button>
              </details>
              <button
                onClick={() => confirm(r.status === "done" ? "open" : "done")}
              >
                {r.status === "done" ? "Undo interval" : "Log interval"}
              </button>
            </div>
          );
        })}
      </section>
    );
  if (w.type === "complex")
    return (
      <section>
        <ComplexPrescription w={w} />
        {s.rounds.map((r, i) => {
          const update = (fn: (v: typeof r) => void) =>
            edit((d) => fn(d.rounds[i]));
          return (
            <div key={r.id} className="record">
              <div className="row">
                <b>Round {i + 1}</b>
                <StatusBadge status={r.status} />
              </div>
              <NumberField
                name="Bell weight (lb)"
                value={r.weightLb}
                hint={w.weightLb ?? s.rounds[i - 1]?.weightLb}
                onChange={(n) =>
                  update((v) => {
                    v.weightLb = n;
                  })
                }
              />
              <details>
                <summary>Round details</summary>
                <NumberField
                  name="Actual rest (sec)"
                  value={r.restSec}
                  onChange={(n) =>
                    update((v) => {
                      v.restSec = n;
                    })
                  }
                />
                {r.movements.map((m, j) => (
                  <div key={m.id} className="fields">
                    <NumberField
                      name={w.movements[j].name + " reps"}
                      decimal={false}
                      value={m.reps}
                      hint={w.movements[j].reps}
                      onChange={(n) =>
                        update((v) => {
                          v.movements[j].reps = n;
                        })
                      }
                    />
                    <label>
                      Rep convention
                      <select
                        value={m.basis}
                        onChange={(ev) =>
                          update((v) => {
                            v.movements[j].basis = ev.target
                              .value as typeof m.basis;
                          })
                        }
                      >
                        {[
                          "total",
                          "per side",
                          "alternating total",
                          "unconfirmed",
                        ].map((b) => (
                          <option key={b}>{b}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                ))}
                <button
                  onClick={() =>
                    edit((d) => {
                      d.rounds[i].status = "partial";
                      mark(d, r.id, "partial");
                    })
                  }
                >
                  Mark partial
                </button>
              </details>
              <div className="row">
                <button
                  onClick={() =>
                    edit((d) => {
                      const v = d.rounds[i];
                      v.status = v.status === "done" ? "open" : "done";
                      if (v.status === "done") {
                        v.weightLb ??=
                          w.weightLb ?? s.rounds[i - 1]?.weightLb ?? null;
                        v.movements.forEach((m, j) => {
                          m.reps ??= w.movements[j].reps;
                        });
                      }
                      mark(d, r.id, v.status);
                    })
                  }
                >
                  {r.status === "done" ? "Undo round" : "Log round"}
                </button>
                {i >= w.rounds && (
                  <button
                    type="button"
                    className="quiet"
                    aria-label={`Remove round ${i + 1}`}
                    onClick={() => {
                      const hasData =
                        r.status !== "open" ||
                        r.weightLb !== null ||
                        r.restSec !== null ||
                        r.movements.some(
                          (m, j) =>
                            m.reps !== null || m.basis !== w.movements[j].basis,
                        );
                      if (
                        hasData &&
                        !window.confirm(
                          `Remove round ${i + 1}? Its recorded details will be lost.`,
                        )
                      )
                        return;

                      edit((d) => {
                        const index = d.rounds.findIndex((v) => v.id === r.id);
                        if (index < w.rounds) return;
                        d.rounds.splice(index, 1);
                        mark(d, r.id, "open");
                      });
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          );
        })}
        <button
          onClick={() =>
            edit((d) => {
              d.rounds.push({
                id: crypto.randomUUID(),
                status: "open",
                weightLb: null,
                restSec: null,
                movements: w.movements.map((m) => ({
                  id: m.id,
                  basis: m.basis,
                  reps: null,
                })),
              });
            })
          }
        >
          + Round
        </button>
        {s.endedAt && (
          <p>
            Total duration ·{" "}
            {duration(
              Math.round(
                (Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000,
              ),
            )}
          </p>
        )}
      </section>
    );
  return null;
}

export function intervalTarget(
  p: Extract<Workout, { type: "run" }>["intervals"][number],
) {
  return [
    duration(p.seconds),
    p.speedMph && p.speedMph + " mph",
    p.inclinePct != null ? p.inclinePct + "% incline" : null,
    p.paceSecPerMile && duration(p.paceSecPerMile) + "/mi",
    p.hrBpm && p.hrBpm.join("–") + " bpm",
  ]
    .filter(Boolean)
    .join(" · ");
}
export function ComplexPrescription({
  w,
}: {
  w: Extract<Workout, { type: "complex" }>;
}) {
  return (
    <>
      <h2>Movement sequence</h2>
      <ol className="sequence">
        {w.movements.map((m) => (
          <li key={m.id}>
            <strong>{m.name}</strong>
            <small>
              {m.reps} reps ·{" "}
              {m.basis === "unconfirmed"
                ? "rep convention unconfirmed"
                : m.basis}
              {m.equipment === "bodyweight" ? " · bodyweight" : ""}
            </small>
          </li>
        ))}
      </ol>
      <p>
        {w.rounds} rounds · Rest {w.restSec.map(duration).join("–")} ·{" "}
        {w.weightLb == null
          ? "Bell weight unconfirmed"
          : w.weightLb + " lb bell"}
      </p>
    </>
  );
}
