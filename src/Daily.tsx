import { useState, useEffect } from "react";
import { localDate, type Plan, type Workout } from "./contract";
import type { Entry } from "./storage";

const fields = {
  weight: "Weight",
  protein: "Protein",
  calories: "Calories",
  steps: "Steps",
  water: "Water",
  sleep: "Sleep",
};
const units = {
  weight: "lb",
  protein: "g",
  calories: "kcal",
  steps: "steps",
  water: "bottles",
  sleep: "h",
};
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
type Values = Partial<Record<Field, number>>;
type Day = Values & {
  busy?: boolean;
  breakfast?: boolean;
  rounds?: number;
  moved?: boolean;
  goals?: Values;
};
type Journal = {
  waterUnit?: "bottles";
  targets?: Values;
  days: Record<string, Day>;
};
const defaults: Values = { steps: 10000, water: 3, sleep: 7 };
function dateAt(day: string, delta: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return localDate(d);
}
// Older journals stored liters. Convert historical values and their goals together.
const fromLiters = (n: number) =>
  Number((n / (26 * 0.0295735295625)).toFixed(10));
function data(key: string, today: string): Journal {
  try {
    const journal: Journal = JSON.parse(
      localStorage.getItem(key) ?? '{"days":{}}',
    );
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
    return journal;
  } catch {
    return { days: {} };
  }
}
function goal(d: Day, k: Field) {
  return k === "steps" && d.busy
    ? Math.min(8000, d.goals?.steps ?? 8000)
    : d.goals?.[k];
}
function passed(d: Day, k: Field) {
  const n = d[k],
    g = goal(d, k);
  return (
    n !== undefined &&
    (g === undefined || (k === "calories" ? n > 0 && n <= g : n >= g))
  );
}
function tasks(d: Day) {
  return keys.filter((k) => !d.busy || !["weight", "calories"].includes(k));
}
function workout(p: Plan | undefined, date: string) {
  return p?.workouts.find(
    (w) =>
      w.scheduledDate === date &&
      !["rest", "recovery"].includes(w.type) &&
      w.id !== "optional-bike",
  );
}
function completed(entries: Entry[], w?: Workout) {
  return entries.some(
    ({ s }) =>
      s.status === "complete" &&
      s.prescription.id === w?.id &&
      s.prescription.scheduledDate === w.scheduledDate,
  );
}
function score(d: Day, w: Workout | undefined, entries: Entry[]) {
  const checks = tasks(d).map((k) => passed(d, k));
  if (!d.busy) checks.push(!!d.breakfast);
  if (w)
    checks.push(
      completed(entries, w) || !!(d.busy && (d.rounds === 4 || d.moved)),
    );
  return { count: checks.filter(Boolean).length, total: checks.length };
}
const bottleCount = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
function BottleStepper({
  value = 0,
  target,
  onSave,
}: {
  value?: number;
  target: number;
  onSave: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const current = Number(value.toFixed(2));
  const change = (step: number) => {
    setDraft(null);
    setError(false);
    onSave(Math.max(0, Number((value + step).toFixed(10))));
  };
  return (
    <div className="waterLog">
      <div className="row">
        <label htmlFor="bottles">
          Water<small>26 oz bottles</small>
        </label>
        <div role="group" aria-label="Water bottles" className="bottleStepper">
          <button
            aria-label="Remove one bottle"
            disabled={current === 0}
            onClick={() => change(-1)}
          >
            −
          </button>
          <div className="bottleCount">
            <input
              id="bottles"
              aria-label="Water (bottles)"
              aria-describedby="bottleGoal"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              max="999999"
              value={draft ?? current}
              aria-invalid={error}
              onFocus={(e) => {
                setError(false);
                e.currentTarget.select();
              }}
              onChange={(e) => {
                setDraft(e.target.value);
                if (e.target.validity.valid && e.target.value !== "")
                  onSave(e.target.valueAsNumber);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  change(e.key === "ArrowUp" ? 1 : -1);
                } else if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                setError(!e.currentTarget.validity.valid);
                setDraft(null);
              }}
            />
            <span aria-hidden="true">
              <strong>{bottleCount(current)}</strong> / {bottleCount(target)}
            </span>
          </div>
          <span className="bottleStatus" id="bottleGoal" role="status">
            {bottleCount(current)} of {bottleCount(target)} bottles
          </span>
          <button aria-label="Add one bottle" onClick={() => change(1)}>
            +
          </button>
        </div>
      </div>
      {error && (
        <small role="alert">
          Use a nonnegative count with up to two decimal places.
        </small>
      )}
    </div>
  );
}

