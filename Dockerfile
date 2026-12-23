# syntax=docker/dockerfile:1
FROM node:20-bookworm-slim

WORKDIR /app

# SHA256 of vendor deb (Arkscan 4BARCODE Linux driver v4 / printer-driver-4barcode 3.13.14)
COPY drivers/Linux-driver-2054n_v4.deb /tmp/Linux-driver-2054n_v4.deb

RUN apt-get update \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates \
    cups \
    cups-client \
    cups-filters \
    libcups2 \
    libcupsimage2 \
    dbus \
    cron \
  && dpkg -i /tmp/Linux-driver-2054n_v4.deb \
  && rm -f /tmp/Linux-driver-2054n_v4.deb \
  && apt-get clean \
  && rm -rf /var/lib/apt/lists/* \
  && cp -a /etc/cups /etc/cups-default

COPY package.json ./
COPY docker ./docker
COPY scripts ./scripts
COPY src ./src

RUN chmod +x /app/scripts/entrypoint.sh \
  && node --check src/index.js \
  && node --check src/health.js \
  && node --check src/cups-info.js

ENV TZ=America/New_York
ENV WEB_PORT=8893
ENV WEB_UI_ENABLED=1
ENV CUPS_PORT=631
ENV PRINTER_QUEUE_NAME=4B-2054N-THERMAL
ENV PRINTER_PPD=4barcode/4B-2054N.ppd
ENV CUPS_MANAGED_CONFIG=1

EXPOSE 631
EXPOSE 8893

ENTRYPOINT ["/app/scripts/entrypoint.sh"]