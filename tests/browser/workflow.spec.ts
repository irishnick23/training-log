import { test, expect, type Page } from "@playwright/test";
import fixture from "../fixtures/plan.json" with { type: "json" };
const planPath = "plans/2030-W01.json";
const settingsButton = (page: Page) =>
  page.getByRole("button", { name: "Settings", exact: true });
const doneButton = (page: Page) =>
  page.getByRole("button", { name: "Done", exact: true });
async function refreshSettings(page: Page, wait = true) {
  await settingsButton(page).click();
  const refresh = page.getByRole("button", { name: "Refresh from GitHub" });
  await refresh.click();
  if (wait) await expect(refresh).toBeEnabled();
  await doneButton(page).click();
}
async function connect(page: Page, address = "./") {
  const files = new Map([
    [
      planPath,
      {
        sha: "one",
        content: Buffer.from(JSON.stringify(fixture)).toString("base64"),
      },
    ],
  ]);
  const writes: string[] = [];
  let drop = true;
  let unauthorized = false;
  let barrier: Promise<void> | undefined;
  await page.exposeFunction(
    "mockContents",
    async (address: string, init: RequestInit) => {
      const url = new URL(address),
        path = url.pathname.split("/contents/")[1];
      let data: unknown,
        code = 200;
      if (url.pathname.includes("/git/trees/")) await barrier;
      if (unauthorized) return { code: 401, data: {} };
      if (url.pathname.includes("/git/trees/"))
        data = { tree: [...files].map(([path, f]) => ({ path, sha: f.sha })) };
      else if (!path)
        data = {
          private: true,
          default_branch: "main",
          permissions: { push: true },
        };
      else if (init.method === "PUT") {
        const body = JSON.parse(String(init.body));
        writes.push(path);
        const file = { sha: String(writes.length + 1), content: body.content };
        files.set(path, file);
        if (drop) {
          drop = false;
          return { lost: true };
        }
        data = { content: file };
      } else {
        data = files.get(path);
        if (!data) {
          code = 404;
          data = {};
        }
      }
      return { code, data };
    },
  );
  await page.addInitScript(() => {
    const original = window.fetch;
    window.fetch = async (input, init = {}) => {
      if (!String(input).startsWith("https://api.github.com/"))
        return original(input, init);
      if (!navigator.onLine) throw new TypeError("Offline");
      const res = await (
        window as unknown as {
          mockContents: (
            url: string,
            i: RequestInit,
          ) => Promise<{ lost?: boolean; code: number; data: unknown }>;
        }
      ).mockContents(String(input), init);
      if (res.lost) throw new TypeError("Response interrupted");
      return new Response(JSON.stringify(res.data), {
        status: res.code,
        headers: { "Content-Type": "application/json" },
      });
    };
  });
  await page.goto(address);
  await page.getByLabel("Fine-grained token").fill("github_pat_fixture");
  await page.getByRole("button", { name: "Connect repository" }).click();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: /Next workout ·/ }).click();
  return {
    files,
    writes,
    pauseRefresh: () => {
      let release!: () => void;
      barrier = new Promise<void>((ok) => {
        release = ok;
      });
      return release;
    },
    revoke: () => {
      unauthorized = true;
    },
  };
}
test("nonlinear lifting survives reopening and a lost acknowledgment", async ({
  page,
}) => {
  const repo = await connect(page);
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await page
    .getByRole("button", { name: "Log set", exact: true })
    .first()
    .click();
  await expect(page.getByText(/^Rest [0-2]:/)).toBeVisible();
  await page.getByRole("button", { name: "+1 min" }).click();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await page.getByRole("button", { name: /Fixture squat/ }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await expect(
    page.getByRole("button", { name: "Undo completion" }),
  ).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Resume Fixture lift" }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await expect(
    page.getByRole("button", { name: "Undo completion" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("button", { name: "Retry sync" }).click();
  await expect(page.getByRole("button", { name: "Retry sync" })).toHaveCount(0);
  expect(repo.writes).toHaveLength(1);
  const s = JSON.parse(
    Buffer.from(repo.files.get(repo.writes[0])!.content, "base64").toString(),
  );
  expect(s.status).toBe("partial");
  expect(s.sets.map((v: { reps: number | null }) => v.reps)).toEqual([
    null,
    null,
    4,
    null,
  ]);
  expect(s.prescription).toEqual(fixture.workouts[0]);
});
test("running actual times and one-action complex rounds", async ({ page }) => {
  const repo = await connect(page);
  await page.locator(".daybutton").filter({ hasText: "Fixture run" }).click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByText("Interval actuals").click();
  await page.getByLabel("Distance (mi)").fill("0.25");
  await page.getByRole("button", { name: "Log interval" }).click();
  await page.getByText("Time and notes").click();
  await page.getByLabel("Actual start").fill("2029-12-30T14:00");
  await page.getByLabel("Actual end").fill("2029-12-30T14:02");
  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("button", { name: "Retry sync" }).click();
  await expect(page.getByRole("button", { name: "Retry sync" })).toHaveCount(0);
  const run = JSON.parse(
    Buffer.from(repo.files.get(repo.writes[0])!.content, "base64").toString(),
  );
  expect(run.actualDate).toBe("2029-12-30");
  expect(Date.parse(run.endedAt) - Date.parse(run.startedAt)).toBe(120000);
  expect(run.intervals[0].paceSecPerMile).toBe(480);
  await page
    .locator(".daybutton")
    .filter({ hasText: "Fixture complex" })
    .click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByLabel("Bell weight (lb)").fill("18");
  await page.getByRole("button", { name: "Log round" }).click();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await expect.poll(() => repo.writes.length).toBe(2);
  const bell = JSON.parse(
    Buffer.from(repo.files.get(repo.writes[1])!.content, "base64").toString(),
  );
  expect(bell.status).toBe("complete");
  expect(bell.rounds[0].movements[0].reps).toBe(3);
  expect(bell.rounds[0].weightLb).toBe(18);
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Fixture complex/ }),
  ).toBeVisible();
});
import { spawn } from "node:child_process";
test("offline shell reopens a local active workout", async ({
  page,
  context,
}, info) => {
  const port = 14800 + info.workerIndex;
  const server = spawn(process.execPath, ["scripts/serve.mjs"], {
    env: { ...process.env, TEST_PORT: String(port) },
  });
  const address = "http://127.0.0.1:" + port + "/training-log/";
  try {
    await expect
      .poll(async () => {
        try {
          return (await fetch(address)).ok;
        } catch {
          return false;
        }
      })
      .toBe(true);
    await connect(page, address);
    await page.waitForFunction(() =>
      Boolean(navigator.serviceWorker.controller),
    );
    await page.getByRole("button", { name: "Start workout" }).click();
    await page.getByRole("button", { name: /Fixture squat/ }).click();
    await page
      .getByRole("button", { name: "Log set", exact: true })
      .first()
      .click();
    await expect(
      page.getByText("Saved on this device", { exact: true }),
    ).toBeVisible();
    server.kill();
    await expect
      .poll(async () => {
        try {
          await fetch(address);
          return false;
        } catch {
          return true;
        }
      })
      .toBe(true);
    await context.addInitScript(() =>
      Object.defineProperty(navigator, "onLine", { get: () => false }),
    );
    await page.reload();
    await expect(page.getByText(/Offline ·/)).toBeVisible();
    await page.screenshot({ path: info.outputPath("week-offline.png") });
    await page.getByRole("button", { name: "Progress", exact: true }).click();
    await page.screenshot({ path: info.outputPath("history-offline.png") });
    await page.getByRole("button", { name: "Resume Fixture lift" }).click();
    await page.screenshot({ path: info.outputPath("workout-offline.png") });
    await page.getByRole("button", { name: /Fixture squat/ }).click();
    await expect(
      page.getByRole("button", { name: "Undo completion" }),
    ).toHaveCount(1);
  } finally {
    server.kill();
  }
});
import AxeBuilder from "@axe-core/playwright";
test("mobile views, focusable controls and appearance", async ({
  page,
}, info) => {
  await connect(page);
  for (const width of [320, 390, 440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath("week-" + width + ".png"),
      fullPage: true,
    });
  }
  async function audit(name: string) {
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(audit.violations.map((v) => v.id)).toEqual([]);
    const small = await page
      .locator("button,input,summary,select,textarea")
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (n) =>
              n.getBoundingClientRect().width > 0 &&
              (n.getBoundingClientRect().width < 44 ||
                n.getBoundingClientRect().height < 44),
          )
          .map((n) => n.textContent),
      );
    expect(small).toEqual([]);
    await page.screenshot({
      path: info.outputPath(name + ".png"),
      fullPage: true,
    });
  }
  await audit("week");
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await audit("history-empty");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await audit("workout");
});
test("correcting history preserves a conflicting remote change", async ({
  page,
}) => {
  const repo = await connect(page);
  await page
    .locator(".daybutton")
    .filter({ hasText: "Fixture complex" })
    .click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "Log round" }).click();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("button", { name: "Retry sync" }).click();
  await expect(page.getByRole("button", { name: "Retry sync" })).toHaveCount(0);
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await page.getByRole("button", { name: /Fixture complex/ }).click();
  const path = repo.writes[0],
    remote = JSON.parse(
      Buffer.from(repo.files.get(path)!.content, "base64").toString(),
    );
  remote.notes = "Changed on GitHub";
  repo.files.set(path, {
    sha: "other",
    content: Buffer.from(JSON.stringify(remote)).toString("base64"),
  });
  await page.getByText("Time and notes").click();
  await page.getByLabel("Notes", { exact: true }).fill("Local correction");
  await page.getByRole("button", { name: "Save and close" }).click();
  await page.getByRole("button", { name: "Compare versions" }).click();
  await page.getByRole("button", { name: "Publish local version" }).click();
  await expect.poll(() => repo.writes.length).toBe(2);
  expect(repo.writes[1]).toBe(path);
  expect(
    JSON.parse(Buffer.from(repo.files.get(path)!.content, "base64").toString())
      .notes,
  ).toBe("Local correction");
});
test("a refreshed plan is visible and an invalid revision retains the readable plan", async ({
  page,
}) => {
  const repo = await connect(page);
  const revised = structuredClone(fixture);
  revised.workouts[0].title = "Revised lift";
  repo.files.set(planPath, {
    sha: "next",
    content: Buffer.from(JSON.stringify(revised)).toString("base64"),
  });
  await refreshSettings(page);
  await expect(
    page.getByRole("heading", { name: "Revised lift" }),
  ).toBeVisible();
  repo.files.set(planPath, { sha: "broken", content: "e30=" });
  await refreshSettings(page);
  await expect(page.getByRole("alert")).toContainText(
    "Last saved data retained",
  );
  await expect(
    page.getByRole("heading", { name: "Revised lift" }),
  ).toBeVisible();
  repo.revoke();
  await refreshSettings(page);
  await expect(page.getByRole("alert")).toContainText("Replace your token");
});
import { readPlan, start } from "../../src/contract";
test("previous performance follows exercise identity through a substitution", async ({
  page,
}, info) => {
  const repo = await connect(page);
  const p = readPlan(fixture),
    prior = start(p, p.workouts[0]);
  prior.id = "prior-session";
  prior.planId = "prior-week";
  prior.startedAt = "2020-01-02T12:00:00Z";
  prior.endedAt = "2020-01-02T12:10:00Z";
  prior.actualDate = "2020-01-02";
  prior.status = "partial";
  prior.updatedAt = prior.endedAt;
  Object.assign(prior.sets[2], { status: "done", weightLb: 7, reps: 5 });
  prior.executionOrder = [prior.sets[2].id];
  repo.files.set("workouts/2030/2030-W01/prior-session.json", {
    sha: "prior",
    content: Buffer.from(JSON.stringify(prior)).toString("base64"),
  });
  await refreshSettings(page);

  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await expect(
    page.getByText("Previous · 7 lb · 5 reps · Fixture press"),
  ).toBeVisible();
  await page.getByText("Change exercise", { exact: true }).click();
  await page
    .getByLabel("Substitute for remaining sets")
    .fill("Fixture alternate");
  await page.getByRole("button", { name: "Use substitute" }).click();
  await expect(page.getByText("Previous · No recorded set")).toBeVisible();
  await page.getByLabel("Weight (lb)").first().fill("8");
  await page.getByLabel("Reps", { exact: true }).first().fill("6");
  await page
    .getByRole("button", { name: "Log set", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "+ Warm-up" }).click();
  await page.getByRole("button", { name: "Skip remaining sets" }).click();
  await page.getByRole("button", { name: "Finish workout" }).click();
  await page.getByRole("button", { name: "Retry sync" }).click();
  await expect(page.getByRole("button", { name: "Retry sync" })).toHaveCount(0);
  const s = JSON.parse(
    Buffer.from(repo.files.get(repo.writes[0])!.content, "base64").toString(),
  );
  expect(s.prescription).toEqual(fixture.workouts[0]);
  expect(s.sets[2].exerciseId).not.toBe("press");
  expect(s.sets[2]).toMatchObject({
    name: "Fixture alternate",
    reps: 6,
    weightLb: 8,
    status: "done",
  });
  expect(s.sets[3].status).toBe("skipped");
  expect(s.sets.at(-1).kind).toBe("warmup");
  expect(s.status).toBe("partial");
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await page.screenshot({ path: info.outputPath("history-recorded.png") });
});
test("slow or unavailable GitHub leaves the local log usable", async ({
  page,
}, info) => {
  const repo = await connect(page);
  await page.getByRole("button", { name: "Previous month" }).click();
  const release = repo.pauseRefresh();
  await refreshSettings(page, false);
  await expect(page.getByText("Checking for a plan…")).toBeVisible();
  await page.screenshot({ path: info.outputPath("week-loading.png") });
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByText("Checking workout history…")).toBeVisible();
  await page.screenshot({ path: info.outputPath("history-loading.png") });
  repo.revoke();
  release();
  await expect(page.getByRole("alert")).toContainText("Replace your token");
  await page.screenshot({ path: info.outputPath("history-error.png") });
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Plan unavailable" }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("week-error.png") });
  await page.getByRole("button", { name: /Next workout ·/ }).click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await page
    .getByRole("button", { name: "Log set", exact: true })
    .first()
    .click();
  await expect(
    page.getByText("Saved on this device", { exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("workout-error.png") });
});
test("preview leaves no session and legacy accidental starts return to scheduled", async ({
  page,
}, info) => {
  const repo = await connect(page);
  const row = (title: string) =>
    page
      .locator(".daybutton")
      .filter({ hasText: title })
      .or(
        page
          .locator(".choice .daybutton")
          .and(page.getByRole("button", { name: new RegExp(title) })),
      );
  await row("Fixture lift").click();
  await expect(page.getByRole("heading", { name: "Exercises" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Finish workout" }),
  ).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("preview.png") });
  await page.getByRole("button", { name: "← Plan" }).click();
  await expect(row("Fixture lift")).toContainText("Preview");
  const p = readPlan(fixture);
  const old = p.workouts.map((w) => start(p, w));
  old[2].notes = "Keep these notes";
  await page.evaluate(async (sessions) => {
    const db = await new Promise<IDBDatabase>((ok, no) => {
      const req = indexedDB.open("personal-training-log", 1);
      req.onsuccess = () => ok(req.result);
      req.onerror = () => no(req.error);
    });
    const tx = db.transaction("sessions", "readwrite"),
      store = tx.objectStore("sessions");
    const count = await new Promise<number>((ok) => {
      const r = store.count();
      r.onsuccess = () => ok(r.result);
    });
    if (count !== 0) throw Error("Preview wrote a session");
    for (const s of sessions)
      store.put(
        { s, rev: s.notes ? 2 : 1, sha: null, sync: "local" },
        "irishnick23/training-data/" + s.id,
      );
    await new Promise<void>((ok, no) => {
      tx.oncomplete = () => ok();
      tx.onabort = () => no(tx.error);
    });
    db.close();
  }, old);
  await page.reload();
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await page.getByRole("button", { name: /Next workout ·/ }).click();
  await expect(row("Fixture lift")).toContainText("Preview");
  await expect(row("Fixture run")).toContainText("Scheduled");
  await expect(row("Fixture complex")).toContainText("In progress");
  await row("Fixture run").click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "← Plan" }).click();
  await expect(row("Fixture run")).toContainText("In progress");
  expect(repo.writes).toHaveLength(0);
});