function FieldInput({
  k,
  value,
  target,
  onSave,
  setting = false,
}: {
  k: Field;
  value?: number;
  target?: number;
  onSave: (n?: number) => void;
  setting?: boolean;
}) {
  const [error, set] = useState(false);
  const display = String(value ?? "");
  const [draft, change] = useState(display);
  useEffect(() => change(display), [display]);
  const label = (setting ? "Target · " : "") + fields[k];
  const step = ["weight", "water", "sleep"].includes(k) ? 0.1 : 1;
  return (
    <div className="dailyField">
      <label className="row">
        <span>
          {setting && k === "calories" ? "Calorie limit" : fields[k]}
          {k === "water" ? (
            <>
              <span className="meta"> · bottles</span>
              <small>26 fl oz each</small>
            </>
          ) : setting ? (
            k === "steps" ? null : (
              <span className="meta"> · {units[k]}</span>
            )
          ) : (
            <small>
              {target !== undefined
                ? (k === "calories" ? "Up to " : "Goal ") +
                  target.toLocaleString() +
                  " "
                : ""}
              {units[k]}
            </small>
          )}
        </span>
        <input
          aria-label={
            k === "water"
              ? label + " (bottles)"
              : setting && k === "calories"
                ? "Calorie limit"
                : label
          }
          type="number"
          inputMode={step === 1 ? "numeric" : "decimal"}
          min={setting || k === "weight" ? step : 0}
          max={k === "sleep" ? 24 : 999999}
          step={step}
          placeholder="—"
          value={draft}
          aria-invalid={error}
          onFocus={() => set(false)}
          onChange={(e) => {
            change(e.target.value);
            if (e.target.validity.valid)
              onSave(
                e.target.value === "" ? undefined : e.target.valueAsNumber,
              );
          }}
          onBlur={(e) => {
            set(!e.target.validity.valid);
            if (setting && !e.target.value && defaults[k])
              change(String(defaults[k]));
          }}
        />
      </label>
      {error && (
        <small role="alert">
          Enter a valid {units[k]} amount in steps of {step}. The last valid
          entry is saved.
        </small>
      )}
    </div>
  );
}

