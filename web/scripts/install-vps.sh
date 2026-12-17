#!/bin/bash
# Instalação do zero do SafePrint numa VPS Ubuntu/Debian (rodar como root).
# Uso:
#   curl -fsSL https://raw.githubusercontent.com/faelmarques/safeprint/main/web/scripts/install-vps.sh -o install.sh
#   DOMAIN=safeprint.developautomacao.com.br EMAIL=voce@exemplo.com bash install.sh
# Repo privado: exporte GIT_URL=https://<token>@github.com/faelmarques/safeprint.git
set -euo pipefail

DOMAIN="${DOMAIN:-safeprint.developautomacao.com.br}"
EMAIL="${EMAIL:-}"
GIT_URL="${GIT_URL:-https://github.com/faelmarques/safeprint.git}"
BRANCH="${BRANCH:-main}"
APP=/root/safeprint
PORT=3005

[ "$(id -u)" = 0 ] || { echo "Rode como root (sudo -i)"; exit 1; }

echo "==> Pacotes do sistema"
apt-get update -y
apt-get install -y curl git nginx postgresql openssl ca-certificates certbot python3-certbot-nginx
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
command -v pm2 >/dev/null || npm install -g pm2

echo "==> Código"
if [ -d "$APP/.git" ]; then
  git -C "$APP" fetch origin "$BRANCH" && git -C "$APP" checkout "$BRANCH" && git -C "$APP" pull
else
  git clone -b "$BRANCH" "$GIT_URL" "$APP"
fi
cd "$APP/web"

echo "==> Postgres"
if [ ! -f .env ]; then
  DB_PASS="$(openssl rand -hex 16)"
  sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='safeprint'" | grep -q 1 \
    || sudo -u postgres psql -c "CREATE USER safeprint WITH PASSWORD '$DB_PASS' CREATEDB;"
  sudo -u postgres psql -c "ALTER USER safeprint WITH PASSWORD '$DB_PASS';"
  sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='safeprint'" | grep -q 1 \
    || sudo -u postgres psql -c "CREATE DATABASE safeprint OWNER safeprint;"

  ADMIN_PASS="$(openssl rand -base64 12 | tr -d '/+=')"
  cat > .env <<EOF
NODE_ENV=production
NEXT_PUBLIC_BASE_URL=https://$DOMAIN
DATABASE_URL=postgresql://safeprint:$DB_PASS@localhost:5432/safeprint
DIRECT_URL=postgresql://safeprint:$DB_PASS@localhost:5432/safeprint
ADMIN_PASSWORD=$ADMIN_PASS
PI_API_KEY=$(openssl rand -hex 24)
FILE_ENC_KEY=$(openssl rand -hex 32)
MERCADOPAGO_ACCESS_TOKEN=
MP_WEBHOOK_SECRET=
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
# S3/R2 opcional (sem isso os arquivos ficam no banco, criptografados)
S3_BUCKET=
S3_ENDPOINT=
S3_REGION=auto
S3_ACCESS_KEY_ID=
S3_SECRET_ACCESS_KEY=
S3_PUBLIC_URL=
EOF
  chmod 600 .env
  echo "Senha do /admin: $ADMIN_PASS  (também em $APP/web/.env)"
fi

echo "==> Build"
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build

echo "==> PM2"
pm2 startOrReload ecosystem.config.js --update-env
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null || true

echo "==> Nginx"
cat > /etc/nginx/sites-available/safeprint <<EOF
server {
  listen 80;
  server_name $DOMAIN;
  client_max_body_size 30M;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
  }
}
EOF
ln -sf /etc/nginx/sites-available/safeprint /etc/nginx/sites-enabled/safeprint
nginx -t && systemctl reload nginx

echo "==> HTTPS"
if [ -n "$EMAIL" ]; then
  certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --non-interactive --redirect \
    || echo "Certbot falhou: confira se o DNS de $DOMAIN aponta para este servidor e rode de novo."
else
  certbot --nginx -d "$DOMAIN" --register-unsafely-without-email --agree-tos --non-interactive --redirect \
    || echo "Certbot falhou: confira se o DNS de $DOMAIN aponta para este servidor e rode de novo."
fi

echo
echo "Pronto: https://$DOMAIN   |   admin: https://$DOMAIN/admin"
echo "Logs: pm2 logs safeprint   |   próximos deploys: ./web/scripts/deploy.sh"
