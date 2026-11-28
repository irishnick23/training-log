import { writeFile, mkdir } from "node:fs/promises";
import { z } from "zod";
import { plan, session } from "../src/contract.ts";
const dir = process.argv[2] ?? "../training-data/schemas";
await mkdir(dir, { recursive: true });
for (const [name, schema] of [
  ["plan", plan],
  ["workout", session],
] as const)
  await writeFile(
    dir + "/" + name + ".schema.json",
    JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n",
  );
