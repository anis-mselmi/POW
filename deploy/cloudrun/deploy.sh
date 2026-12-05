#!/bin/sh
# Build POW with Cloud Build and deploy it to Cloud Run (free tier: scales to zero, one instance at most).
# Usage: deploy/cloudrun/deploy.sh <project-id> <env-file>   (env file: DATABASE_URL, SECRET_KEY, TOKEN_ENCRYPTION_KEYS)
set -eu

PROJECT="$1"
ENV_FILE="$2"
REGION="${REGION:-europe-west1}"
SERVICE="${SERVICE:-pow}"
IMAGE="$REGION-docker.pkg.dev/$PROJECT/pow/app:$(git rev-parse --short HEAD)"
GCLOUD="${GCLOUD:-gcloud}"

"$GCLOUD" services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com --project "$PROJECT"
"$GCLOUD" artifacts repositories describe pow --location "$REGION" --project "$PROJECT" >/dev/null 2>&1 \
  || "$GCLOUD" artifacts repositories create pow --repository-format=docker --location "$REGION" --project "$PROJECT"

"$GCLOUD" builds submit --project "$PROJECT" --region "$REGION" \
  --config deploy/cloudrun/cloudbuild.yaml --substitutions "_IMAGE=$IMAGE" .

YAML="$(mktemp)"
trap 'rm -f "$YAML"' EXIT
python - "$ENV_FILE" "$YAML" <<'PY'
import json, sys
pairs = {}
for line in open(sys.argv[1], encoding="utf-8"):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        key, value = line.split("=", 1)
        pairs[key] = value
with open(sys.argv[2], "w", encoding="utf-8") as out:
    for key, value in pairs.items():
        out.write(f"{key}: {json.dumps(value)}\n")
PY

"$GCLOUD" run deploy "$SERVICE" --project "$PROJECT" --region "$REGION" --image "$IMAGE" \
  --allow-unauthenticated --port 8080 --memory 1Gi --cpu 1 \
  --min-instances 0 --max-instances 1 --concurrency 40 --timeout 60 \
  --env-vars-file "$YAML"

URL="$("$GCLOUD" run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')"
"$GCLOUD" run services update "$SERVICE" --project "$PROJECT" --region "$REGION" \
  --update-env-vars "APP_ORIGIN=$URL,CSRF_TRUSTED_ORIGINS=$URL" >/dev/null
echo "Deployed: $URL"
