import { useState } from "react";
import type { Session } from "./contract";
import {
  conflictDetails,
  resolveConflict,
  type Config,
  type Entry,
} from "./storage";
export function Conflict({
  c,
  e,
  reload,
}: {
  c: Config;
  e: Entry;
  reload: () => void;
}) {
  const [remote, R] = useState<{ s: Session; sha: string }>(),
    [error, E] = useState("");
  async function choose(local: boolean) {
    if (remote)
      try {
        await resolveConflict(c, e, remote, local);
        reload();
      } catch (err) {
        E((err as Error).message);
      }
  }
  return (
    <div>
      <button
        onClick={async () => {
          try {
            R(await conflictDetails(c, e));
          } catch (err) {
            E((err as Error).message);
          }
        }}
      >
        Compare versions
      </button>
      {remote && (
        <>
          <details>
            <summary>Local result</summary>
            <pre>{JSON.stringify(e.s, null, 2)}</pre>
          </details>
          <details>
            <summary>GitHub result</summary>
            <pre>{JSON.stringify(remote.s, null, 2)}</pre>
          </details>
          <button onClick={() => choose(true)}>Publish local version</button>
          <button onClick={() => choose(false)}>Use GitHub version</button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
