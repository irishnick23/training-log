import { localDate, type Plan, type Workout } from "./contract";
import type { Entry } from "./storage";
import { StatusBadge } from "./StatusBadge";

const date = (day: string) => new Date(day + "T12:00:00");
const format = (day: string, opts: Intl.DateTimeFormatOptions) =>
  date(day).toLocaleDateString(undefined, opts);
const short = (day: string) => format(day, { month: "short", day: "numeric" });
const rest = (w: Workout) => w.type === "rest" || w.type === "recovery";
const required = (w: Workout) => !rest(w) && w.id !== "optional-bike";
const type = (w: Workout) =>
  w.type === "strength" ? "Lift" : w.type === "run" ? "Run" : "Other";

export function Calendar({
  today,
  selected,
  select,
  plan,
  plans,
  entries,
  inspect,
  start,
  busy,
  error,
}: {
  today: string;
  selected: string;
  select: (day: string) => void;
  plan?: Plan;
  plans: Plan[];
  entries: Entry[];
  inspect: (w: Workout) => void;
  start: (w: Workout) => void;
  busy: boolean;
  error: boolean;
}) {
  const current = date(selected);
  const year = current.getFullYear(),
    month = current.getMonth();
  const dayAt = (n: number) => localDate(new Date(year, month, n, 12));
  const offset = (date(dayAt(1)).getDay() + 6) % 7;
  const cells =
    Math.ceil((offset + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  const changeMonth = (delta: number) => {
    const last = new Date(year, month + delta + 1, 0).getDate();
    select(
      localDate(
        new Date(year, month + delta, Math.min(current.getDate(), last), 12),
      ),
    );
  };
  const log = new Map<string, Entry>();
  for (const e of entries) {
    const key = e.s.planId + "/" + e.s.prescription.id;
    if ((log.get(key)?.s.updatedAt ?? "") < e.s.updatedAt) log.set(key, e);
  }
  const status = new Map<Workout, Entry["s"]["status"]>();
  const days = new Map<string, Workout[]>();
  for (const p of plans)
    for (const w of p.workouts) {
      const entry = log.get(p.id + "/" + w.id);
      if (entry) status.set(w, entry.s.status);
      days.set(w.scheduledDate, [...(days.get(w.scheduledDate) ?? []), w]);
    }
  const scheduled = Array.from(days.keys())
    .filter((d) => days.get(d)?.some(required))
    .sort();
  const upcoming = scheduled.find((d) => d > selected);
  const jump = upcoming ?? scheduled.at(-1);
  const week = plan?.workouts.filter(required) ?? [];
  const logged = week.filter(
    (w) => status.has(w) && status.get(w) !== "active",
  ).length;
  const other = week
    .filter((w) => w.scheduledDate !== selected)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  const items = days.get(selected) ?? [];
  const firstVisible = dayAt(1 - offset),
    lastVisible = dayAt(cells - offset);
  const kinds = Array.from(
    new Set(
      scheduled
        .filter((d) => d >= firstVisible && d <= lastVisible)
        .flatMap((d) => days.get(d)!.filter(required).map(type)),
    ),
  );
  const label = (w: Workout) => status.get(w) ?? "scheduled";
  function workoutButton(w: Workout) {
    return (
      <button className="daybutton" onClick={() => inspect(w)}>
        <span>{w.title}</span>
        <StatusBadge status={label(w)} />
      </button>
    );
  }
  return (
    <>
      <div className="row monthHead">
        <h1 aria-live="polite">
          {format(selected, { month: "long" })} <span>{year}</span>
        </h1>
        <div className="arrows">
          <button aria-label="Previous month" onClick={() => changeMonth(-1)}>
            ‹
          </button>
          <button aria-label="Next month" onClick={() => changeMonth(1)}>
            ›
          </button>
        </div>
      </div>
      <div className="monthGrid" role="group" aria-label="Training calendar">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i}>
            {format(dayAt(i + 1 - offset), { weekday: "short" })}
          </span>
        ))}
        {Array.from({ length: cells }, (_, i) => {
          const d = dayAt(i + 1 - offset);
          const all = days.get(d) ?? [];
          const workouts = all.filter(required);
          const done =
            workouts.length > 0 &&
            workouts.every((w) => status.get(w) === "complete");
          const active = workouts.some((w) => status.get(w) === "active");
          const partial = workouts.some((w) => status.get(w) === "partial");
          const summary = all
            .map((w) => (rest(w) ? w.title : w.title + " " + label(w)))
            .join(", ");
          return (
            <button
              key={i}
              aria-label={
                format(d, { dateStyle: "full" }) +
                ", " +
                (summary || "No session")
              }
              aria-pressed={selected === d}
              aria-current={today === d ? "date" : undefined}
              data-outside={date(d).getMonth() !== month}
              onClick={() => select(d)}
            >
              <span>{date(d).getDate()}</span>
              <span className="marks" aria-hidden="true">
                {done
                  ? "✓"
                  : active
                    ? "▶"
                    : partial
                      ? "◐"
                      : workouts.map((w) => (
                          <i key={w.id} data-kind={type(w)} />
                        ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="row keyRow">
        <div className="legend">
          {kinds.sort().map((k) => (
            <span key={k}>
              <i data-kind={k} />
              {k}
            </span>
          ))}
          {kinds.length > 0 && (
            <span>
              <b>✓</b> Done
            </span>
          )}
        </div>
        <button
          className="quiet"
          aria-label="Jump to today"
          onClick={() => select(today)}
        >
          Today
        </button>
      </div>
      <section className="selection" aria-live="polite">
        <div className="row">
          <small>
            {today === selected ? "Today · " : ""}
            {format(selected, {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}
          </small>
          {week.length > 0 && (
            <small className="num">
              {logged}/{week.length} logged
            </small>
          )}
        </div>
        {items.map((w) => {
          const state = status.get(w);
          if (rest(w))
            return (
              <div key={w.id}>
                <h2>{w.title}</h2>
                <small>{w.note}</small>
                {week.length === 0 && upcoming && (
                  <button className="jump" onClick={() => select(upcoming)}>
                    Next workout · {short(upcoming)} →
                  </button>
                )}
              </div>
            );
          if (w.id === "optional-bike")
            return (
              <div className="optional" key={w.id}>
                {workoutButton(w)}
              </div>
            );
          return (
            <div key={w.id}>
              <h2>{w.title}</h2>
              {w.type === "strength" && (
                <small>
                  {w.exercises.length} exercises ·{" "}
                  {w.exercises.reduce((n, e) => n + e.sets, 0)} sets
                </small>
              )}
              <div className="choice">
                {state ? (
                  <StatusBadge status={state} />
                ) : (
                  <button
                    className="daybutton"
                    aria-label={w.title + " · Preview"}
                    onClick={() => inspect(w)}
                  >
                    Preview
                  </button>
                )}
                <button
                  className="primary"
                  onClick={() => (state ? inspect(w) : start(w))}
                >
                  {!state
                    ? "Start workout"
                    : state === "active"
                      ? "Resume workout"
                      : "View workout"}{" "}
                  →
                </button>
              </div>
            </div>
          );
        })}
        {!items.length && (
          <>
            <h2>
              {busy && !plan
                ? "Checking for a plan…"
                : error && !plan
                  ? "Plan unavailable"
                  : "No workout scheduled"}
            </h2>
            {jump && jump !== selected && (
              <button className="jump" onClick={() => select(jump)}>
                {upcoming ? "Next workout" : "Last workout"} · {short(jump)} →
              </button>
            )}
          </>
        )}
      </section>
      {other.length > 0 && (
        <section className="remaining">
          <h2>Other workouts this week</h2>
          {other.map((w) => (
            <div className="day" key={w.id}>
              <span className="date">
                {format(w.scheduledDate, { weekday: "short" })}
                <b>{date(w.scheduledDate).getDate()}</b>
              </span>
              {workoutButton(w)}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
