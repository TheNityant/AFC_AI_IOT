#!/usr/bin/env bash
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$repo"
if [[ "$(git branch --show-current)" != main ]]; then
    printf 'Switch this checkout to main before deploying.\n' >&2
    exit 1
fi
git pull --ff-only origin main

test -x intelligence/.venv/bin/python
test -s intelligence/model/oil_rf_model.pkl
intelligence/.venv/bin/python -m pip install -r intelligence/requirements.txt -r intelligence/requirements-oil-rf.txt
mvn -B -f backend/pom.xml package

deploy_dir="$HOME/.local/share/afc"
install -d -m 700 "$deploy_dir"
install -m 600 backend/target/intelligence-0.1.0-SNAPSHOT.jar "$deploy_dir/backend.jar.next"
mv "$deploy_dir/backend.jar.next" "$deploy_dir/backend.jar"

sudo systemctl restart afc-inference.service afc-backend.service
for attempt in {1..30}; do
    if curl -fsS -m 3 -o /dev/null http://127.0.0.1:8000/openapi.json &&
        curl -fsS -m 3 -o /dev/null http://127.0.0.1:8080/healthz; then
        printf 'Both AFC services are healthy. Deployed %s\n' "$(git rev-parse --short HEAD)"
        exit 0
    fi
    sleep 2
done
printf 'AFC health checks failed. Inspect systemctl status and journalctl.\n' >&2
exit 1
