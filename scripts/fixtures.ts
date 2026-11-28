import { mkdir, writeFile, readFile } from "node:fs/promises";
import { readPlan, start, readSession } from "../src/contract.ts";
const dir = process.argv[2],
  p = readPlan(JSON.parse(await readFile("tests/fixtures/plan.json", "utf8")));
await mkdir(dir, { recursive: true });
await writeFile(dir + "/2030-W01.json", JSON.stringify(p, null, 2) + "\n");
for (const w of p.workouts) {
  const s = start(p, w);
  s.id = "example-" + w.id;
  s.startedAt = w.scheduledDate + "T12:00:00Z";
  s.actualDate = w.scheduledDate;
  s.endedAt = w.scheduledDate + "T12:02:00Z";
  s.updatedAt = s.endedAt;
  if (w.type === "strength") {
    s.sets[0].status = "done";
    s.sets[0].reps = 3;
    s.sets[0].weightLb = 10;
    s.executionOrder = [s.sets[0].id];
    s.status = "partial";
  }
  if (w.type === "complex") {
    s.rounds[0].status = "done";
    s.rounds[0].movements[0].reps = 3;
    s.executionOrder = ["round-1"];
    s.status = "complete";
  }
  if (w.type === "run") {
    Object.assign(s.intervals[0], {
      status: "done",
      seconds: 120,
      distanceMiles: 0.25,
      paceSecPerMile: 480,
    });
    s.executionOrder = [s.intervals[0].id];
    s.status = "complete";
  }
  await writeFile(
    dir + "/" + s.id + ".json",
    JSON.stringify(readSession(s), null, 2) + "\n",
  );
}
