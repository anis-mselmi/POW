#!/bin/bash
# One-time and repeatable setup of the POW AI demo on an Ubuntu VM (Oracle Always Free, ARM or x86).
# Usage on the VM: bash setup.sh <public-ip> [pow-ref] [pow-ml-ref]
set -euo pipefail

IP="$1"
POW_REF="${2:-main}"
POW_ML_REF="${3:-v0.9.0}"
HOST="${IP//./-}.sslip.io"
ROOT="$HOME/code"

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null \
    || sudo iptables -I INPUT 5 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
done
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save >/dev/null; fi

mkdir -p "$ROOT"
fetch() {
  local repo="$1" ref="$2" dir="$3"
  if [ ! -d "$dir/.git" ]; then git clone -q "https://github.com/anis-mselmi/$repo.git" "$dir"; fi
  git -C "$dir" fetch -q --tags origin
  git -C "$dir" checkout -q "$ref"
  git -C "$dir" pull -q --ff-only origin "$ref" 2>/dev/null || true
}
fetch POW "$POW_REF" "$ROOT/pow"
fetch pow-ml "$POW_ML_REF" "$ROOT/pow-ml"

cd "$ROOT/pow/deploy/oracle"
if [ ! -f .env ]; then
  umask 077
  {
    echo "POW_HOST=$HOST"
    echo "SECRET_KEY=$(openssl rand -base64 48 | tr -d '\n/+=')"
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
  } > .env
fi

DOCKER="docker"
if ! docker info >/dev/null 2>&1; then DOCKER="sudo docker"; fi

$DOCKER compose build backend
mkdir -p "$ROOT/pow-ml/demo-models"
$DOCKER compose run --rm --no-deps --user root -v "$ROOT/pow-ml/demo-models:/out" backend \
  python /pow-ml/scripts/build_demo_models.py --out /out
$DOCKER compose up -d --build

echo "POW demo: https://$HOST"
