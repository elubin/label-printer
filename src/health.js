import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildStatus } from "./cups-info.js";

const execFileAsync = promisify(execFile);

function webEnabled() {
  const v = String(process.env.WEB_UI_ENABLED ?? "1").trim().toLowerCase();
  return v !== "0" && v !== "false" && v !== "no";
}

function webPort() {
  const n = Number(process.env.WEB_PORT || "8893");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 8893;
}

function json(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function html(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function homePage() {
  const queue = escapeHtml(process.env.PRINTER_QUEUE_NAME || "4B-2054N-THERMAL");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>4B-2054N label printer</title>
  <style>
    :root { font-family: system-ui, sans-serif; color: #1a1a1a; background: #f4f6f8; }
    body { max-width: 40rem; margin: 2rem auto; padding: 0 1rem; }
    .card { background: #fff; border-radius: 12px; padding: 1.25rem 1.5rem; box-shadow: 0 1px 3px rgba(0,0,0,.08); margin-bottom: 1rem; }
    h1 { font-size: 1.35rem; margin: 0 0 .5rem; }
    .ok { color: #0a7a2f; font-weight: 600; }
    .bad { color: #b00020; font-weight: 600; }
    .meta { color: #555; font-size: .9rem; line-height: 1.5; word-break: break-word; }
    code { font-size: .85rem; }
    button { font-size: 1rem; padding: .6rem 1.2rem; border: 0; border-radius: 8px; background: #0b5fff; color: #fff; cursor: pointer; margin-right: .5rem; }
    button:disabled { opacity: .5; cursor: wait; }
    #result { margin-top: 1rem; font-size: .9rem; white-space: pre-wrap; }
    ul { margin: .25rem 0; padding-left: 1.2rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>4BARCODE 4B-2054N (CUPS)</h1>
    <p class="meta">Shared thermal label printer on the LAN. Queue name: <code>${queue}</code></p>
    <p id="cups-state" class="meta">Loading…</p>
    <p class="meta" id="ipp-url"></p>
    <p class="meta" id="usb-list"></p>
    <p class="meta" id="updated"></p>
  </div>
  <div class="card">
    <p class="meta">Send CUPS test page to queue <code>${queue}</code> (consumes one label).</p>
    <button type="button" id="test-btn">Print test page</button>
    <div id="result" aria-live="polite"></div>
  </div>
  <script>
    const cupsState = document.getElementById("cups-state");
    const ippUrl = document.getElementById("ipp-url");
    const usbList = document.getElementById("usb-list");
    const updated = document.getElementById("updated");
    const btn = document.getElementById("test-btn");
    const result = document.getElementById("result");

    async function refreshStatus() {
      const res = await fetch("/api/status");
      const data = await res.json();
      cupsState.innerHTML = data.cupsSchedulerRunning
        ? '<span class="ok">CUPS scheduler running</span>'
        : '<span class="bad">CUPS scheduler not running</span>';
      if (data.printers && data.printers.ok && data.printers.printers.length) {
        const lines = data.printers.printers.map(p => p.name + " — " + p.state).join("; ");
        cupsState.innerHTML += "<br/>" + lines;
      }
      ippUrl.innerHTML = 'Windows / LAN: <code>' + data.httpPrinterUrl + '</code>';
      const usb = (data.usbDevices && data.usbDevices.devices) || [];
      const hit = usb.filter(d => /4barcode|2054/i.test((d.info || "") + (d.uri || "")));
      usbList.textContent = hit.length
        ? "USB: " + hit.map(d => d.uri).join(", ")
        : (usb.length ? "USB devices seen: " + usb.length : "No USB printers seen yet.");
      updated.textContent = "Updated " + new Date(data.serverTimeIso).toLocaleString();
    }

    btn.addEventListener("click", async () => {
      btn.disabled = true;
      result.textContent = "Sending…";
      try {
        const res = await fetch("/api/test-print", { method: "POST" });
        const data = await res.json();
        result.textContent = data.ok ? ("OK: " + (data.message || "queued")) : ("Error: " + (data.error || "failed"));
        result.className = data.ok ? "ok" : "bad";
      } catch (e) {
        result.textContent = String(e);
        result.className = "bad";
      } finally {
        btn.disabled = false;
        refreshStatus();
      }
    });

    refreshStatus();
    setInterval(refreshStatus, 15000);
  </script>
</body>
</html>`;
}

async function runTestPrint() {
  const queue = String(process.env.PRINTER_QUEUE_NAME || "4B-2054N-THERMAL").trim();
  try {
    await execFileAsync("lp", ["-d", queue, "/usr/share/cups/data/testprint"], {
      timeout: 30000,
    });
    return { ok: true, message: `Queued test page on ${queue}` };
  } catch (err) {
    return {
      ok: false,
      error: err.stderr ? String(err.stderr).trim() : String(err.message || err),
    };
  }
}

export function startHealthServer() {
  if (!webEnabled()) {
    console.log("WEB_UI_ENABLED=0 — health server disabled");
    return null;
  }

  const port = webPort();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      html(res, 200, homePage());
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/status") {
      const hostHeader = req.headers.host ? String(req.headers.host).split(":")[0] : "";
      json(res, 200, await buildStatus({ hostHeader }));
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/test-print") {
      json(res, 200, await runTestPrint());
      return;
    }
    json(res, 404, { error: "not_found" });
  });

  return new Promise((resolve, reject) => {
    server.listen(port, "0.0.0.0", () => {
      console.log(`Health UI http://0.0.0.0:${port}/`);
      resolve(server);
    });
    server.on("error", reject);
  });
}