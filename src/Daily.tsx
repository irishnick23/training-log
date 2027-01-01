import { cached, data, defaults, type Day, type Values } from "./journal";
import { useState, useEffect } from "react";
import { localDate, type Plan, type Workout } from "./contract";
import type { Entry } from "./storage";

const fields = {
  weight: "Weight",
  protein: "Protein",
  calories: "Calories",
  water: "Water",
};
const units = {
  weight: "lb",
  protein: "g",
  calories: "kcal",
  water: "bottles",
};
type Field = keyof typeof fields;
const keys = Object.keys(fields) as Field[];
function dateAt(day: string, delta: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + delta);
  return localDate(d);
}
function calorieFloor(target: number) {
  return Math.max(0, target - 300);
}
function passed(d: Day, k: Field) {
  const n = d[k],
    target = d.goals?.[k];
  if (n === undefined) return false;
  if (target === undefined) return true;
  return k === "calories"
    ? n >= calorieFloor(target) && n <= target
    : n >= target;
}
function calorieProgress(value: number, target: number) {
  if (value > target) return (value - target).toLocaleString() + " kcal over";
  const remaining = calorieFloor(target) - value;
  return remaining > 0
    ? remaining.toLocaleString() + " kcal to range"
    : "In range";
}
function metricState(d: Day, k: Field) {
  if (passed(d, k)) return "met";
  if (
    k !== "calories" ||
    d.calories === undefined ||
    d.goals?.calories === undefined
  )
    return "";
  return d.calories > d.goals.calories ? "excess" : "filling";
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
  const step = ["weight", "water"].includes(k) ? 0.1 : 1;
  return (
    <div className="dailyField">
      <label className="row">
        <span>
          {fields[k]}
          {k === "water" ? (
            <>
              <span className="meta"> · bottles</span>
              <small>26 fl oz each</small>
            </>
          ) : setting ? (
            <span className="meta"> · {units[k]}</span>
          ) : (
            <small>
              {target !== undefined
                ? (k === "calories"
                    ? calorieFloor(target).toLocaleString() + "–"
                    : "Goal ") +
                  target.toLocaleString() +
                  " "
                : ""}
              {units[k]}
              {k === "calories" &&
                target !== undefined &&
                value !== undefined && (
                  <span aria-live="polite">
                    <br />
                    {calorieProgress(value, target)}
                  </span>
                )}
            </small>
          )}
        </span>
        <input
          aria-label={k === "water" ? label + " (bottles)" : label}
          type="number"
          inputMode={step === 1 ? "numeric" : "decimal"}
          min={setting || k === "weight" ? step : 0}
          max={999999}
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
function goalsFor(targets?: Values) {
  const { protein, calories, water = defaults.water } = targets ?? {};
  return { protein, calories, water, weight: undefined };
}
function useJournal(storage: string, today: string) {
  const journal = data(storage, today);
  const [failed, fail] = useState(false);
  const d = {
    ...journal.days[today],
    goals: goalsFor(journal.targets),
  };
  function save(patch: Day, targets?: Values) {
    try {
      const next = cached(storage, today);
      if (targets) next.targets = targets;
      next.days[today] = {
        ...next.days[today],
        ...patch,
        goals: { ...next.days[today]?.goals, ...goalsFor(next.targets) },
      };
      localStorage.setItem(storage, JSON.stringify(next));
      fail(false);
      window.dispatchEvent(
        new CustomEvent("journal-edit", { detail: storage }),
      );
    } catch {
      fail(true);
    }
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
        Targets sync to GitHub. Leave protein or calories blank to track totals
        without a goal.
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
            save({}, t);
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
  syncStatus,
  busy,
}: Props & {
  open: (w: Workout) => void;
  showPlan: () => void;
  review: () => void;
  syncStatus: string;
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
        <small role="status">{failed ? "Save failed" : syncStatus}</small>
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
        <div key={k} className={"metric " + metricState(d, k)}>
          {metricState(d, k) === "filling" && (
            <svg className="calRing" viewBox="0 0 22 22" aria-hidden="true">
              <circle cx="11" cy="11" r="9.5" stroke="var(--line)" />
              <circle
                cx="11"
                cy="11"
                r="9.5"
                stroke="var(--active)"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray={
                  (100 * d.calories!) / calorieFloor(d.goals.calories!) + " 100"
                }
                transform="rotate(-90 11 11)"
              />
            </svg>
          )}
          {k === "water" ? (
            <BottleStepper
              value={d.water}
              target={d.goals[k]!}
              onSave={(n) => save({ water: n })}
            />
          ) : (
            <FieldInput
              k={k}
              value={d[k]}
              target={d.goals[k]}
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
  const journal = data(storage, today);
  const days = { ...journal.days };
  if (days[today])
    days[today] = { ...days[today], goals: goalsFor(journal.targets) };
  const dates = Array.from({ length: 7 }, (_, i) => dateAt(start, i));
  const plan = plans.find((p) => p.weekStart === start);
  const sessions = entries.filter(
    ({ s }) => s.status !== "active" && dates.includes(s.actualDate),
  );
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
  const rows = sessions.flatMap(({ s }) =>
    s.sets.filter((r) => r.kind === "working" && r.status === "done"),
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
  const delta =
    wt !== undefined && last !== undefined
      ? Number((wt - last).toFixed(1))
      : undefined;
  const dateLabel = (date: string, year = false) =>
    new Date(date + "T12:00:00").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: year ? "numeric" : undefined,
    });
  const partial = sessions.filter(({ s }) => s.status === "partial").length;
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
        {dateLabel(start)} – {dateLabel(dates[6], true)}
      </small>
      <section className="weekActivity" aria-label="Weekly workouts">
        <div className="row">
          <h2>Workouts</h2>
          <strong>
            {sessions.length - partial} complete
            {partial ? " · " + partial + " partial" : ""}
          </strong>
        </div>
        <div className="seven">
          {dates.map((date, i) => {
            const logged = sessions.filter(({ s }) => s.actualDate === date);
            const done = logged.some(({ s }) => s.status === "complete");
            const planned = workout(plan, date);
            const state = done
              ? "complete"
              : logged.length
                ? "partial"
                : planned
                  ? "planned"
                  : "rest";
            return (
              <div
                key={date}
                aria-current={date === today ? "date" : undefined}
              >
                <small>{weekdays[i]}</small>
                <span
                  className={"workMark " + state}
                  role="img"
                  aria-label={
                    dateLabel(date) +
                    ": " +
                    (logged.length
                      ? logged
                          .map(({ s }) => s.prescription.title + " " + s.status)
                          .join(", ")
                      : planned
                        ? "Scheduled " + planned.title
                        : "No workout logged")
                  }
                >
                  {done ? "✓" : logged.length ? "◐" : planned ? "○" : "–"}
                </span>
              </div>
            );
          })}
        </div>
        <small>
          {rows.length} working sets
          {reviewed > 0 && elapsed.some((date) => days[date])
            ? " · " + hits + "/" + reviewed + " checklists complete"
            : ""}
        </small>
      </section>
      <section className="trends" aria-label="Daily averages">
        {(["calories", "protein", "water", "weight"] as const).map((k) => (
          <WeekMetric
            key={k}
            field={k}
            dates={dates}
            days={days}
            avg={average(k)}
            delta={delta}
          />
        ))}
      </section>
      {rows.length > 0 && (
        <details className="details">
          <summary>Strength this week</summary>
          {raised.size > 0 && (
            <small>Heavier lifts vs. last week · {raised.size}</small>
          )}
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

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function WeekMetric({
  field,
  dates,
  days,
  avg,
  delta,
}: {
  field: Field;
  dates: string[];
  days: Record<string, Day>;
  avg?: number;
  delta?: number;
}) {
  const values = dates.map((date) => days[date]?.[field]);
  const logged = values.filter((n): n is number => n !== undefined);
  const weight = field === "weight";
  const measured = dates.filter(
    (date) =>
      days[date]?.[field] !== undefined &&
      days[date].goals?.[field] !== undefined,
  );
  const hits = measured.filter((date) => passed(days[date], field)).length;
  const format = (n: number) =>
    field === "water"
      ? bottleCount(n)
      : n.toLocaleString(undefined, { maximumFractionDigits: weight ? 1 : 0 });
  const goals = [...new Set(measured.map((date) => days[date].goals![field]!))];
  const goal = goals[0];
  const caption = weight
    ? "Weekly trend"
    : !goals.length
      ? "Daily total"
      : goals.length > 1
        ? "Daily targets vary"
        : (field === "calories" ? format(calorieFloor(goal)) + "–" : "Goal ") +
          format(goal) +
          " " +
          units[field];
  const max = Math.max(...logged, ...goals, 1);
  const min = Math.min(...logged);
  const y = (v: number) =>
    20 - ((v - (max + min) / 2) / Math.max(2, max - min)) * 30;
  const note =
    weight && delta !== undefined
      ? (delta > 0 ? "+" : "") + delta + " lb vs last week"
      : measured.length
        ? hits +
          "/" +
          measured.length +
          (field === "calories" ? " in range" : " at goal")
        : logged.length + " logged";
  return (
    <div className="weekMetric">
      <div className="row">
        <h2>{fields[field]}</h2>
        {avg === undefined ? (
          <small>No entries</small>
        ) : (
          <div className="avg">
            <small>Avg</small>
            <strong>
              {format(avg)}{" "}
              {field === "water" && avg === 1 ? "bottle" : units[field]}
            </strong>
          </div>
        )}
      </div>
      {avg !== undefined && (
        <>
          <div
            className="seven plot"
            role="img"
            aria-label={
              fields[field] +
              " · " +
              values
                .map(
                  (v, i) =>
                    weekdays[i] +
                    " " +
                    (v === undefined
                      ? "not logged"
                      : format(v) + " " + units[field]),
                )
                .join(", ")
            }
          >
            {weight && (
              <svg
                viewBox="0 0 280 40"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {values.map((v, i) => {
                  const previous = values[i - 1];
                  if (v === undefined || previous === undefined) return null;
                  return (
                    <line
                      key={i}
                      x1={40 * i - 20}
                      x2={40 * i + 20}
                      y1={y(previous)}
                      y2={y(v)}
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                  );
                })}
              </svg>
            )}
            {values.map((v, i) => {
              const d = days[dates[i]];
              const state =
                weight || d?.goals?.[field] === undefined
                  ? ""
                  : metricState(d, field);
              return (
                <div key={i} aria-hidden="true">
                  <div className="plotTrack">
                    {v !== undefined &&
                      (weight ? (
                        <i className="point" style={{ top: y(v) }} />
                      ) : (
                        <i
                          className={"column " + state}
                          style={{
                            height: v === 0 ? 0 : Math.max(2, (v / max) * 40),
                          }}
                        />
                      ))}
                  </div>
                  <span>{v === undefined ? "–" : format(v)}</span>
                  <div className="weekday">{weekdays[i]}</div>
                </div>
              );
            })}
          </div>
          <div className="row plotNote">
            <small>{caption}</small>
            <small>{note}</small>
          </div>
        </>
      )}
    </div>
  );
}
