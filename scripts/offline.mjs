import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const files = (await readdir("dist", { recursive: true, withFileTypes: true }))
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => (f.parentPath + "/" + f.name).replace(/^dist\//, ""))
  .sort();
const hash = createHash("sha256");
for (const f of files) hash.update(await readFile("dist/" + f));
const name = "training-log-" + hash.digest("hex").slice(0, 16);
await writeFile(
  "dist/sw.js",
  `
const cacheName=${JSON.stringify(name)};
const base=new URL('./',self.location.href);
const urls=${JSON.stringify(files)}.map(p=>new URL(p,base).href);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName);
 await cache.addAll(urls.map(url=>new Request(url,{cache:'reload'})));
 // Switch the next navigation to the complete release, even with an older tab open.
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('training-log-')&&key!==cacheName)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request;if(req.method!=='GET'||!req.url.startsWith(base.href))return;
 const key=req.mode==='navigate'?new URL('index.html',base).href:req.url;
 if(urls.includes(key))event.respondWith(caches.open(cacheName).then(async c=>(await c.match(key))||fetch(req)));
});`,
);
