import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import worker from "./src/worker.mjs";
const db = new DatabaseSync("local.sqlite");
db.exec(await readFile("schema.sql", "utf8"));
const DB = {
  prepare(sql) {
    return {
      bind(...args) {
        return {
          async run() {
            return {
              meta: { changes: Number(db.prepare(sql).run(...args).changes) },
            };
          },
          async first() {
            return db.prepare(sql).get(...args);
          },
        };
      },
      async first() {
        return db.prepare(sql).get();
      },
    };
  },
};
const env = {
  DB,
  SESSION_SECRET: "local-demo-only-session-secret-do-not-deploy",
  ADMIN_PASSWORD: "local-admin-demo-password",
  CRICAPI_KEY: process.env.CRICAPI_KEY,
  ASSETS: {
    async fetch(r) {
      let p = new URL(r.url).pathname;
      if (p === "/") p = "/index.html";
      if (p === "/_headers") return new Response("Not found", { status: 404 });
      let file = resolve("public", "." + p);
      if (!file.startsWith(resolve("public") + "/"))
        return new Response("Not found", { status: 404 });
      try {
        return new Response(await readFile(file), {
          headers: {
            "Content-Type":
              {
                ".html": "text/html",
                ".js": "text/javascript",
                ".css": "text/css",
                ".json": "application/json",
              }[extname(file)] || "text/plain",
          },
        });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    },
  },
};
http
  .createServer(async (req, res) => {
    try {
      let chunks = [];
      for await (let c of req) chunks.push(c);
      let r = new Request("http://localhost:8787" + req.url, {
        method: req.method,
        headers: req.headers,
        ...(!["GET", "HEAD"].includes(req.method)
          ? { body: Buffer.concat(chunks) }
          : {}),
      });
      let out = await worker.fetch(r, env);
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch {
      res.writeHead(500);
      res.end("Error");
    }
  })
  .listen(8787, "127.0.0.1", () =>
    console.log(
      "Local test http://127.0.0.1:8787; admin: local-admin-demo-password; create team invitations from Admin",
    ),
  );
