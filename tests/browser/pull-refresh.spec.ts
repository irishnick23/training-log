import { expect, test } from "@playwright/test";

test.use({ hasTouch: true, serviceWorkers: "block" });

test("pull from the top refreshes Week and History only on release", async ({
  page,
}) => {
  let reads = 0;
  await page.route("https://api.github.com/**", async (route) => {
    const listing = route.request().url().includes("/git/trees/");
    if (listing) reads++;
    await route.fulfill({
      json: listing
        ? { tree: [] }
        : {
            private: true,
            default_branch: "main",
            permissions: { push: true },
          },
    });
  });
  await page.goto("./");
  await page.getByLabel("Fine-grained token").fill("github_pat_SIMULATION");
  await page.getByRole("button", { name: "Connect repository" }).click();
  const button = page.getByRole("button", { name: "Refresh from GitHub" });
  await expect(button).toBeEnabled();
  const gesture = async (type: string, y: number) => {
    await page.evaluate(
      ({ type, y }) => {
        const target = document.querySelector("main")!;
        const touches =
          type === "touchend" || type === "touchcancel"
            ? []
            : [{ identifier: 1, clientX: 100, clientY: y }];
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "touches", { value: touches });
        target.dispatchEvent(event);
      },
      { type, y },
    );
  };
  for (const tab of ["Plan", "Progress"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    const before = reads;
    await gesture("touchstart", 60);
    await gesture("touchmove", 95);
    await gesture("touchend", 95);
    await gesture("touchstart", 60);
    await gesture("touchmove", 170);
    await expect(page.getByText("Release to refresh")).toBeVisible();
    expect(reads).toBe(before);
    await gesture("touchend", 170);
    await expect.poll(() => reads).toBe(before + 1);
    await expect(button).toBeEnabled();
  }
});
