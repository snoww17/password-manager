function json(data, status) {
  return Response.json(data, {status, headers:{"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"}});
}
async function receiveInquiry(request, db) {
  const origin = request.headers.get("origin");
  if (origin && new URL(request.url).origin !== origin) return json({error:"origin"},403);
  const type = (request.headers.get("content-type") || "").split(";")[0];
  if (type !== "application/json" && type !== "application/x-www-form-urlencoded") return json({error:"format"},415);
  const limit = 16384;
  if (Number(request.headers.get("content-length")) > limit) return json({error:"size"},413);
  const reader = request.body?.getReader();
  if (!reader) return json({error:"empty"},400);
  const decoder = new TextDecoder();
  let bytes = 0, raw = "";
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > limit) { await reader.cancel(); return json({error:"size"},413); }
    raw += decoder.decode(value,{stream:true});
  }
  raw += decoder.decode();
  let data;
  try { data = type === "application/json" ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)); }
  catch { return json({error:"format"},400); }
  const email = typeof data?.email === "string" ? data.email.trim() : "";
  const message = typeof data?.message === "string" ? data.message.trim() : "";
  const id = type === "application/json" ? data?.id : crypto.randomUUID().replaceAll("-","");
  if (typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id) || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5 || message.length > 2000) return json({error:"invalid"},400);
  try {
    const inserted = await db.prepare("INSERT INTO inquiries(id,email,message) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,email,message).run();
    if (inserted.meta.changes === 0) {
      const match = await db.prepare("SELECT id FROM inquiries WHERE id = ? AND email = ? AND message = ?").bind(id,email,message).first();
      if (!match) return json({error:"conflict"},409);
    }
    if (type === "application/x-www-form-urlencoded") return new Response("Заявка получена.", {status:201,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
    return json({saved:true},201);
  } catch { return json({error:"storage"},503); }
}
export function makeHandler(assets) {
  return async function handle(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/inquiries") {
      if (request.method !== "POST") return new Response(null,{status:405,headers:{Allow:"POST"}});
      return receiveInquiry(request,env.DB);
    }
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
    if (path === "/demo" || path === "/classic") return Response.redirect(new URL(path + "/",request.url),308);
    const name = path.endsWith("/") ? path + "index.html" : path;
    const file = Object.hasOwn(assets,name) ? assets[name] : null;
    if (!file) return new Response("Страница не найдена",{status:404,headers:{"Content-Type":"text/plain; charset=utf-8"}});
    const headers = {"Content-Type":file.type, "X-Content-Type-Options":"nosniff","Referrer-Policy":"strict-origin-when-cross-origin"};
    return new Response(request.method === "HEAD" ? null : file.body,{headers});
  };
}