test("daily log, targets, circuit and review survive reload", async ({
  page,
}, info) => {
  await connect(page);
  await page.clock.setFixedTime(new Date("2029-12-31T12:00:00"));
  await page.reload();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.getByText("Fixture lift", { exact: true })).toBeVisible();
  await button("High-protein breakfast").click();
  await page.getByLabel("Weight", { exact: true }).fill("172.5");
  await settingsButton(page).click();
  await page.getByLabel("Target · Protein", { exact: true }).fill("135");
  await doneButton(page).click();
  await page.getByLabel("Protein", { exact: true }).fill("140");
  for (const width of [320, 390, 440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await page.screenshot({
      path: info.outputPath("today-" + width + ".png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
  await button("Busy day").click();
  for (let i = 1; i <= 4; i++) await button("Finish round " + i).click();
  await page.reload();
  await expect(page.getByText("Circuit complete")).toBeVisible();
  await page.screenshot({ path: info.outputPath("busy.png"), fullPage: true });
  await button("Busy day").click();
  await expect(page.getByLabel("Weight", { exact: true })).toHaveValue("172.5");
  await button("Progress").click();
  await expect(page.getByText("172.5 lb")).toBeVisible();
  await page.screenshot({
    path: info.outputPath("review.png"),
    fullPage: true,
  });
});

test("bottom tabs stay visible and clear the last action", async ({
  page,
}, info) => {
  await connect(page);
  const bar = page.getByRole("navigation", { name: "Main" });
  for (const [width, name] of [
    [320, "Today"],
    [390, "Progress"],
    [440, "Plan"],
  ] as const) {
    await page.setViewportSize({ width, height: 680 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    const tab = bar.getByRole("button", { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const box = (await bar.boundingBox())!;
    expect(box.y + box.height).toBe(668);
    expect(box.x).toBeGreaterThanOrEqual(14);
    expect(box.height).toBe(66);
    const last = (await page.locator("main > :last-child").boundingBox())!;
    expect(last.y + last.height).toBeLessThanOrEqual(box.y);
    await page.screenshot({ path: info.outputPath(name + ".png") });
  }
  await page.getByRole("button", { name: /Next workout ·/ }).click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await expect(bar).toHaveCount(0);
});

test("settings groups targets, repository and refresh", async ({
  page,
}, info) => {
  await connect(page);
  for (const [width, tab] of [
    [320, "Today"],
    [390, "Plan"],
    [440, "Progress"],
  ] as const) {
    await page.setViewportSize({ width, height: 760 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    const root = page.getByRole("button", { name: tab, exact: true });
    await root.click();
    await expect(page.getByText("Daily targets")).toHaveCount(0);
    await expect(page.getByText("Refresh from GitHub")).toHaveCount(0);
    await settingsButton(page).click();
    await expect(
      page.getByRole("heading", { name: "Daily targets" }),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath("settings-" + width + ".png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width === 320) {
      const audit = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(audit.violations.map((v) => v.id)).toEqual([]);
      await page.getByRole("button", { name: /Repository settings/ }).click();
      await expect(page.getByLabel("Fine-grained token")).toHaveValue("");
      await page.getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("button", { name: "Refresh from GitHub" }).click();
      await expect(page.getByText("Refresh complete")).toBeVisible();
    }
    await doneButton(page).click();
    await expect(root).toHaveAttribute("aria-current", "page");
  }
});

test("floating controls adapt to contrast and motion preferences", async ({
  page,
}, info) => {
  await connect(page);
  const nav = page.getByRole("navigation");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.evaluate(() => window.scrollTo(0, 64));
    await page.screenshot({
      path: info.outputPath("glass-" + colorScheme + ".png"),
    });
    await expect(nav.getByRole("button", { name: "Plan" })).toHaveCSS(
      "transition-duration",
      "0s",
    );
  }
  await page.emulateMedia({ contrast: "more" });
  await expect(nav).toHaveCSS("background-image", "none");
  await page.screenshot({ path: info.outputPath("contrast.png") });
  await page.emulateMedia({ contrast: "no-preference", colorScheme: "light" });
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: /Fixture press/ }).click();
  await page
    .getByRole("button", { name: "Log set", exact: true })
    .first()
    .click();
  await page.evaluate(() => window.scrollTo(0, 350));
  await page.screenshot({ path: info.outputPath("rest-glass.png") });
});

test("calendar browses across years without starting sessions", async ({
  page,
}, info) => {
  const repo = await connect(page);
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(
    page.getByRole("heading", { name: "January 2030" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Tuesday, January 1, 2030/ }).click();
  await expect(
    page.getByRole("heading", { name: "Fixture run" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Fixture run · Preview/ }).click();
  await page.getByRole("button", { name: "← Plan" }).click();
  await expect(
    page.getByRole("button", { name: /Tuesday, January 1, 2030/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Monday, December 31, 2029/ }).click();
  await expect(
    page.getByRole("heading", { name: "Fixture lift" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Jump to today" }).click();
  await expect(page.locator('[aria-current="date"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(repo.writes).toHaveLength(0);
});

test("calendar groups full weeks and keeps rest and optional activities together", async ({
  page,
}, info) => {
  const repo = await connect(page);
  const [lift, run] = fixture.workouts;
  for (let i = 0; i < 5; i++) {
    const d = (n: number) =>
      new Date(Date.UTC(2029, 11, 31 + 7 * i + n)).toISOString().slice(0, 10);
    const isoWeek = "2030-W0" + (i + 1);
    const workouts = [
      "Upper body",
      "Easy run",
      "Lower body",
      "Rest",
      "Short run",
      "Full body",
      "Rest",
    ].map((title, j) => ({
      ...([1, 4].includes(j)
        ? run
        : [3, 6].includes(j)
          ? { type: "rest" }
          : lift),
      title,
      id: "day-" + j,
      scheduledDate: d(j),
    }));
    const p = readPlan({
      ...fixture,
      id: "sample-" + i,
      isoWeek,
      weekStart: d(0),
      weekEnd: d(6),
      workouts: [
        ...workouts,
        {
          ...run,
          id: "optional-bike",
          scheduledDate: d(6),
          title: "Optional session",
        },
      ],
    });
    repo.files.set("plans/" + isoWeek + ".json", {
      sha: "month" + i,
      content: Buffer.from(JSON.stringify(p)).toString("base64"),
    });
  }
  await refreshSettings(page);
  await page.getByRole("button", { name: "Next month" }).click();
  await page.getByRole("button", { name: /Monday, January 14, 2030/ }).click();
  await expect(page.getByText("0/5 logged")).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 810 });
    await page.emulateMedia({ colorScheme: width === 390 ? "light" : "dark" });
    await page.screenshot({
      path: info.outputPath("calendar-" + width + ".png"),
    });
    expect(
      await page
        .locator(".monthGrid button")
        .evaluateAll((nodes) =>
          nodes.every(
            (n) =>
              n.getBoundingClientRect().width >= 44 &&
              n.getBoundingClientRect().height >= 44,
          ),
        ),
    ).toBe(true);
  }
  await page.getByRole("button", { name: /Sunday, January 20, 2030/ }).click();
  await expect(
    page.getByRole("heading", { name: "Rest", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".optional")).toContainText("Optional session");
  await expect(page.getByText("0/5 logged")).toBeVisible();
  expect(repo.writes).toHaveLength(0);
});

test("Today respects short workouts and named rest days", async ({
  page,
}, info) => {
  const repo = await connect(page);
  const p = readPlan(fixture);
  p.workouts[0].title = "Strength · 20 min";
  p.workouts.push({
    type: "rest",
    id: "break",
    title: "Planned break",
    note: "No workout scheduled.",
    scheduledDate: "2030-01-06",
  });
  repo.files.set(planPath, {
    sha: "short",
    content: Buffer.from(JSON.stringify(p)).toString("base64"),
  });
  await refreshSettings(page);
  await page.clock.setFixedTime(new Date("2029-12-31T12:00:00"));
  await page.reload();
  await expect(page.getByText("2 exercises · 4 sets")).toBeVisible();
  await expect(page.getByText(/About 40 min/)).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 710 });
  await page.screenshot({ path: info.outputPath("short.png") });
  await page.clock.setFixedTime(new Date("2030-01-06T12:00:00"));
  await page.reload();
  await expect(page.getByText("Planned break")).toBeVisible();
  await page.getByRole("button", { name: "Busy day" }).click();
  await expect(page.getByText("No workout scheduled.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Finish round/ })).toHaveCount(
    0,
  );
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.screenshot({ path: info.outputPath("break.png") });
});

test("three full bottles meet the daily goal in Today, Settings and Progress", async ({
  page,
}, info) => {
  await connect(page);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Today").click();
  await page.setViewportSize({ width: 320, height: 730 });
  await expect(page.getByText("0 of 3 bottles")).toBeVisible();
  await expect(button("Remove one bottle")).toBeDisabled();
  for (let i = 0; i < 3; i++) await button("Add one bottle").click();
  await expect(page.getByText("3 of 3 bottles")).toBeVisible();
  await page
    .locator(".waterLog")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("bottles.png") });
  await expect(page.getByLabel("Water (bottles)", { exact: true })).toHaveValue(
    "3",
  );
  await expect(page.locator(".metric.met .waterLog")).toHaveCount(1);
  await page.reload();
  await button("Remove one bottle").click();
  await expect(page.getByText("2 of 3 bottles")).toBeVisible();
  await expect(page.locator(".metric.met .waterLog")).toHaveCount(0);
  await button("Add one bottle").click();
  await page.reload();
  await expect(page.getByText("3 of 3 bottles")).toBeVisible();
  await settingsButton(page).click();
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await expect(page.getByLabel("Target · Water (bottles)")).toHaveValue("3");
  await page.screenshot({ path: info.outputPath("goal.png"), fullPage: true });
  await doneButton(page).click();
  await button("Busy day").click();
  await expect(page.getByText("3 of 3 bottles")).toBeVisible();
  await button("Add one bottle").click();
  await expect(page.getByText("4 of 3 bottles")).toBeVisible();
  await button("Remove one bottle").click();
  await page
    .locator(".waterLog")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("dark-stepper.png") });
  await button("Progress").click();
  await expect(page.getByText("3 bottles", { exact: true })).toBeVisible();
});
test("old water totals convert once and saved targets reset only on upgrade", async ({
  page,
}) => {
  await connect(page);
  await page.clock.setFixedTime(new Date("2030-01-01T12:00:00"));
  await page.evaluate(() =>
    localStorage.setItem(
      "daily/irishnick23/training-data",
      JSON.stringify({
        targets: { water: 2.8, protein: 133 },
        days: {
          "2029-12-31": { water: 2.5, goals: { water: 2.5 } },
          "2030-01-01": { water: 26 * 0.0295735295625, goals: { water: 2.8 } },
        },
      }),
    ),
  );
  await page.reload();
  await expect(page.getByText("1 of 3 bottles")).toBeVisible();
  await settingsButton(page).click();
  await expect(page.getByLabel("Target · Protein")).toHaveValue("133");
  await page.getByLabel("Target · Water (bottles)").fill("4");
  await doneButton(page).click();
  await page.getByLabel("Water (bottles)", { exact: true }).fill("1.5");
  await page.reload();
  await expect(page.getByText("1.5 of 4 bottles")).toBeVisible();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByText("2.38 bottles")).toBeVisible();
});

test("daily sync migrates, retries a lost acknowledgment, merges offline edits and restores", async ({
  page,
}, info) => {
  const repo = await connect(page);
  const path = "daily/checklist.json";
  const read = () =>
    JSON.parse(Buffer.from(repo.files.get(path)!.content, "base64").toString());
  await page.clock.setFixedTime(new Date("2030-01-01T12:00:00"));
  await page.evaluate(() =>
    localStorage.setItem(
      "daily/irishnick23/training-data",
      JSON.stringify({
        waterUnit: "bottles",
        targets: { protein: 135 },
        days: {
          "2029-12-31": { steps: 9400 },
          "2030-01-01": { water: 1, weight: 170, goals: { protein: 135 } },
        },
      }),
    ),
  );
  await page.reload();
  const retry = page.getByRole("button", { name: "Retry checklist sync" });
  await expect(retry).toBeEnabled();
  await page.setViewportSize({ width: 320, height: 730 });
  await page.screenshot({ path: info.outputPath("retry.png") });
  await retry.click();
  await expect(page.getByText("Synced to GitHub")).toBeVisible();
  expect(repo.writes).toEqual([path]);
  const remote = read();
  expect(remote.journal.days["2029-12-31"].steps).toBe(9400);
  expect(remote.journal.targets.protein).toBe(135);
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Add one bottle" }).click();
  await page.getByLabel("Weight", { exact: true }).fill("");
  await page.getByRole("button", { name: "High-protein breakfast" }).click();
  remote.journal.days["2030-01-01"].steps = 8000;
  repo.files.set(path, {
    sha: "other",
    content: Buffer.from(JSON.stringify(remote)).toString("base64"),
  });
  await page.context().setOffline(false);
  await expect.poll(() => repo.writes.length).toBe(2);
  const day = read().journal.days["2030-01-01"];
  expect(day).toMatchObject({ steps: 8000, water: 2, breakfast: true });
  expect(day.weight).toBeUndefined();
  await expect(page.getByText("Synced to GitHub")).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByText("2 of 3 bottles")).toBeVisible();
  await expect(page.getByLabel("Steps", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Add one bottle" }).click();
  await expect.poll(() => read().journal.days["2030-01-01"].water).toBe(3);
  await expect(page.getByText("Synced to GitHub")).toBeVisible();
  await page.locator(".waterLog").scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath("synced.png") });
  expect(read().journal.days["2030-01-01"].steps).toBe(8000);
  repo.files.set(path, { sha: "malformed", content: "e30=" });
  await refreshSettings(page);
  await expect(page.getByRole("alert")).toContainText(
    "Can’t read daily/checklist.json",
  );
  await expect(page.getByText("3 of 3 bottles")).toBeVisible();
  expect(repo.writes).toEqual([path, path, path]);
});

test("manual checklist excludes Health metrics and checks calories only in range", async ({
  page,
}, info) => {
  await connect(page);
  await page.clock.setFixedTime(new Date("2029-12-31T12:00:00"));
  await page.reload();
  await page.setViewportSize({ width: 320, height: 740 });
  await settingsButton(page).click();
  await expect(page.getByLabel(/Target · (Steps|Sleep)/)).toHaveCount(0);
  await page.getByLabel("Target · Calories").fill("1700");
  await doneButton(page).click();
  const progress = page.getByRole("progressbar", { name: "Daily checklist" });
  await expect(progress).toHaveAttribute("max", "6");
  await expect(page.getByLabel(/^(Sleep|Steps)$/)).toHaveCount(0);
  const calories = page.getByLabel("Calories", { exact: true });
  const check = page.locator(".metric.met").filter({ has: calories });
  await calories.fill("690");
  await expect(check).toHaveCount(0);
  await expect(page.getByText(/710 kcal to range/)).toBeVisible();
  await expect(page.locator(".calRing")).toHaveCount(1);
  await calories.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: info.outputPath("partial.png") });
  await calories.fill("1399");
  await expect(check).toHaveCount(0);
  await calories.fill("1400");
  await expect(check).toHaveCount(1);
  await expect(page.getByText(/In range/)).toBeVisible();
  await calories.fill("1700");
  await expect(check).toHaveCount(1);
  await expect(progress).toHaveAttribute("value", "1");
  await calories.fill("1701");
  await expect(check).toHaveCount(0);
  await expect(page.locator(".metric.excess")).toHaveCount(1);
  await expect(progress).toHaveAttribute("value", "0");
  await calories.fill("1800");
  await expect(page.getByText(/100 kcal over/)).toBeVisible();
  await page.screenshot({ path: info.outputPath("over.png") });
  await calories.fill("690");
  await expect(progress).toHaveAttribute("value", "0");
  await page.getByRole("button", { name: "Busy day" }).click();
  await expect(progress).toHaveAttribute("max", "3");
});

test("weekly charts use saved targets and omit missing days", async ({
  page,
}, info) => {
  await connect(page);
  await page.clock.setFixedTime(new Date("2030-01-06T12:00:00"));
  await page.evaluate(() => {
    const targets = { protein: 140, water: 3, calories: 1700 };
    const days = Object.fromEntries(
      [
        "2029-12-31",
        "2030-01-01",
        "2030-01-02",
        "2030-01-04",
        "2030-01-05",
        "2030-01-06",
      ].map((date, i) => [
        date,
        {
          goals: targets,
          calories: [1460, 1701, 1400, 1700, 1399, 690][i],
          weight: [173.6, 172, 172.4, 171, 171.8, 171.6][i],
          protein: [140, 160, 112, 152, 137, 65][i],
          water: [3, 3, 2, 4, 3, 1][i],
        },
      ]),
    );
    localStorage.setItem(
      "daily/irishnick23/training-data",
      JSON.stringify({
        waterUnit: "bottles",
        targets,
        days: { ...days, "2029-12-25": { weight: 173 } },
      }),
    );
  });
  await page.reload();
  await page.getByRole("button", { name: "Retry checklist sync" }).click();
  await expect(page.getByText("Synced to GitHub")).toBeVisible();
  await page.getByRole("button", { name: "Progress", exact: true }).click();
  await expect(page.getByText("3/6 in range")).toBeVisible();
  await expect(page.getByText("172.1 lb", { exact: true })).toBeVisible();
  await expect(page.locator(".plot line")).toHaveCount(4);
  await expect(page.locator(".column.excess")).toHaveCount(1);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.emulateMedia({
      colorScheme: width === 390 ? "dark" : "light",
      reducedMotion: "reduce",
    });
    await page.screenshot({
      path: info.outputPath("week" + width + ".png"),
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  const audit = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(audit.violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Earlier review" }).click();
  await expect(page.getByText("173 lb", { exact: true })).toBeVisible();
  await expect(page.getByText("No entries")).toHaveCount(3);
  await page.getByRole("button", { name: "Later review" }).click();
  await expect(page.getByText("3/6 in range")).toBeVisible();
});
