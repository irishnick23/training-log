import { Calendar } from "./Calendar";
import { Daily, DailyTargets, Review } from "./Daily";
import { PullRefresh } from "./PullRefresh";
import { resolveLoads } from "./progression";
import { StatusBadge } from "./StatusBadge";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  isoWeek,
  localDate,
  outcome,
  start,
  type Plan,
  type Session,
  type Workout,
} from "./contract";
import {
  config,
  configure,
  validate,
  items,
  refresh,
  sync,
  syncJournal,
  journalKey,
  save,
  type Config,
  type Entry,
} from "./storage";
import { Strength, type Edit } from "./Strength";
import { Conflict } from "./Conflict";
import { Preview } from "./Preview";
import { Other } from "./Other";
import "./style.css";

function when(day: string, options: Intl.DateTimeFormatOptions) {
  return new Date(day + "T12:00:00").toLocaleDateString(undefined, options);
}
function localInput(value: string) {
  const d = new Date(value);
  return (
    localDate(d) +
    "T" +
    String(d.getHours()).padStart(2, "0") +
    ":" +
    String(d.getMinutes()).padStart(2, "0")
  );
}
function Setup({
  old,
  accept,
  back,
}: {
  old?: Config;
  accept: (c: Config) => void;
  back: () => void;
}) {
  const [owner, o] = useState(old?.owner ?? "irishnick23"),
    [repo, r] = useState(old?.repo ?? "training-data"),
    [token, t] = useState(""),
    [error, err] = useState(""),
    [busy, b] = useState(false);
  return (
    <>
      <h1>Connect repository</h1>
      <p>
        Your plans and completed workouts live in your private GitHub
        repository.
      </p>
      <form
        onSubmit={async (ev) => {
          ev.preventDefault();
          b(true);
          err("");
          try {
            const c = await validate({
              owner: owner.trim(),
              repo: repo.trim(),
              token: token.trim(),
              branch: "",
            });
            await configure(c);
            accept(c);
          } catch (e) {
            err((e as Error).message);
          } finally {
            b(false);
          }
        }}
      >
        <label>
          Repository owner
          <input
            autoCapitalize="none"
            required
            value={owner}
            onChange={(e) => o(e.target.value)}
          />
        </label>
        <label>
          Repository name
          <input
            autoCapitalize="none"
            required
            value={repo}
            onChange={(e) => r(e.target.value)}
          />
        </label>
        <label>
          Fine-grained token
          <input
            type="password"
            required
            autoComplete="off"
            value={token}
            onChange={(e) => t(e.target.value)}
          />
        </label>
        <p className="meta">
          Select this repository only. Grant Contents read and write access. The
          token is saved on this device.
        </p>
        <button className="primary" disabled={busy}>
          {busy ? "Checking access…" : "Connect repository"}
        </button>
        {old && (
          <button type="button" onClick={back}>
            Cancel
          </button>
        )}
      </form>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
// Earlier releases created revision 1 simply by opening a schedule row.
function untouchedPreview(e: Entry) {
  return (
    !e.explicitlyStarted &&
    e.rev === 1 &&
    e.sync === "local" &&
    e.sha === null &&
    e.s.status === "active" &&
    e.s.startedAt === e.s.updatedAt
  );
}
function App() {
  const [today, date] = useState(localDate(new Date()));
  useEffect(() => {
    const tick = () => date(localDate(new Date()));
    const timer = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const workers = navigator.serviceWorker;
    let previous = workers.controller;
    const changed = () => {
      if (previous && workers.controller && workers.controller !== previous)
        setUpdateReady(true);
      previous = workers.controller;
    };
    workers.addEventListener("controllerchange", changed);
    void workers
      .register("./sw.js", { updateViaCache: "none" })
      .catch(() => {});
    return () => workers.removeEventListener("controllerchange", changed);
  }, []);
  const [ready, setReady] = useState(false),
    [c, C] = useState<Config>(),
    [setup, S] = useState(false),
    [settings, setSettings] = useState(false),
    [refreshed, setRefreshed] = useState(false),
    [view, V] = useState<"Today" | "Plan" | "Progress">("Today"),
    [plans, P] = useState<Plan[]>([]),
    [entries, E] = useState<Entry[]>([]),
    [selected, select] = useState(today),
    [preview, setPreview] = useState<Workout | null>(null),
    [active, A] = useState<Entry | null>(null),
    [message, M] = useState(""),
    [busy, B] = useState(false),
    [offline, O] = useState(!navigator.onLine),
    [saving, F] = useState(false);
  const current = useRef<Entry | null>(null),
    queue = useRef(Promise.resolve()),
    running = useRef<Config | null>(null),
    generation = useRef(0),
    abortWrite = useRef(false);
  const [dailyError, setDailyError] = useState("");
  const [dailyStatus, setDailyStatus] = useState("On this device");
  const [, redraw] = useState(0);
  async function sendDaily(conf: Config) {
    const gen = generation.current;
    try {
      const synced = await syncJournal(conf);
      if (gen !== generation.current) return;
      setDailyError("");
      setDailyStatus(synced ? "Synced to GitHub" : "Waiting to sync");
      redraw((n) => n + 1);
    } catch (err) {
      if (gen !== generation.current) return;
      setDailyError(
        err instanceof Error ? err.message : "Try again when online.",
      );
      setDailyStatus("Sync failed");
    }
  }
  async function load(conf: Config) {
    const gen = generation.current;
    const [p, e] = await Promise.all([
      items<Plan>(conf, "plans"),
      items<Entry>(conf, "sessions"),
    ]);
    if (gen === generation.current) {
      P(p);
      E(e.filter((entry) => !untouchedPreview(entry)));
    }
  }
  function checkForUpdate() {
    if (navigator.onLine && "serviceWorker" in navigator)
      void navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.update())
        .catch(() => {});
  }
  async function manualRefresh() {
    if (!c || busy) return;
    checkForUpdate();
    await reload(c);
  }
  async function reload(conf: Config) {
    if (running.current === conf) return;
    const gen = generation.current;
    running.current = conf;
    B(true);
    M("");
    try {
      await load(conf);
      if (navigator.onLine) {
        await sync(conf);
        await sendDaily(conf);
        await refresh(conf);
      }
    } catch (e) {
      if (gen === generation.current) M((e as Error).message);
    } finally {
      if (gen !== generation.current) return;
      await load(conf).catch((e) => M(e.message));
      running.current = null;
      B(false);
    }
  }
  useEffect(() => {
    config()
      .then(C)
      .catch((e) => M(e.message))
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!c) return;
    setDailyError("");
    setDailyStatus("On this device");
    void reload(c);
    let timer: number | undefined;
    const edit = (event: Event) => {
      if ((event as CustomEvent).detail !== journalKey(c)) return;
      redraw((n) => n + 1);
      setDailyStatus("Waiting to sync");
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (navigator.onLine) void sendDaily(c);
      }, 750);
    };
    const changed = (event: StorageEvent) => {
      if (event.key === journalKey(c)) redraw((n) => n + 1);
    };
    window.addEventListener("journal-edit", edit);
    window.addEventListener("storage", changed);
    const again = () => {
      O(!navigator.onLine);
      if (document.visibilityState === "visible") {
        checkForUpdate();
        void reload(c);
      }
    };
    window.addEventListener("online", again);
    window.addEventListener("offline", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      generation.current++;
      clearTimeout(timer);
      window.removeEventListener("journal-edit", edit);
      window.removeEventListener("storage", changed);
      window.removeEventListener("online", again);
      window.removeEventListener("offline", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [c]);
  function show(e: Entry | null) {
    current.current = e;
    abortWrite.current = false;
    setPreview(null);
    A(e);
    window.scrollTo(0, 0);
  }
  function edit(fn: Parameters<Edit>[0]) {
    const old = current.current;
    if (!old || !c || abortWrite.current) return;
    const s = structuredClone(old.s);
    fn(s);
    s.updatedAt = new Date().toISOString();
    if (s.status !== "active") s.status = outcome(s);
    const next: Entry = {
      ...old,
      s,
      rev: old.rev + 1,
      sync: s.status === "active" ? "local" : "pending",
    };
    current.current = next;
    A(next);
    F(true);
    queue.current = queue.current
      .then(async () => {
        if (abortWrite.current) return;
        await save(c, next, old.rev);
        await load(c);
      })
      .catch((e) => {
        abortWrite.current = true;
        M("Local save failed. " + e.message);
      })
      .finally(() => {
        if (current.current?.rev === next.rev) F(false);
      });
  }
  async function leave() {
    const s = current.current?.s;
    if (s?.endedAt && Date.parse(s.endedAt) < Date.parse(s.startedAt)) {
      M("End time must follow the start.");
      return;
    }
    await queue.current;
    if (abortWrite.current) return;
    show(null);
    if (c) void reload(c);
  }
  const journal = {
    storage: c ? journalKey(c) : "",
    today,
    plans,
    entries,
  };
  const week = isoWeek(selected);
  const p = plans.find(
      (p) =>
        p.isoWeek ===
        (view === "Today" && !active && !preview ? isoWeek(today) : week),
    ),
    hist = entries
      .filter((e) => e.s.status !== "active")
      .sort((a, b) => Date.parse(b.s.startedAt) - Date.parse(a.s.startedAt));
  const matches = (w: Workout) =>
    entries
      .filter((e) => e.s.planId === p?.id && e.s.prescription.id === w.id)
      .sort((a, b) => b.s.updatedAt.localeCompare(a.s.updatedAt))[0];
  async function open(w: Workout) {
    if (!p || !c || busyStart.current) return;
    busyStart.current = true;
    try {
      const entry = await navigator.locks.request(
        "start-workout/" + c.owner + "/" + c.repo + "/" + p.id + "/" + w.id,
        async () => {
          const [saved, savedPlans] = await Promise.all([
            items<Entry>(c, "sessions"),
            items<Plan>(c, "plans"),
          ]);
          const old = saved.find(
            (e) => e.s.planId === p.id && e.s.prescription.id === w.id,
          );
          if (old && !untouchedPreview(old)) return old;
          const currentPlan = savedPlans.find((x) => x.id === p.id) ?? p;
          const target = currentPlan.workouts.find((x) => x.id === w.id) ?? w;
          const s = start(
              currentPlan,
              resolveLoads(target, currentPlan, savedPlans, saved).workout,
            ),
            e: Entry = {
              s,
              explicitlyStarted: true,
              sha: null,
              rev: (old?.rev ?? 0) + 1,
              sync: "local",
            };
          if (old) s.id = old.s.id;
          await save(c, e, old?.rev ?? 0);
          return e;
        },
      );
      show(entry);
      await load(c);
    } catch (e) {
      M((e as Error).message);
    } finally {
      busyStart.current = false;
    }
  }
  const busyStart = useRef(false);
  const suggested =
    preview && p
      ? resolveLoads(
          p.workouts.find((x) => x.id === preview.id) ?? preview,
          p,
          plans,
          entries,
        )
      : null;
  const issues = entries.filter((e) =>
    ["pending", "failed", "conflict"].includes(e.sync),
  );
  return (
    <main>
      {ready && c && !setup && !settings && !active && !preview && (
        <PullRefresh busy={busy || saving} refresh={manualRefresh} />
      )}
      {!active && !preview && (
        <header>
          <span className="brand">Training Log</span>
          {c &&
            !active &&
            !setup &&
            (settings ? (
              <button
                className="quiet"
                onClick={() => {
                  setSettings(false);
                  window.scrollTo(0, 0);
                }}
              >
                Done
              </button>
            ) : (
              <button
                className="quiet gear"
                aria-label="Settings"
                onClick={() => {
                  setSettings(true);
                  setRefreshed(false);
                  window.scrollTo(0, 0);
                }}
              >
                <svg
                  width="23"
                  height="23"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10 2h4l.6 2.55 2.04 1.18 2.5-.75 2 3.46-1.9 1.8v3.52l1.9 1.8-2 3.46-2.5-.75-2.04 1.18L14 22h-4l-.6-2.55-2.04-1.18-2.5.75-2-3.46 1.9-1.8v-3.52l-1.9-1.8 2-3.46 2.5.75L9.4 4.55Z" />
                  <circle cx="12" cy="12" r="3.5" />
                </svg>
              </button>
            ))}
        </header>
      )}
      {message && (
        <p role="alert" className="alert">
          {message}
        </p>
      )}
      {c && dailyError && dailyError !== message && !offline && (
        <aside className="notice">
          <p role="alert">Daily checklist couldn’t sync. {dailyError}</p>
          <button disabled={busy} onClick={() => void reload(c)}>
            Retry checklist sync
          </button>
        </aside>
      )}
      {offline && (
        <p role="status" className="notice">
          Offline · Changes save on this device
        </p>
      )}
      {!ready ? (
        <p>Opening your log…</p>
      ) : !c || setup ? (
        <>
          <Setup
            old={c}
            accept={(v) => {
              C(v);
              S(false);
            }}
            back={() => S(false)}
          />
          {c && (
            <button
              className="quiet disconnect"
              onClick={async () => {
                await configure();
                setSettings(false);
                C(undefined);
                P([]);
                E([]);
                S(false);
              }}
            >
              Disconnect repository
            </button>
          )}
        </>
      ) : settings ? (
        <>
          <h1>Settings</h1>
          <section className="connections">
            <h2>GitHub</h2>
            <button
              className="history row"
              onClick={() => {
                S(true);
                window.scrollTo(0, 0);
              }}
            >
              <span>
                Repository settings
                <small>
                  {c.owner}/{c.repo}
                </small>
              </span>
              <span aria-hidden="true">→</span>
            </button>
            <button
              className="history row"
              disabled={busy || offline}
              onClick={async () => {
                await manualRefresh();
                setRefreshed(true);
              }}
            >
              {busy ? "Refreshing…" : "Refresh from GitHub"}
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                width="19"
                height="19"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              >
                <path d="M20 10A8 8 0 1 0 19 16M20 4v6h-6" />
              </svg>
            </button>
            {refreshed && !busy && !dailyError && !message && !offline && (
              <small role="status">Refresh complete</small>
            )}
          </section>
          <DailyTargets
            key={journal.storage + today}
            storage={journal.storage}
            today={today}
          />
        </>
      ) : preview ? (
        <>
          <button className="back" onClick={() => show(null)}>
            ← {view}
          </button>
          <h1>{preview.title}</h1>
          <p className="meta">
            {when(preview.scheduledDate, {
              weekday: "long",
              month: "short",
              day: "numeric",
            })}{" "}
            <StatusBadge status="scheduled" />
          </p>
          {preview.note && <p>{preview.note}</p>}
          <Preview
            workout={suggested?.workout ?? preview}
            reasons={suggested?.reasons}
          />
          <footer>
            <button className="primary" onClick={() => open(preview)}>
              Start workout
            </button>
          </footer>
        </>
      ) : active ? (
        <>
          <button className="back" onClick={leave}>
            ← {view}
          </button>
          <h1>{active.s.prescription.title}</h1>
          <p className="meta">
            Scheduled{" "}
            {when(active.s.prescription.scheduledDate, {
              month: "short",
              day: "numeric",
            })}{" "}
            <StatusBadge status={active.s.status} />
          </p>
          {active.s.prescription.note && <p>{active.s.prescription.note}</p>}
          <Strength
            s={active.s}
            edit={edit}
            history={hist
              .filter(
                (e) =>
                  e.s.id !== active.s.id &&
                  Date.parse(e.s.startedAt) < Date.parse(active.s.startedAt),
              )
              .map((e) => e.s)}
          />
          <Other s={active.s} edit={edit} />
          <details className="details">
            <summary>Time and notes</summary>
            {(["startedAt", "endedAt"] as const).map((k) => (
              <label key={k}>
                {k === "startedAt" ? "Actual start" : "Actual end"}
                <input
                  type="datetime-local"
                  value={active.s[k] ? localInput(active.s[k]!) : ""}
                  onChange={(ev) => {
                    if (!ev.target.value) return;
                    const d = new Date(ev.target.value);
                    edit((s) => {
                      s[k] = d.toISOString();
                      if (k === "startedAt") s.actualDate = localDate(d);
                    });
                  }}
                />
              </label>
            ))}
            <label>
              Notes
              <textarea
                value={active.s.notes}
                onChange={(e) =>
                  edit((s) => {
                    s.notes = e.target.value;
                  })
                }
              />
            </label>
          </details>
          {abortWrite.current && (
            <button
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify(active.s, null, 2)], {
                    type: "application/json",
                  }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = active.s.id + ".json";
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 5000);
              }}
            >
              Download unsaved result
            </button>
          )}
          <footer>
            <small aria-live="polite">
              {abortWrite.current
                ? "Save failed"
                : saving
                  ? "Saving…"
                  : "Saved on this device"}
            </small>
            <button
              className="primary"
              onClick={async () => {
                if (active.s.status === "active") {
                  const end = active.s.endedAt ?? new Date().toISOString();
                  if (+new Date(end) < +new Date(active.s.startedAt)) {
                    M("End time must follow the start.");
                    return;
                  }
                  edit((s) => {
                    s.endedAt = end;
                    s.status = outcome(s);
                  });
                }
                await leave();
              }}
            >
              {active.s.status === "active"
                ? "Finish workout"
                : "Save and close"}
            </button>
          </footer>
        </>
      ) : (
        <>
          <nav aria-label="Main">
            {(["Today", "Plan", "Progress"] as const).map((v) => (
              <button
                key={v}
                aria-current={view === v ? "page" : undefined}
                onClick={() => {
                  if (v === "Today") select(today);
                  V(v);
                  window.scrollTo(0, 0);
                }}
              >
                <svg
                  aria-hidden="true"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={view === v ? 2.3 : 1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {v === "Today" ? (
                    <>
                      <circle cx="12" cy="12" r="9" />
                      <path d="m8 12 2.7 2.7 5.5-5.5" />
                    </>
                  ) : v === "Plan" ? (
                    <>
                      <rect x="3.5" y="5" width="17" height="16" rx="3" />
                      <path d="M8 3v4m8-4v4M4 10h16M8 14h2m4 0h2m-8 3h2" />
                    </>
                  ) : (
                    <path d="M4 20h16M6 16v-4m6 4V8m6 8V4" />
                  )}
                </svg>
                {v}
              </button>
            ))}
          </nav>
          {issues.length > 0 && (
            <aside className="notice">
              {issues.map((e) => (
                <p key={e.s.id}>
                  {e.s.prescription.title} ·{" "}
                  {e.sync === "pending" ? "Waiting to sync" : e.error}
                </p>
              ))}
              {issues
                .filter((e) => e.sync === "conflict")
                .map((e) => (
                  <Conflict
                    key={e.s.id}
                    c={c}
                    e={e}
                    reload={() => void reload(c)}
                  />
                ))}
              <button disabled={busy} onClick={() => void reload(c)}>
                Retry sync
              </button>
            </aside>
          )}
          {view === "Today" ? (
            <Daily
              key={journal.storage + today}
              {...journal}
              busy={busy}
              syncStatus={offline ? "On this device" : dailyStatus}
              review={() => V("Progress")}
              showPlan={() => {
                const future = plans
                  .filter(
                    (x) =>
                      x.weekStart > today &&
                      x.workouts.some((y) => y.type === "strength"),
                  )
                  .sort((a, b) => a.weekStart.localeCompare(b.weekStart))[0];
                select(
                  p?.workouts.some((w) => w.type === "strength")
                    ? today
                    : (future?.weekStart ?? today),
                );
                window.scrollTo(0, 0);
                V("Plan");
              }}
              open={(w) => {
                select(today);
                const e = matches(w);
                if (e) show(e);
                else {
                  setPreview(w);
                  window.scrollTo(0, 0);
                }
              }}
            />
          ) : view === "Plan" ? (
            <Calendar
              {...journal}
              selected={selected}
              select={select}
              plan={p}
              busy={busy}
              error={!!message}
              start={open}
              inspect={(w) => {
                const e = matches(w);
                if (e) show(e);
                else {
                  setPreview(w);
                  window.scrollTo(0, 0);
                }
              }}
            />
          ) : (
            <>
              <Review {...journal} />
              <h2>History</h2>
              {hist.length === 0 ? (
                <p>
                  {busy
                    ? "Checking workout history…"
                    : message
                      ? "History unavailable. Refresh from Settings."
                      : "Completed and partial workouts will appear here."}
                </p>
              ) : (
                hist.map((e) => (
                  <button
                    className="history"
                    key={e.s.id}
                    onClick={() => show(e)}
                  >
                    <strong>{e.s.prescription.title}</strong>
                    <small>
                      {e.s.actualDate} <StatusBadge status={e.s.status} />
                    </small>
                  </button>
                ))
              )}
            </>
          )}
          {entries
            .filter(
              (e) =>
                e.s.status === "active" &&
                (!p ||
                  e.s.isoWeek !== week ||
                  !p.workouts.some((w) => w.id === e.s.prescription.id)),
            )
            .map((e) => (
              <button key={e.s.id} onClick={() => show(e)}>
                Resume {e.s.prescription.title}
              </button>
            ))}
          {updateReady && (
            <footer>
              <button
                className="primary"
                disabled={busy || saving}
                onClick={() => window.location.reload()}
              >
                Reload app
              </button>
              <small role="status">
                A new version of Training Log is ready.
              </small>
            </footer>
          )}
        </>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
