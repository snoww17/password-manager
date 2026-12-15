import {readFileSync, readdirSync} from "node:fs";
import {extname} from "node:path";

const publicRoot = new URL("./docs/", import.meta.url);
const mime = {
  ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8",
  ".js":"text/javascript; charset=utf-8", ".json":"application/json", ".webp":"image/webp",
  ".woff2":"font/woff2", ".svg":"image/svg+xml"
};
const entries = [];
for (const prefix of ["","demo/","classic/"]) {
  for (const file of readdirSync(new URL(prefix,publicRoot),{withFileTypes:true})) {
    const type = mime[extname(file.name)];
    if (!file.isFile() || !type || file.name.startsWith(".")) continue;
    const name = prefix+file.name;
    let body = readFileSync(new URL(name,publicRoot));
    if (name === "index.html") {
      const edition = process.env.VAULT_API ? "full" : "local";
      body = Buffer.from(body.toString("utf8").replace('data-edition="pages"', 'data-edition="' + edition + '"'));
    }
    entries.push(["/"+name,{type,body}]);
  }
}
export const assets = Object.fromEntries(entries);
