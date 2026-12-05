#!/bin/sh
set -e

PG_BIN=$(ls -d /usr/lib/postgresql/*/bin | head -n 1)
export PGDATA=/tmp/pgdata
export SECRET_KEY="${SECRET_KEY:-$(python -c 'import secrets; print(secrets.token_urlsafe(50))')}"

"$PG_BIN/initdb" -D "$PGDATA" -U pow --auth=trust >/dev/null
"$PG_BIN/pg_ctl" -D "$PGDATA" -o "-c listen_addresses=127.0.0.1 -k /tmp" -l /tmp/postgres.log -w start
"$PG_BIN/createdb" -h 127.0.0.1 -U pow pow

cd /app/backend
python manage.py migrate --noinput
python manage.py seed_demo

gunicorn pow.wsgi:application --bind 127.0.0.1:8000 --workers 2 --timeout 90 --access-logfile - &
exec nginx -c /etc/pow-nginx.conf -g "daemon off;"
