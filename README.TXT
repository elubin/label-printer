OFFNOVA / 4BARCODE / Arkscan 4B-2054N — USB label printer shared on the LAN (Docker on OpenMediaVault)

Same hardware (e.g. OFFNOVA 4B-2054N, USB); CUPS usually sees it as 4BARCODE 4B-2054N.

Shares the printer with CUPS (IPP on port 631) using the vendor Linux driver
(printer-driver-4barcode, 4B-2054N.ppd / TSPL2).

Health UI: http://<NAS-IP>:8893/
  CUPS status, USB detection, IPP URL for clients, test page button.

Windows client (LAN):
  Add printer → IPP → http://<NAS-IP>:631/printers/4B-2054N-THERMAL
  Often works with "Microsoft IPP Class Driver"; for label sizes/darkness use the
  Arkscan Windows driver pointed at that network queue.

CUPS admin (optional): http://<NAS-IP>:631/  (set CUPS_ADMIN_USER / CUPS_ADMIN_PASSWORD in .env)

OMV host (one-time, if the printer is not seen or only feeds paper):
  Prevent the kernel usblp driver from claiming the device so CUPS/libusb can use it.
  On the NAS host (not in the container), create e.g. /etc/modprobe.d/labelprinter-usblp.conf:
    blacklist usblp
  Then: rmmod usblp  (if loaded) and replug USB.

Data volume (./data/cups or NAS .../label-printer/data/cups):
  Persisted CUPS config and printer queue (printers.conf, PPD cache).

Local:
  1. Copy .env.example to .env
  2. docker compose build && docker compose up -d
  3. Plug in the 4B-2054N via USB to the machine running Docker
  4. Open http://localhost:8893/

OMV:
  1. Network-Share/label-printer/.env and .../data/cups/
  2. Services → Compose → docker-compose.omv.yml (edit UUID/paths if needed)
  3. Image: ghcr.io/elubin/label-printer:latest (linux/arm64 from GitHub Actions)
  4. USB cable to the NAS; verify on http://<NAS-IP>:8893/

Do not port-forward 631 or 8893 to the internet; LAN only.

Driver deb vendored as drivers/Linux-driver-2054n_v4.deb (printer-driver-4barcode 3.13.14).
Upstream: https://cdn.shopify.com/s/files/1/0428/2053/4426/files/Linux-driver-2054n_v4.deb