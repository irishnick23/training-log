import { StatusBadge } from "./StatusBadge";
import { useState, useEffect } from "react";
import type { Session, SetRow } from "./contract";
export type Edit = (change: (s: Session) => void) => void;
export const weights = {
  barbellTotal: "total barbell",
  perHand: "per hand",
  machineDisplay: "machine display",
  bodyweight: "bodyweight",
  addedBodyweight: "added to bodyweight",
};
export function NumberField({
  name,
  value,
  hint,
  onChange,
  decimal = true,
  min = 0,
}: {
  name: string;
  value: number | null;
  hint?: number | null;
  onChange: (n: number | null) => void;
  decimal?: boolean;
  min?: number | null;
}) {
  return (
    <label className="field">
      {name}
      <input
        type="number"
        step={decimal ? "any" : "1"}
        min={min ?? undefined}
        inputMode={decimal ? "decimal" : "numeric"}
        value={value ?? ""}
        placeholder={hint == null ? "—" : String(hint)}
        onChange={(e) => {
          if (e.target.validity.valid)
            onChange(e.target.value === "" ? null : e.target.valueAsNumber);
        }}
      />
    </label>
  );
}
export function mark(s: Session, id: string, state: string) {
  s.executionOrder = s.executionOrder.filter((x) => x !== id);
  if (state === "done" || state === "partial") s.executionOrder.push(id);
}
export function Strength({
  s,
  edit,
  history,
}: {
  s: Session;
  edit: Edit;
  history: Session[];
}) {
  const [open, choose] = useState<string | null>(null),
    [sub, setSub] = useState(""),
    [basis, setBasis] = useState<SetRow["convention"]>("barbellTotal");
  const [until, rest] = useState(0);
  const [now, tick] = useState(Date.now);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  const running = left > 0;
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => tick(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);
  const w = s.prescription;
  if (w.type !== "strength") return null;
  return (
    <>
      {until > 0 && (
        <div className="restBar row">
          <strong className="num">
            {running
              ? "Rest " +
                Math.floor(left / 60) +
                ":" +
                String(left % 60).padStart(2, "0")
              : "Ready"}
          </strong>
          <div>
            {left <= 120 && (
              <button onClick={() => rest(Math.max(Date.now(), until) + 60000)}>
                +1 min
              </button>
            )}
            <button className="quiet" onClick={() => rest(0)}>
              Dismiss
            </button>
          </div>
        </div>
      )}
      {w.exercises.map((e) => {
        const rows = s.sets.filter((r) => r.prescriptionId === e.id);
        const active =
          rows.find((r) => r.status === "open") ?? rows[rows.length - 1];
        const previous = history
          .flatMap((x) =>
            x.sets.filter(
              (r) =>
                r.exerciseId === active.exerciseId &&
                r.status === "done" &&
                r.kind === "working",
            ),
          )
          .at(0);
        return (
          <section className="exercise" key={e.id}>
            <button
              className="disclose"
              aria-expanded={open === e.id}
              onClick={() => {
                choose(open === e.id ? null : e.id);
                setSub("");
                setBasis(e.convention);
              }}
            >
              <span>
                <strong>{e.name}</strong>
                <small>
                  {e.sets} × {e.repsMin}
                  {e.repsMin !== e.repsMax ? "–" + e.repsMax : ""} ·{" "}
                  {e.weightLb !== null ? e.weightLb + " lb " : ""}
                  {weights[e.convention]}
                </small>
                {previous && open !== e.id && (
                  <small>
                    Previous ·{" "}
                    {previous.weightLb == null
                      ? ""
                      : previous.weightLb + " lb · "}
                    {previous.reps ?? "Unknown"} reps
                  </small>
                )}
              </span>
              <span className="num">
                {
                  rows.filter(
                    (r) => r.kind === "working" && r.status === "done",
                  ).length
                }
                /{e.sets} {open === e.id ? "−" : "+"}
              </span>
            </button>
            {open === e.id && (
              <div className="inset">
                <p className="meta">
                  Previous ·{" "}
                  {previous
                    ? (previous.weightLb == null
                        ? ""
                        : previous.weightLb + " lb · ") +
                      (previous.reps ?? "Unknown") +
                      " reps · " +
                      previous.name
                    : "No recorded set"}
                </p>
                {rows.map((r, i) => {
                  const update = (fn: (v: SetRow) => void) =>
                    edit((d) => fn(d.sets.find((x) => x.id === r.id)!));
                  const target = r.exerciseId === e.id && r.kind === "working";
                  return (
                    <div className="record" key={r.id}>
                      <div className="row">
                        <b>
                          {r.kind === "warmup" ? "Warm-up" : "Set"} {i + 1}
                        </b>
                        <StatusBadge status={r.status} />
                      </div>
                      {r.name !== e.name && (
                        <p>
                          {r.name} · {weights[r.convention]}
                        </p>
                      )}
                      <div className="fields">
                        {r.convention !== "bodyweight" && (
                          <NumberField
                            name="Weight (lb)"
                            value={r.weightLb}
                            hint={target ? e.weightLb : null}
                            onChange={(n) =>
                              update((v) => {
                                v.weightLb = n;
                              })
                            }
                          />
                        )}
                        <NumberField
                          name="Reps"
                          decimal={false}
                          value={r.reps}
                          hint={target ? e.repsMin : null}
                          onChange={(n) =>
                            update((v) => {
                              v.reps = n;
                            })
                          }
                        />
                      </div>
                      <div className="actions">
                        <button
                          onClick={() => {
                            if (s.status === "active") {
                              tick(Date.now());
                              rest(
                                r.status === "done" ? 0 : Date.now() + 120000,
                              );
                            }
                            edit((d) => {
                              const v = d.sets.find((x) => x.id === r.id)!;
                              if (v.status === "done") {
                                v.status = "open";
                              } else {
                                v.reps ??= target ? e.repsMin : null;
                                v.weightLb ??= target ? e.weightLb : null;
                                v.status = "done";
                              }
                              mark(d, v.id, v.status);
                            });
                          }}
                        >
                          {r.status === "done" ? "Undo completion" : "Log set"}
                        </button>
                        <button
                          className="quiet"
                          onClick={() =>
                            edit((d) => {
                              const v = d.sets.find((x) => x.id === r.id)!;
                              v.status =
                                v.status === "skipped" ? "open" : "skipped";
                              mark(d, v.id, v.status);
                            })
                          }
                        >
                          {r.status === "skipped" ? "Restore" : "Skip set"}
                        </button>
                      </div>
                    </div>
                  );
                })}
                <div className="actions">
                  {(["working", "warmup"] as const).map((kind) => (
                    <button
                      key={kind}
                      onClick={() =>
                        edit((d) => {
                          d.sets.push({
                            ...active,
                            id: crypto.randomUUID(),
                            kind,
                            status: "open",
                            weightLb: null,
                            reps: null,
                          });
                        })
                      }
                    >
                      {kind === "working" ? "+ Set" : "+ Warm-up"}
                    </button>
                  ))}
                </div>
                <details>
                  <summary>Change exercise</summary>
                  <label>
                    Substitute for remaining sets
                    <input
                      value={sub}
                      onChange={(e) => setSub(e.target.value)}
                    />
                  </label>
                  <label>
                    Weight convention
                    <select
                      value={basis}
                      onChange={(e) => setBasis(e.target.value as typeof basis)}
                    >
                      {Object.entries(weights).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    disabled={!sub.trim()}
                    onClick={() => {
                      const name = sub.trim();
                      const existing = [
                        ...s.sets,
                        ...history.flatMap((h) => h.sets),
                      ].find(
                        (x) =>
                          x.name.toLowerCase() === name.toLowerCase() &&
                          x.convention === basis,
                      );
                      const id = existing?.exerciseId ?? crypto.randomUUID();
                      edit((d) => {
                        for (const v of d.sets.filter(
                          (x) =>
                            x.prescriptionId === e.id && x.status === "open",
                        ))
                          Object.assign(v, {
                            exerciseId: id,
                            name,
                            convention: basis,
                            weightLb: null,
                            reps: null,
                          });
                      });
                      setSub("");
                    }}
                  >
                    Use substitute
                  </button>
                  <button
                    onClick={() =>
                      edit((d) => {
                        for (const v of d.sets)
                          if (v.prescriptionId === e.id && v.status === "open")
                            v.status = "skipped";
                      })
                    }
                  >
                    Skip remaining sets
                  </button>
                </details>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
