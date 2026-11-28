const branch = "verification/browser-spike";
const root = "https://api.github.com/repos/irishnick23/training-data";
const planPath = "plans/2099-W01.json";
const status = document.querySelector("pre");
const button = document.querySelector("button");
const report = message => { status.textContent += message + "\n"; };

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function persist(db, result) {
  const tx = db.transaction("results", "readwrite");
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
  tx.objectStore("results").put(result);
  await done;
}

async function run(token) {
  if (!token.startsWith("github_pat_")) throw Error("Create a fine-grained token and retry.");
  async function api(path, options = {}) {
    const response = await fetch(root + path, {
      ...options, headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" },
      cache: "no-store", credentials: "omit", redirect: "error"
    });
    if (!response.ok && response.status !== 404) {
      throw Error("GitHub returned " + response.status + ". Check token expiry, repository selection and Contents permission.");
    }
    return response.status === 404 ? null : response.json();
  }
  const read = path => api("/contents/" + path + "?ref=" + encodeURIComponent(branch));
  const write = (path, data, sha) => api("/contents/" + path, { method: "PUT",
    body: JSON.stringify({branch, sha, message:"Synthetic browser verification", content:btoa(JSON.stringify(data,null,2))}) });
  const decode = file => JSON.parse(atob(file.content));
  if (!(await api(""))?.private) throw Error("Private repository unavailable. Check the selected repository.");
  const original = await read(planPath);
  if (!original) throw Error("Synthetic plan missing from the verification branch.");
  const plan = decode(original);
  if (plan.id !== "synthetic-week-2099-W01" || plan.workouts[0]?.exercises[0]?.sets[0]?.reps !== 1) throw Error("Unexpected test prescription.");
  report("Read the private test plan.");
  const open = indexedDB.open("training-browser-verification",1);
  open.onupgradeneeded = () => open.result.createObjectStore("results",{keyPath:"id"});
  const db = await requestResult(open);
  try {
    const id = "browser-fixture-session";
    const result = {id, planId:plan.id, workoutId:plan.workouts[0].id, actual:[{setId:"fixture-set",reps:1,weightLb:1,completed:true}]};
    await persist(db,result);
    const saved = await requestResult(db.transaction("results").objectStore("results").get(id));
    report("Committed synthetic performance to IndexedDB.");
    const path = "workouts/2099/2099-W01/" + id + ".json";
    async function reconcile() {
      const remote = await read(path);
      if (!remote) return write(path,saved);
      if (JSON.stringify(decode(remote)) !== JSON.stringify(saved)) throw Error("Conflict. Local result retained.");
      return remote;
    }
    await reconcile(); // Discard the acknowledgment, as if delivery to the local state machine failed.
    const first = await read(path);
    await reconcile();
    const second = await read(path);
    if (!first || first.sha !== second?.sha || JSON.stringify(decode(second)) !== JSON.stringify(saved)) throw Error("Remote reconciliation failed.");
    report("Retried the same session and verified the remote contents.");
    const revision = crypto.randomUUID();
    await write(planPath,{...plan,verificationRevision:revision},original.sha);
    if (decode(await read(planPath)).verificationRevision !== revision) throw Error("Updated plan was unavailable.");
    report("Retrieved the newly published plan in this open page. Check passed.");
  } finally { db.close(); }
}

document.querySelector("form").onsubmit = async event => {
  event.preventDefault();
  const field = document.querySelector("input");
  const token = field.value;
  field.value = "";
  button.disabled = true;
  status.textContent = "Checking private repository…\n";
  try { await run(token); } catch (error) { report(error.message); }
  finally { button.disabled = false; }
};
