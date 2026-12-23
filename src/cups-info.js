import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function run(cmd, args) {
  try {
    const { stdout } = await execFileAsync(cmd, args, {
      encoding: "utf8",
      timeout: 15000,
      maxBuffer: 1024 * 1024,
    });
    return { ok: true, stdout: stdout.trim() };
  } catch (err) {
    const stdout = err.stdout ? String(err.stdout).trim() : "";
    const stderr = err.stderr ? String(err.stderr).trim() : "";
    return {
      ok: false,
      stdout,
      stderr: stderr || String(err.message || err),
      code: err.code,
    };
  }
}

export async function cupsSchedulerReady() {
  const r = await run("lpstat", ["-r"]);
  return r.ok && /scheduler is running/i.test(r.stdout);
}

export async function listPrinters() {
  const r = await run("lpstat", ["-p", "-d"]);
  if (!r.ok) {
    return { ok: false, error: r.stderr || r.stdout, printers: [] };
  }
  const lines = r.stdout.split("\n").filter(Boolean);
  const printers = [];
  let defaultQueue = null;
  for (const line of lines) {
    const def = line.match(/^system default destination:\s*(.+)$/i);
    if (def) {
      defaultQueue = def[1].trim();
      continue;
    }
    const m = line.match(/^printer\s+(\S+)\s+(.+)$/i);
    if (m) {
      printers.push({ name: m[1], state: m[2].trim() });
    }
  }
  return { ok: true, printers, defaultQueue };
}

export async function listUsbDevices() {
  const r = await run("lpinfo", ["-lv"]);
  if (!r.ok) {
    return { ok: false, error: r.stderr || r.stdout, devices: [] };
  }
  const devices = [];
  let pending = null;
  for (const line of r.stdout.split("\n")) {
    const uri = line.match(/^\s*uri\s*=\s*(usb:\/\/\S+)/i);
    if (uri) {
      pending = { uri: uri[1] };
      continue;
    }
    const info = line.match(/^\s*info\s*=\s*(.+)$/i);
    if (info && pending) {
      pending.info = info[1].trim();
      devices.push(pending);
      pending = null;
    }
  }
  return { ok: true, devices };
}

export async function filterSymlinkOk() {
  const r = await run("readlink", ["-f", "/usr/lib/cups/filter/rastertosnailtspl-4barcode"]);
  return { ok: r.ok, path: r.stdout, error: r.stderr };
}

export async function buildStatus(options = {}) {
  const [scheduler, printers, usb, filter] = await Promise.all([
    cupsSchedulerReady(),
    listPrinters(),
    listUsbDevices(),
    filterSymlinkOk(),
  ]);

  const queueName = String(process.env.PRINTER_QUEUE_NAME || "4B-2054N-THERMAL").trim();
  const host =
    options.hostHeader ||
    process.env.PRINTER_HOSTNAME ||
    process.env.HOSTNAME ||
    "localhost";

  return {
    timeZone: process.env.TZ || "UTC",
    serverTimeIso: new Date().toISOString(),
    cupsPort: Number(process.env.CUPS_PORT || 631),
    webPort: Number(process.env.WEB_PORT || 8893),
    printerQueueName: queueName,
    cupsSchedulerRunning: scheduler,
    driverFilter: filter,
    printers,
    usbDevices: usb,
    ippUrl: `ipp://${host}:631/printers/${encodeURIComponent(queueName)}`,
    httpPrinterUrl: `http://${host}:631/printers/${encodeURIComponent(queueName)}`,
    cupsAdminUrl: `http://${host}:631/`,
  };
}