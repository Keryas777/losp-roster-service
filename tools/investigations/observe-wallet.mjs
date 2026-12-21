import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const currencies = new Set(["SC", "HC"]);
const idKeys = ["id", "itemId", "resourceId", "currencyId", "type"];
const amountKeys = ["balance", "amount", "quantity", "value", "total"];
const fields = new Set([
  ...idKeys, ...amountKeys, "item", "resource", "currency", "data", "items",
  "balances", "currencies", "resources", "wallet", "inventory", "player",
  "playerData", "playerState", "profile", "rewards", "reward", "cost",
  "costs", "price", "prices", "allOf", "oneOf", "chanceOf", "sourceResource",
  "targetResource", "SC", "HC"
]);
const context = /reward|cost|price|offer|conversion/i;
const forbidden = /(?:^|\/)(?:auth|oauth\w*|login|token\w*|identity|session|consents?)(?:\/|$)/i;
const routeParts = new Set([
  "api", "game", "player", "v1", "v2", "profile", "inventory", "wallet",
  "balance", "balances", "currency", "currencies", "resource", "resources",
  "store", "shop", "offers", "state", "data", "account", "economy", "init",
  "load", "bootstrap", "sync", "get", "user", "playerdata", "playerstate"
]);

export function safeRoute(input) {
  let u;
  try { u = new URL(input); } catch { return null; }
  if (!["https:", "wss:"].includes(u.protocol)) return null;
  if (!/(^|\.)marvelstrikeforce\.com$/i.test(u.hostname)) return null;
  if (forbidden.test(u.pathname)) return null;
  const parts = u.pathname.split("/").filter(Boolean).map(p =>
    routeParts.has(p.toLowerCase()) ? p : ":segment");
  return u.origin + "/" + parts.join("/");
}

export function candidates(root) {
  const found = [];
  let visited = 0;
  function walk(x, path, depth) {
    if (depth > 32 || ++visited > 100000 || x === null || typeof x !== "object") return;
    if (Array.isArray(x)) {
      for (const v of x) walk(v, path + "[]", depth + 1);
      return;
    }
    const add = (id, amount, at, idPath = null) => {
      if (currencies.has(id) && Number.isSafeInteger(amount) && amount >= 0)
        found.push({currency:id, amount, path:at, idPath, context:context.test(at) ? "cost_or_reward_possible" : "unverified"});
    };
    for (const idKey of idKeys) {
      const id = x[idKey];
      if (!currencies.has(id)) continue;
      for (const amountKey of amountKeys)
        if (Object.hasOwn(x, amountKey)) add(id, x[amountKey], path + "." + amountKey);
    }
    for (const parent of ["item", "resource", "currency"]) {
      const id = x[parent]?.id;
      if (!currencies.has(id)) continue;
      for (const amountKey of amountKeys)
        if (Object.hasOwn(x, amountKey)) add(id, x[amountKey], path + "." + amountKey, path + "." + parent + ".id");
    }
    for (const id of currencies) if (Object.hasOwn(x, id)) add(id, x[id], path + "." + id);
    for (const [k,v] of Object.entries(x))
      walk(v, path + "." + (fields.has(k) ? k : "[field]"), depth + 1);
  }
  walk(root, "$", 0);
  return found.slice(0, 100);
}

async function main() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({channel:"chrome", headless:false});
  const context = await browser.newContext();
  const page = await context.newPage();
  let examined = 0, skipped = 0, frames = 0;
  const maxBytes = 4 * 1024 * 1024;
  function inspect(raw, route, transport) {
    try {
      const result = candidates(JSON.parse(raw));
      if (result.length) process.stdout.write(JSON.stringify({transport, route, candidates:result}) + "\n");
    } catch { /* Non-JSON payloads are not interpreted. */ }
  }
  page.on("response", async response => {
    const route = safeRoute(response.url());
    if (!route || response.status() < 200 || response.status() >= 300) return;
    const h = response.headers();
    const length = Number(h["content-length"]);
    if (!/application\/(?:[\w.+-]*\+)?json/i.test(h["content-type"] ?? "") ||
        !Number.isSafeInteger(length) || length <= 0 || length > maxBytes) { skipped++; return; }
    try {
      const body = await response.body();
      if (body.length > maxBytes) { skipped++; return; }
      examined++;
      inspect(body.toString("utf8"), route, "http");
    } catch { skipped++; }
  });
  page.on("websocket", ws => {
    const route = safeRoute(ws.url());
    if (!route) return;
    ws.on("framereceived", frame => {
      if (typeof frame.payload !== "string" || frame.payload.length > maxBytes) { skipped++; return; }
      frames++;
      inspect(frame.payload, route, "websocket");
    });
  });
  try {
    await page.goto("https://marvelstrikeforce.com/", {waitUntil:"domcontentloaded"});
    process.stdout.write("Connectez-vous manuellement au site officiel, puis ouvrez les écrans en lecture seule. Entrée termine l’observation.\n");
    const rl = createInterface({input:process.stdin, output:process.stdout});
    await new Promise(resolve => { rl.once("line", resolve); browser.once("disconnected", resolve); });
    rl.close();
  } finally {
    await browser.close().catch(() => {});
    process.stdout.write(JSON.stringify({jsonResponsesExamined:examined, textFramesExamined:frames, skipped}) + "\n");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(() => { process.stderr.write("Observation impossible. Vérifiez Chrome et Playwright.\n"); process.exitCode = 1; });
