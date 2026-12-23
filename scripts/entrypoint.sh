#!/bin/bash
set -euo pipefail

PRINTER_QUEUE_NAME="${PRINTER_QUEUE_NAME:-4B-2054N-THERMAL}"
PRINTER_PPD="${PRINTER_PPD:-4barcode/4B-2054N.ppd}"
CUPS_ADMIN_USER="${CUPS_ADMIN_USER:-admin}"

seed_cups_etc() {
  if [ ! -f /etc/cups/cupsd.conf ]; then
    echo "Seeding /etc/cups from image defaults…"
    mkdir -p /etc/cups
    cp -a /etc/cups-default/. /etc/cups/
  fi
}

apply_cupsd_conf() {
  if [ "${CUPS_MANAGED_CONFIG:-1}" != "0" ]; then
    cp /app/docker/cupsd.conf /etc/cups/cupsd.conf
  fi
  cupsd -t
}

ensure_usb_quirks() {
  local quirks=/usr/share/cups/usb/org.cups.usb-quirks
  touch "$quirks"
  for id in 2D37 2D84; do
    if ! grep -qi "0x${id}" "$quirks"; then
      printf '\n0x%s no-reattach soft-reset unidir\n' "$id" >>"$quirks"
    fi
  done
}

set_admin_password() {
  if [ -z "${CUPS_ADMIN_PASSWORD:-}" ]; then
    return
  fi
  if ! id "$CUPS_ADMIN_USER" &>/dev/null; then
    useradd -r -s /usr/sbin/nologin "$CUPS_ADMIN_USER"
  fi
  echo "${CUPS_ADMIN_USER}:${CUPS_ADMIN_PASSWORD}" | chpasswd
  usermod -aG lpadmin "$CUPS_ADMIN_USER" 2>/dev/null || true
}

start_cups() {
  mkdir -p /run/cups /var/log/cups /var/cache/cups
  chown -R root:lp /var/log/cups /var/cache/cups /run/cups 2>/dev/null || true
  cupsd
  for _ in $(seq 1 30); do
    if lpstat -r >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "cupsd did not become ready in time" >&2
  exit 1
}

find_device_uri() {
  if [ -n "${PRINTER_DEVICE_URI:-}" ]; then
    echo "$PRINTER_DEVICE_URI"
    return
  fi
  lpinfo -lv 2>/dev/null | grep -iE 'uri = usb://.*(4barcode|2054)' | head -1 | sed 's/.*uri = //' || true
}

ensure_printer_queue() {
  local uri
  uri="$(find_device_uri)"
  if [ -z "$uri" ]; then
    echo "No USB URI for 4BARCODE/2054 yet (plug in printer?). Skipping lpadmin."
    return
  fi
  if lpstat -p "$PRINTER_QUEUE_NAME" >/dev/null 2>&1; then
    echo "Printer queue ${PRINTER_QUEUE_NAME} already exists."
    return
  fi
  echo "Adding queue ${PRINTER_QUEUE_NAME} -> ${uri}"
  lpadmin -p "$PRINTER_QUEUE_NAME" -E -v "$uri" -m "$PRINTER_PPD" -o printer-is-shared=true
  lpadmin -d "$PRINTER_QUEUE_NAME" 2>/dev/null || true
}

share_printers() {
  cupsctl --share-printers --remote-any 2>/dev/null || true
}

shutdown() {
  echo "Shutting down…"
  kill "$NODE_PID" 2>/dev/null || true
  if [ -f /run/cups/cupsd.pid ]; then
    kill "$(cat /run/cups/cupsd.pid)" 2>/dev/null || true
  fi
}

trap shutdown EXIT SIGTERM SIGINT

seed_cups_etc
apply_cupsd_conf
ensure_usb_quirks
set_admin_password
start_cups
share_printers
ensure_printer_queue
share_printers

export PRINTER_QUEUE_NAME
node /app/src/index.js &
NODE_PID=$!
wait "$NODE_PID"