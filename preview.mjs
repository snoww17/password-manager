import http from "node:http";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {fileURLToPath} from "node:url";
import {makeHandler} from "./handler.mjs";
import {assets} from "./assets.mjs";
const database = new DatabaseSync(process.env.INQUIRY_DB || fileURLToPath(new URL("./inquiries.sqlite",import.meta.url)));
if (!database.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='inquiries'").get()) {
  database.exec(readFileSync(new URL("./drizzle/0000_inquiries.sql",import.meta.url),"utf8"));
}
const DB = {prepare(sql) { const stmt=database.prepare(sql); return {bind(...values) {
  return {run:()=>({meta:{changes:stmt.run(...values).changes}}),first:()=>stmt.get(...values)};
}}; }};
const handle = makeHandler(assets);
const port = Number(process.env.PORT || 4197);
const host = process.env.HOST || "127.0.0.1";
const vaultApi = process.env.VAULT_API ? new URL(process.env.VAULT_API) : null;

function serveVault(req, res, url) {
  if (url.pathname === "/vault") {
    res.writeHead(308, {Location: "/vault/" + url.search});
    res.end();
    return;
  }
  const headers = {};
  for (const key of ["authorization", "accept", "content-type", "content-length"]) {
    if (req.headers[key]) headers[key] = req.headers[key];
  }
  const upstream = http.request({
    hostname: vaultApi.hostname, port: vaultApi.port || 80, method: req.method,
    path: url.pathname.slice("/vault".length) + url.search, headers,
  }, response => {
    res.writeHead(response.statusCode, response.headers);
    response.on("error", () => res.destroy());
    response.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}

http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url, "http://" + (req.headers.host || "127.0.0.1:" + port));
    if (vaultApi && (url.pathname === "/vault" || url.pathname.startsWith("/vault/"))) {
      serveVault(req, res, url);
      return;
    }
    const init = {method:req.method, headers:req.headers};
    if (!["GET","HEAD"].includes(req.method)) { init.body=req; init.duplex="half"; }
    const response = await handle(new Request(url,init),{DB});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch { res.writeHead(500); res.end(); }
}).listen(port,host,()=>console.log("http://"+host+":"+port+"/"));
