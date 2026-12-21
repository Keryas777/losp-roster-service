#!/usr/bin/env python3
"""Local, opt-in MSF browser observation. No auth headers, cookies or raw bodies saved.
Requires Python Playwright and an installed Chrome. See the accompanying report.
Commands in the terminal: SC 123456, HC 123, ISO8-TIER-0-CURRENCY 123, quit.
Never enter passwords or sign-in codes in this terminal.
"""
import argparse
import asyncio
import datetime
import json
import re
import sys
import time
from urllib.parse import urlsplit

CURRENCY = re.compile(r"(?:SC|HC|ISO8-TIER-\d+(?:-[A-Z0-9]+)*-CURRENCY)\Z")
ID_KEYS = ("id", "itemId", "resourceId", "currencyId", "type", "name", "key")
AMOUNT_KEYS = ("amount", "quantity", "balance", "value", "total", "count", "Amount")
SAFE_KEYS = set(ID_KEYS + AMOUNT_KEYS + (
    "data", "result", "resources", "resource", "currencies", "currency",
    "balances", "balance", "status", "types", "player", "inventory", "items",
    "item", "wallet", "playerData", "resourcesStatus", "playerResources",
    "Resources", "Amount", "Name", "Types", "_Amount"))
SAFE_KEYS.update(("SC", "HC"))
SAFE_PATH = set("game v1 player resources fetch inventory status shop store offers currencies currency api data user profile progression events event".split())
AUTH_PATH = re.compile(r"auth|login|token|oauth|credential|password|signin|sign-in|session", re.I)

def currency(v):
    return isinstance(v, str) and CURRENCY.fullmatch(v) is not None

def amount(v):
    if type(v) is int and 0 <= v <= 2**63 - 1:
        return v
    if isinstance(v, str) and re.fullmatch(r"[0-9]{1,19}", v):
        n = int(v)
        return n if n <= 2**63 - 1 else None
    return None

def candidates(body):
    """Only explicit currency IDs paired with numeric amounts. Context can be a cost."""
    todo = [(body, "$", None, 0)]
    found, visits = [], 0
    while todo and visits < 300000:
        value, path, inherited, depth = todo.pop()
        visits += 1
        if depth > 30:
            continue
        if isinstance(value, dict):
            ids = {value[k] for k in ID_KEYS if currency(value.get(k))}
            ident = next(iter(ids)) if len(ids) == 1 else inherited if not ids else None
            if ident:
                for k in AMOUNT_KEYS + ("_Amount",):
                    n = amount(value.get(k))
                    if n is not None:
                        found.append({"id": ident, "amount": n, "field": path + "." + k})
            for k, v in value.items():
                if currency(k):
                    n = amount(v)
                    if n is not None:
                        found.append({"id": k, "amount": n, "field": path + "." + k})
                    child_id = k
                else:
                    child_id = None
                if isinstance(v, (dict, list)):
                    safe = k if k in SAFE_KEYS or currency(k) else "*"
                    todo.append((v, path + "." + safe, child_id, depth + 1))
        elif isinstance(value, list):
            for v in value:
                if isinstance(v, (dict, list)):
                    todo.append((v, path + "[]", None, depth + 1))
    return found[:100]

def safe_url(url):
    u = urlsplit(url)
    host = u.hostname or ""
    if not (host == "marvelstrikeforce.com" or host.endswith(".marvelstrikeforce.com")):
        return None
    if AUTH_PATH.search(u.path):
        return None
    host = host if host in ("marvelstrikeforce.com", "api.marvelstrikeforce.com") else "*.marvelstrikeforce.com"
    path = "/" + "/".join(part if part in SAFE_PATH else "{segment}"
                          for part in u.path.split("/") if part)
    return host, path

async def run():
    from playwright.async_api import async_playwright
    recent = []
    stats = {"eligibleJson": 0, "unreadableJson": 0, "matches": 0}
    pending = set()
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(channel="chrome", headless=False)
        context = await browser.new_context(accept_downloads=False)
        page = await context.new_page()

        async def inspect(response):
            target = safe_url(response.url)
            if not target:
                return
            try:
                content_type = await response.header_value("content-type") or ""
                if "json" not in content_type.lower():
                    return
                length = await response.header_value("content-length")
                if length and int(length) > 16_000_000:
                    return
                stats["eligibleJson"] += 1
                raw = await response.body()
                if len(raw) > 16_000_000:
                    return
                body = json.loads(raw)
                matches = candidates(body)
                for match in matches:
                    entry = {**match, "host": target[0], "path": target[1],
                             "method": response.request.method, "status": response.status,
                             "time": datetime.datetime.now(datetime.timezone.utc).isoformat()}
                    recent.append((time.monotonic(), entry))
                    stats["matches"] += 1
                    print(json.dumps(entry, ensure_ascii=False), flush=True)
                if len(recent) > 2000:
                    del recent[:-2000]
            except Exception:
                stats["unreadableJson"] += 1

        def on_response(response):
            task = asyncio.create_task(inspect(response))
            pending.add(task)
            task.add_done_callback(pending.discard)

        context.on("response", on_response)
        print("Connectez-vous manuellement dans Chrome. Ouvrez le jeu et les boutiques sans achat.")
        print("Terminal : SC <solde affiché>, HC <solde>, ISO8-TIER-…-CURRENCY <solde>, ou quit.")
        print("Ne saisissez aucun code de connexion ici. Les résultats restent dans ce terminal.")
        try:
            await page.goto("https://marvelstrikeforce.com/", wait_until="domcontentloaded", timeout=60000)
            while browser.is_connected():
                line = await asyncio.to_thread(sys.stdin.readline)
                if not line or line.strip() == "quit":
                    break
                parts = line.strip().split()
                if len(parts) != 2 or not currency(parts[0]) or amount(parts[1]) is None:
                    print("Commande attendue : identifiant de monnaie et quantité affichée.")
                    continue
                ident, shown = parts[0], amount(parts[1])
                matching = [e for at, e in recent if time.monotonic() - at <= 90 and e["id"] == ident]
                print(json.dumps({"id": ident, "ui": shown, "windowSeconds": 90,
                                  "candidates": matching,
                                  "equal": [e for e in matching if e["amount"] == shown]},
                                 ensure_ascii=False), flush=True)
        finally:
            if pending:
                await asyncio.gather(*list(pending), return_exceptions=True)
            print(json.dumps({"summary": stats}), flush=True)
            await context.close()
            await browser.close()

def self_test():
    assert candidates({"resources": {"SC": 123, "HC": {"amount": 45}}})[0]["id"] in ("SC", "HC")
    found = candidates({"data": [{"item": {"id": "SC"}, "quantity": 123},
                                  {"currencyId": "HC", "balance": "45"}]})
    # Item and quantity siblings are not treated as a balance without an explicit ID.
    assert any(x["id"] == "HC" and x["amount"] == 45 for x in found)
    assert not candidates({"id": "unrelated", "amount": 99, "token": "secret"})
    assert safe_url("https://api.marvelstrikeforce.com/auth/login?code=secret") is None
    assert safe_url("https://api.marvelstrikeforce.com/player/resources?token=secret")[1] == "/player/resources"
    assert safe_url("https://example.com/player/resources") is None
    print("Autotests réussis.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    else:
        asyncio.run(run())
