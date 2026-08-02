#!/usr/bin/env bash
# Instalador de Luna para un LXC Debian 12 limpio.
# Ejecutar como root DENTRO del contenedor, desde la raíz del proyecto:
#   bash deploy/install.sh
set -euo pipefail

APP_DIR=/opt/luna
DATA_DIR=/var/lib/luna
ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "==> Paquetes base"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg rsync python3 build-essential

if ! command -v node >/dev/null 2>&1; then
  echo "==> Node.js 20 (NodeSource)"
  mkdir -p /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
    | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs
fi
echo "    node $(node -v)"

echo "==> Usuario de servicio"
id -u luna >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin luna

echo "==> Copiando la aplicación a $APP_DIR"
mkdir -p "$APP_DIR" "$DATA_DIR"
rsync -a --delete \
  --exclude node_modules --exclude data --exclude .git \
  "$ORIGEN"/ "$APP_DIR"/

echo "==> Dependencias"
cd "$APP_DIR"
npm install --omit=dev --no-audit --no-fund

chown -R luna:luna "$APP_DIR" "$DATA_DIR"

echo "==> Servicio systemd"
install -m 644 "$APP_DIR/deploy/luna.service" /etc/systemd/system/luna.service
systemctl daemon-reload
systemctl enable luna
systemctl restart luna          # restart, no "enable --now": si ya corria, no recargaba el codigo
sleep 2
systemctl --no-pager --lines=5 status luna || true

read -r -p "¿Instalar Caddy como proxy en el puerto 80? [s/N] " RESP
if [[ "${RESP,,}" == "s" ]]; then
  apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -qq && apt-get install -y -qq caddy
  install -m 644 "$APP_DIR/deploy/Caddyfile" /etc/caddy/Caddyfile
  systemctl reload caddy || systemctl restart caddy
  echo "    Luna disponible en http://$(hostname -I | awk '{print $1}')/"
else
  sed -i 's/^Environment=HOST=127.0.0.1/Environment=HOST=0.0.0.0/' /etc/systemd/system/luna.service
  systemctl daemon-reload && systemctl restart luna
  echo "    Luna disponible en http://$(hostname -I | awk '{print $1}'):3000/"
fi

echo "==> Listo. Logs: journalctl -u luna -f"
