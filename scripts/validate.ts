import { readFile } from "node:fs/promises";
import { readPlan } from "../src/contract.ts";
for (const path of process.argv.slice(2)) {
  const p = readPlan(JSON.parse(await readFile(path, "utf8")));
  if (!path.endsWith("/" + p.isoWeek + ".json"))
    throw Error("Filename must match ISO week.");
  console.log("Valid plan", p.isoWeek);
}