type Props = {
  storage: string;
  today: string;
  plans: Plan[];
  entries: Entry[];
};
function useJournal(storage: string, today: string) {
  const [journal, update] = useState<Journal>(() => data(storage, today));
  const [failed, fail] = useState(false);
  const goals = { ...defaults, ...journal.targets };
  const d = { ...journal.days[today], goals };
  function save(patch: Day, targets?: Values) {
    const next: Journal = {
      waterUnit: "bottles",
      targets: targets ?? journal.targets,
      days: { ...journal.days, [today]: { ...d, ...patch } },
    };
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      fail(false);
    } catch {
      fail(true);
    }
    update(next);
  }
  return { journal, d, save, failed };
}
export function DailyTargets({
  storage,
  today,
}: Pick<Props, "storage" | "today">) {
  const { journal, save, failed } = useJournal(storage, today);
  return (
    <section className="targets">
      <h2>Daily targets</h2>
      <small>
        Saved automatically on this device. Leave protein or calories blank to
        track totals without a goal.
      </small>
      {failed && (
        <p role="alert">
          Device storage unavailable. Targets could not be saved.
        </p>
      )}
      {keys.slice(1).map((k) => (
        <FieldInput
          key={k}
          k={k}
          setting
          value={journal.targets?.[k] ?? defaults[k]}
          onSave={(n) => {
            const t = { ...journal.targets, [k]: n };
            if (n === undefined) delete t[k];
            save({ goals: { ...defaults, ...t } }, t);
          }}
        />
      ))}
    </section>
  );
}
export function Daily({
  storage,
  today,
  plans,
  entries,
  open,
  showPlan,
  review,
  busy,
}: Props & {
  open: (w: Workout) => void;
  showPlan: () => void;
  review: () => void;
  busy: boolean;
}) {
  const { d, save, failed } = useJournal(storage, today);
  const p = plans.find((x) => x.weekStart <= today && x.weekEnd >= today);
  const w = workout(p, today);
  const rest = p?.workouts.find(
    (x) =>
      x.scheduledDate === today && (x.type === "rest" || x.type === "recovery"),
  );
  const namedRest = rest && rest.title !== "Rest" ? rest : undefined;
  const session = entries.find(
    ({ s }) => s.planId === p?.id && s.prescription.id === w?.id,
  );
  const { count, total } = score(d, w, entries);
  const sunday = new Date(today + "T12:00:00").getDay() === 0;
  const rounds = d.rounds ?? 0;
  const upcoming = plans
    .filter(
      (x) =>
        x.weekStart > today && x.workouts.some((y) => y.type === "strength"),
    )
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))[0];
  return (
    <>
      <div className="row">
        <h1>
          {new Date(today + "T12:00:00").toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
            weekday: "short",
          })}
        </h1>
        <button aria-pressed={!!d.busy} onClick={() => save({ busy: !d.busy })}>
          Busy day
        </button>
      </div>
      <div className="row meta">
        <span>{d.busy ? "Essentials" : "Daily checklist"}</span>
        <span className="num">
          {count} / {total}
        </span>
      </div>
      <progress aria-label="Daily checklist" max={total} value={count} />
      {failed && (
        <p role="alert">
          Device storage unavailable. Changes could not be saved.
        </p>
      )}
      <section className="next">
        {d.busy && !rest && !completed(entries, w) ? (
          <>
            <small>14 minutes · No equipment</small>
            <h2>
              {rounds === 4
                ? "Circuit complete"
                : "Round " + (rounds + 1) + " of 4"}
            </h2>
            <p>10 glute bridges · 15 push-ups · 20 squats · 30-second plank</p>
            {rounds < 4 && (
              <button
                className="primary"
                onClick={() => save({ rounds: rounds + 1, moved: false })}
              >
                Finish round {rounds + 1}
              </button>
            )}
            {rounds > 0 && (
              <button
                className="quiet"
                onClick={() => save({ rounds: rounds - 1 })}
              >
                Undo round
              </button>
            )}
            {w && rounds < 4 && (
              <button
                className="quiet"
                onClick={() => save({ moved: !d.moved })}
              >
                {d.moved ? "Undo deferral" : "Defer " + w.title}
              </button>
            )}
            {w && (
              <small>
                Open Plan to do the original workout on another day.
              </small>
            )}
          </>
        ) : w ? (
          <>
            <small>
              {w.type === "strength"
                ? w.exercises.length +
                  " exercises · " +
                  (/\bmin\b/i.test(w.title)
                    ? w.exercises.reduce((sum, e) => sum + e.sets, 0) + " sets"
                    : "About 40 min")
                : "Scheduled today"}
            </small>
            <h2>{w.title}</h2>
            <button className="primary" onClick={() => open(w)}>
              {!session
                ? "Preview workout"
                : session.s.status === "active"
                  ? "Resume workout"
                  : "View " + session.s.status + " workout"}{" "}
              →
            </button>
          </>
        ) : (
          <>
            <small>
              {busy && !p
                ? "Checking your plan…"
                : p
                  ? "Recovery"
                  : "No workout scheduled"}
            </small>
            <h2>
              {namedRest
                ? namedRest.title
                : sunday
                  ? "Sunday review"
                  : !p?.workouts.some((x) => x.type === "strength") && upcoming
                    ? "Next plan · " +
                      new Date(
                        upcoming.weekStart + "T12:00:00",
                      ).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })
                    : "Walking & recovery"}
            </h2>
            {namedRest?.note && <p>{namedRest.note}</p>}
            <button className="primary" onClick={sunday ? review : showPlan}>
              {sunday ? "Review week" : "View plan"} →
            </button>
          </>
        )}
      </section>
      <div className="row">
        <h2>{d.busy ? "Essentials" : "Daily log"}</h2>
        <small>On this device</small>
      </div>
      {!d.busy && (
        <button
          className="habit"
          aria-pressed={!!d.breakfast}
          onClick={() => save({ breakfast: !d.breakfast })}
        >
          High-protein breakfast
        </button>
      )}
      {tasks(d).map((k) => (
        <div key={k} className={"metric " + (passed(d, k) ? "met" : "")}>
          {k === "water" ? (
            <BottleStepper
              value={d.water}
              target={goal(d, k)!}
              onSave={(n) => save({ water: n })}
            />
          ) : (
            <FieldInput
              k={k}
              value={d[k]}
              target={goal(d, k)}
              onSave={(n) => save({ [k]: n })}
            />
          )}
        </div>
      ))}
      <button className="history" onClick={review}>
        Review this week →
      </button>
    </>
  );
}
export function Review({ storage, today, plans, entries }: Props) {
  const [offset, move] = useState(0);
  const start = dateAt(
    today,
    offset * 7 - ((new Date(today + "T12:00:00").getDay() + 6) % 7),
  );
  const days = data(storage, today).days;
  const dates = Array.from({ length: 7 }, (_, i) => dateAt(start, i));
  const plan = plans.find((p) => p.weekStart === start);
  const sessions = dates
    .map((d) => workout(plan, d))
    .filter((w): w is Workout => !!w);
  const average = (k: Field, shift = 0) => {
    const values = dates
      .map((day) => days[dateAt(day, shift)]?.[k])
      .filter((n): n is number => n !== undefined);
    return values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : undefined;
  };
  const wt = average("weight"),
    last = average("weight", -7);
  const elapsed = dates.filter((day) => day <= today);
  const hits = elapsed.filter((day) => {
    const d = days[day];
    if (!d) return false;
    const s = score(d, workout(plan, day), entries);
    return s.count === s.total;
  }).length;
  const pendingToday =
    offset === 0 &&
    (!days[today] ||
      (() => {
        const result = score(days[today], workout(plan, today), entries);
        return result.count < result.total;
      })());
  const reviewed = elapsed.length - Number(pendingToday);
  const done = sessions.filter((w) => completed(entries, w)).length;
  const rows = entries
    .filter((e) => e.s.status !== "active" && dates.includes(e.s.actualDate))
    .flatMap((e) =>
      e.s.sets.filter((r) => r.kind === "working" && r.status === "done"),
    );
  const previous = entries
    .filter(
      ({ s }) =>
        s.status !== "active" &&
        s.actualDate >= dateAt(start, -7) &&
        s.actualDate < start,
    )
    .flatMap(({ s }) =>
      s.sets.filter(
        (r) =>
          r.kind === "working" && r.status === "done" && r.weightLb !== null,
      ),
    );
  const raised = new Set(
    rows
      .filter((r) => {
        const prior = previous.filter(
          (old) =>
            old.exerciseId === r.exerciseId && old.convention === r.convention,
        );
        return (
          prior.length &&
          r.weightLb !== null &&
          r.weightLb > Math.max(...prior.map((x) => x.weightLb!))
        );
      })
      .map((r) => r.exerciseId),
  );
  return (
    <>
      <div className="row">
        <h1>Progress</h1>
        <div className="arrows">
          <button aria-label="Earlier review" onClick={() => move(offset - 1)}>
            ←
          </button>
          <button
            aria-label="Later review"
            disabled={!offset}
            onClick={() => move(offset + 1)}
          >
            →
          </button>
        </div>
      </div>
      <small>
        {start} – {dates[6]}
      </small>
      <section className="next">
        <small>Weekly review</small>
        <h2>
          {reviewed === 0
            ? "Week in progress"
            : hits +
              " of " +
              reviewed +
              (reviewed === 1 ? " day" : " days") +
              " on track"}
        </h2>
        <div className="row">
          <span>Workouts completed</span>
          <span className="num">
            {done} / {sessions.length}
          </span>
        </div>
        <div className="row">
          <span>Working sets</span>
          <span className="num">{rows.length}</span>
        </div>
        {rows.length > 0 && (
          <div className="row">
            <span>Heavier lifts vs. last week</span>
            <span className="num">{raised.size}</span>
          </div>
        )}
        <p>
          {!elapsed.some((day) => days[day])
            ? "Log your first day in Today to see daily averages."
            : !reviewed
              ? "Today is still in progress. Your totals update as you log."
              : hits < reviewed
                ? "Review missed days and choose a backup for your next busy day."
                : "Keep your routine and schedule next week’s workouts."}
        </p>
      </section>
      <details className="details" open={elapsed.some((day) => days[day])}>
        <summary>Daily averages</summary>
        {keys.map((k) => {
          const avg = average(k);
          return (
            <div className="row record" key={k}>
              {fields[k]}
              <span className="num">
                {avg === undefined
                  ? "—"
                  : k === "water"
                    ? bottleCount(avg) +
                      (bottleCount(avg) === "1" ? " bottle" : " bottles")
                    : avg.toLocaleString(undefined, {
                        maximumFractionDigits: 1,
                      }) +
                      " " +
                      units[k]}
              </span>
            </div>
          );
        })}
        {wt !== undefined && last !== undefined && (
          <p>Weight change from last week · {(wt - last).toFixed(1)} lb</p>
        )}
        <small>Only logged values on this device count toward averages.</small>
      </details>
      {rows.length > 0 && (
        <details className="details">
          <summary>Strength this week</summary>
          {Array.from(new Set(rows.map((r) => r.exerciseId))).map((id) => {
            const sets = rows.filter((r) => r.exerciseId === id);
            return (
              <div className="record" key={id}>
                {sets[0].name}
                <small>
                  {sets
                    .map(
                      (r) => (r.weightLb ?? "—") + " lb × " + (r.reps ?? "—"),
                    )
                    .join(" · ")}
                </small>
              </div>
            );
          })}
        </details>
      )}
    </>
  );
}
