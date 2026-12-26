import { useEffect, useState } from "react";
import type { Session, Workout } from "./contract";
import { mark, type Edit } from "./Strength";
import { StatusBadge } from "./StatusBadge";

type Bike = Extract<Workout, { type: "bike" }>;
const clock = (n: number) =>
  Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");

export function bikeSteps(w: Bike) {
  const steps = [{ label: "Warm-up", seconds: w.warmupSec, block: 0 }];
  for (let round = 1; round <= w.rounds; round++) {
    for (let i = 1; i <= w.repeats; i++) {
      const block = round * 2 - 1;
      steps.push(
        { label: "Hard", seconds: w.hardSec, block },
        { label: "Easy", seconds: w.easySec, block },
      );
    }
    if (round < w.rounds)
      steps.push({ label: "Recovery", seconds: w.restSec, block: 2 * round });
  }
  steps.push({
    label: "Cool-down",
    seconds: w.cooldownSec,
    block: 2 * w.rounds,
  });
  return steps;
}

function Timer({ w }: { w: Bike }) {
  const [anchor, setAnchor] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [now, setNow] = useState(Date.now);
  const running = anchor !== null;
  const seconds = Math.floor(
    (elapsed + (anchor === null ? 0 : now - anchor)) / 1000,
  );
  const steps = bikeSteps(w);
  const total = steps.reduce((a, b) => a + b.seconds, 0);
  const finished = seconds >= total;
  useEffect(() => {
    if (!running || finished) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [running, finished]);
  let t = seconds;
  const step = steps.find((x) => {
    if (t < x.seconds) return true;
    t -= x.seconds;
    return false;
  });
  const round = step && step.block % 2 ? (step.block + 1) / 2 : null;
  const rep = round
    ? 1 +
      Math.floor(
        (seconds -
          w.warmupSec -
          (round - 1) * (w.repeats * (w.hardSec + w.easySec) + w.restSec)) /
          (w.hardSec + w.easySec),
      )
    : 0;
  return (
    <section className="record">
      <small>
        {round
          ? "Round " + round + " · Interval " + rep + " of " + w.repeats
          : "Bike timer"}
      </small>
      <h2 aria-live="polite">{step?.label ?? "Finished"}</h2>
      <h1 className="num" role="timer">
        {clock(step ? step.seconds - t : 0)}
      </h1>
      <p>{clock(Math.max(0, total - seconds))} remaining</p>
      <div className="actions">
        {!finished && (
          <button
            className="primary"
            onClick={() => {
              const at = Date.now();
              setNow(at);
              if (anchor === null) setAnchor(at);
              else {
                setElapsed(elapsed + at - anchor);
                setAnchor(null);
              }
            }}
          >
            {running ? "Pause" : elapsed ? "Resume" : "Start timer"}
          </button>
        )}
        {(!running || finished) && (elapsed > 0 || finished) && (
          <button
            onClick={() => {
              setAnchor(null);
              setElapsed(0);
            }}
          >
            Reset timer
          </button>
        )}
      </div>
      <small>Keep this screen open. Log completed blocks below.</small>
    </section>
  );
}

export function BikeWorkout({
  w,
  s,
  edit,
}: {
  w: Bike;
  s?: Session;
  edit?: Edit;
}) {
  const blocks = w.intervals;
  return (
    <section>
      <h2>Bike · {clock(blocks.reduce((a, b) => a + b.seconds, 0))}</h2>
      <p>
        {w.rounds} rounds · {w.repeats} × ({w.hardSec}s hard + {w.easySec}s
        easy)
      </p>
      {s?.status === "active" && <Timer key={s.id} w={w} />}
      {blocks.map((b, i) => {
        const row = s?.intervals[i];
        const label = b.phase === "Work" ? "Round " + (i + 1) / 2 : b.phase;
        return (
          <div key={b.id} className="record">
            <div className="row">
              <strong>
                {label} · {clock(b.seconds)}
              </strong>
              {row && <StatusBadge status={row.status} />}
            </div>
            {row && edit && (
              <button
                aria-label={
                  (row.status === "done" ? "Undo " : "Log block ") +
                  label +
                  " (block " +
                  (i + 1) +
                  ")"
                }
                onClick={() =>
                  edit((d) => {
                    const r = d.intervals[i];
                    r.status = r.status === "done" ? "open" : "done";
                    r.seconds = r.status === "done" ? b.seconds : null;
                    mark(d, r.id, r.status);
                  })
                }
              >
                {row.status === "done" ? "Undo" : "Log block"}
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}
