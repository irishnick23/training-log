import { cached, checklistFile, empty, merge } from "./journal";
import {
  localDate,
  readSession,
  session,
  type Session,
  readPlan,
  type Plan,
} from "./contract";
export type Config = {
  owner: string;
  repo: string;
  token: string;
  branch: string;
};
export type Entry = {
  explicitlyStarted?: true;
  s: Session;
  rev: number;
  sha: string | null;
  sync: "local" | "pending" | "synced" | "failed" | "conflict";
  error?: string;
};
type Store = "config" | "plans" | "sessions";
const conn = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open("personal-training-log", 1);
  req.onupgradeneeded = () => {
    for (const name of ["config", "plans", "sessions"])
      req.result.createObjectStore(name);
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
function result<T>(req: IDBRequest<T>) {
  return new Promise<T>((ok, no) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
}
async function modify<T>(
  name: Store,
  key: string,
  update: (old: T | undefined) => T | undefined,
) {
  const db = await conn;
  return new Promise<void>((ok, no) => {
    const tx = db.transaction(name, "readwrite"),
      store = tx.objectStore(name),
      req = store.get(key);
    let fault: unknown;
    req.onsuccess = () => {
      try {
        const next = update(req.result);
        if (next === undefined) store.delete(key);
        else store.put(next, key);
      } catch (e) {
        fault = e;
        tx.abort();
      }
    };
    tx.oncomplete = () => ok();
    tx.onabort = () => no(fault || tx.error);
  });
}
export async function config() {
  return result<Config | undefined>(
    (await conn).transaction("config").objectStore("config").get("current"),
  );
}
export function configure(c?: Config) {
  return modify<Config>("config", "current", () => c);
}
const prefix = (c: Config) =>
  c.owner.toLowerCase() + "/" + c.repo.toLowerCase() + "/";
export async function items<T>(c: Config, name: Store): Promise<T[]> {
  const k = prefix(c);
  return result(
    (await conn)
      .transaction(name)
      .objectStore(name)
      .getAll(IDBKeyRange.bound(k, k + "\uffff")),
  );
}
async function api(c: Config, path: string, init: RequestInit = {}) {
  const url =
    "https://api.github.com/repos/" +
    encodeURIComponent(c.owner) +
    "/" +
    encodeURIComponent(c.repo) +
    path;
  const r = await fetch(url, {
    ...init,
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
    headers: {
      Authorization: "Bearer " + c.token,
      Accept: "application/vnd.github+json",
    },
  });
  if (r.status === 401)
    throw Error(
      "Credential expired or revoked. Replace your token in Settings → Repository settings.",
    );
  if (!r.ok)
    throw Object.assign(
      Error(
        "GitHub " +
          r.status +
          ". Check connectivity and repository permissions.",
      ),
      { status: r.status },
    );
  return r.json();
}
export async function validate(c: Config) {
  if (
    !/^[\w.-]+$/.test(c.repo) ||
    !/^[-\w]+$/.test(c.owner) ||
    !c.token.startsWith("github_pat_")
  )
    throw Error("Enter a repository owner, name and fine-grained token.");
  const meta = await api(c, "");
  if (!meta.private || !meta.permissions?.push)
    throw Error(
      "Choose a private repository with Contents read and write access.",
    );
  return { ...c, branch: meta.default_branch as string };
}
const bytes = (s: string) =>
  Array.from(new TextEncoder().encode(s), (x) => String.fromCharCode(x)).join(
    "",
  );
const unpack = (s: string) =>
  JSON.parse(
    new TextDecoder().decode(Uint8Array.from(atob(s), (x) => x.charCodeAt(0))),
  );
const pathFor = (s: Session) =>
  "workouts/" + s.isoWeek.slice(0, 4) + "/" + s.isoWeek + "/" + s.id + ".json";
const read = (c: Config, path: string) =>
  api(c, "/contents/" + path + "?ref=" + encodeURIComponent(c.branch));
export async function refresh(c: Config) {
  const tree = await api(
    c,
    "/git/trees/" + encodeURIComponent(c.branch) + "?recursive=1",
  );
  if (tree.truncated)
    throw Error("Repository listing incomplete. Cached data retained.");
  const errors: string[] = [];
  for (const { path, sha } of tree.tree as { path: string; sha: string }[]) {
    try {
      if (/^plans\/\d{4}-W\d\d\.json$/.test(path)) {
        const file = await read(c, path),
          p = readPlan(unpack(file.content));
        if (path !== "plans/" + p.isoWeek + ".json")
          throw Error("Week filename mismatch.");
        await modify<Plan>("plans", prefix(c) + p.isoWeek, () => p);
      } else if (/^workouts\/\d{4}\/\d{4}-W\d\d\/[\w-]+\.json$/.test(path)) {
        const key = prefix(c) + path.split("/").pop()!.slice(0, -5);
        const old: Entry | undefined = await result(
          (await conn).transaction("sessions").objectStore("sessions").get(key),
        );
        if (old?.sha === sha) continue;
        const file = await read(c, path),
          s = readSession(unpack(file.content));
        if (pathFor(s) !== path) throw Error("Session filename mismatch.");
        await modify<Entry>("sessions", key, (local) =>
          !local || local.sync === "synced"
            ? { s, sha: file.sha, sync: "synced", rev: (local?.rev || 0) + 1 }
            : local,
        );
      }
    } catch {
      errors.push(path);
    }
  }
  if (errors.length)
    throw Error(
      "Could not load " + errors.join(", ") + ". Last saved data retained.",
    );
}
export function save(c: Config, e: Entry, expected: number) {
  session.parse(e.s);
  return modify<Entry>("sessions", prefix(c) + e.s.id, (old) => {
    if ((old?.rev ?? 0) !== expected)
      throw Error("Session changed in another tab. Reopen it before editing.");
    return {
      ...e,
      sha: old?.sha ?? e.sha,
      rev: expected + 1,
      sync: e.s.status === "active" ? "local" : "pending",
      error: undefined,
    };
  });
}
export async function sync(c: Config) {
  await navigator.locks.request("workout-sync-" + prefix(c), async () => {
    for (const e of await items<Entry>(c, "sessions")) {
      if (e.sync !== "pending" && e.sync !== "failed") continue;
      const key = prefix(c) + e.s.id,
        path = pathFor(e.s);
      let sha = e.sha;
      let state: Entry["sync"] = "synced",
        error = "";
      try {
        let remote;
        try {
          remote = await read(c, path);
        } catch (err) {
          if ((err as { status: number }).status !== 404) throw err;
        }
        if (
          remote &&
          JSON.stringify(session.parse(unpack(remote.content))) ===
            JSON.stringify(session.parse(e.s))
        )
          sha = remote.sha;
        else if ((remote?.sha ?? null) !== e.sha) {
          state = "conflict";
          error = "Remote result changed. Local edits are retained.";
        } else {
          const r = await api(c, "/contents/" + path, {
            method: "PUT",
            body: JSON.stringify({
              message: "Save workout " + e.s.id,
              branch: c.branch,
              content: btoa(bytes(JSON.stringify(e.s, null, 2) + "\n")),
              ...(e.sha ? { sha: e.sha } : {}),
            }),
          });
          sha = r.content.sha;
        }
      } catch (err) {
        state = "failed";
        error =
          err instanceof Error
            ? err.message
            : "Sync failed. Retry when online.";
      }
      await modify<Entry>(
        "sessions",
        key,
        (old) =>
          old && {
            ...old,
            sha,
            sync: old.rev === e.rev ? state : old.sync,
            error,
          },
      );
    }
  });
}
export async function conflictDetails(c: Config, e: Entry) {
  const remote = await read(c, pathFor(e.s));
  const s = readSession(unpack(remote.content));
  if (s.id !== e.s.id) throw Error("Remote identity mismatch.");
  return { s, sha: String(remote.sha) };
}
export function resolveConflict(
  c: Config,
  e: Entry,
  remote: { s: Session; sha: string },
  keepLocal: boolean,
) {
  return modify<Entry>("sessions", prefix(c) + e.s.id, (old) => {
    if (old?.rev !== e.rev || old.sync !== "conflict")
      throw Error("Session changed. Review it again.");
    return {
      ...old,
      s: keepLocal ? old.s : remote.s,
      rev: old.rev + 1,
      sha: remote.sha,
      sync: keepLocal ? "pending" : "synced",
      error: undefined,
    };
  });
}

export function journalKey(c: Config) {
  return "daily/" + c.owner + "/" + c.repo;
}

export async function syncJournal(c: Config) {
  return navigator.locks.request("workout-sync-" + prefix(c), async () => {
    const key = journalKey(c),
      path = "daily/checklist.json";
    let file;
    try {
      file = await read(c, path);
    } catch (err) {
      if ((err as { status: number }).status !== 404) throw err;
    }
    let remote = empty;
    if (file) {
      try {
        remote = checklistFile.parse(unpack(file.content)).journal;
      } catch {
        throw Error(
          "Can’t read daily/checklist.json. Your local entries are safe.",
        );
      }
    }
    const today = localDate(new Date());
    const { base = empty, ...local } = cached(key, today);
    if (!file && JSON.stringify(base) !== JSON.stringify(empty))
      throw Error("Checklist missing from GitHub. Check repository access.");
    const journal = merge(base, local, remote);
    if (JSON.stringify(journal) !== JSON.stringify(remote)) {
      const payload = checklistFile.parse({
        version: 1,
        units: {
          weight: "lb",
          protein: "g",
          calories: "kcal",
          steps: "steps",
          water: "26 US fl oz bottles",
          sleep: "h",
        },
        journal,
      });
      await api(c, "/contents/" + path, {
        method: "PUT",
        body: JSON.stringify({
          message: "Update daily checklist",
          branch: c.branch,
          content: btoa(bytes(JSON.stringify(payload, null, 2) + "\n")),
          ...(file ? { sha: file.sha } : {}),
        }),
      });
    }
    // Preserve edits made while GitHub was acknowledging the write.
    const { base: _base, ...latest } = cached(key, today);
    const next = merge(local, latest, journal);
    const value = JSON.stringify({ ...next, base: journal });
    if (localStorage.getItem(key) !== value) localStorage.setItem(key, value);
    return JSON.stringify(next) === JSON.stringify(journal);
  });
}
