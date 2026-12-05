#!/bin/sh
set -e

cd /app/backend
python manage.py migrate --noinput
python manage.py seed_quizzes
if [ "${SEED_DEMO:-false}" = "true" ]; then python manage.py seed_demo; fi

gunicorn pow.wsgi:application --bind 127.0.0.1:8000 --workers "${WEB_CONCURRENCY:-2}" --timeout 60 --access-logfile - &
exec nginx -c /etc/pow-nginx.conf -g "daemon off;"
