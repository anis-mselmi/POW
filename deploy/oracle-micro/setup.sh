#!/bin/bash
# Set up the POW demo on a 1 GB Ubuntu VM: swap, Docker, firewall, then pull and start the stack.
# Usage on the VM: bash setup.sh <public-ip>
set -euo pipefail

IP="$1"
HOST="${IP//./-}.sslip.io"
DIR="$HOME/pow"

if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
fi

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

for port in 80 443; do
  sudo iptables -C INPUT -p tcp --dport "$port" -m state --state NEW -j ACCEPT 2>/dev/null \
    || sudo iptables -I INPUT 5 -p tcp --dport "$port" -m state --state NEW -j ACCEPT
done
if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save >/dev/null; fi

mkdir -p "$DIR"
cd "$DIR"
for file in docker-compose.yml Caddyfile; do
  curl -fsSL "https://raw.githubusercontent.com/anis-mselmi/POW/main/deploy/oracle-micro/$file" -o "$file"
done
if [ ! -f .env ]; then
  umask 077
  {
    echo "POW_HOST=$HOST"
    echo "SECRET_KEY=$(openssl rand -base64 48 | tr -d '\n/+=')"
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
  } > .env
fi

sudo docker compose pull
sudo docker compose up -d
echo "POW demo: https://$HOST"
