#!/bin/bash
# Nightly Family Hub database backup on Atlas (run by family-hub-backup.timer).
#
# Same shape as sharp-edge's backup: pg_dump writes a custom-format archive INSIDE the db container
# (pg_restore --list needs a seekable file), the archive is verified there, and only a verified
# archive is copied to the NAS. Keeps KEEP_DAYS days. Restore steps: README "Data & backup".
set -euo pipefail
STACK=/opt/stacks/family-hub
NAS=/mnt/media
BACKUP_DIR=$NAS/Backups/family-hub
KEEP_DAYS=14
cd "$STACK"

# If the NAS isn't mounted, /mnt/media is just an empty local folder: refuse rather than fill the disk.
mountpoint -q "$NAS" || { echo "$(date -Is) FAIL: $NAS is not mounted" >&2; exit 1; }

STAMP=$(date +%Y%m%d-%H%M%S)
OUT="$BACKUP_DIR/familyhub-$STAMP.dump"
IN_CONTAINER=/tmp/familyhub-backup.dump
mkdir -p "$BACKUP_DIR"

docker compose exec -T db rm -f "$IN_CONTAINER"
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc -f '"$IN_CONTAINER"' "$POSTGRES_DB"'

TABLES=$(docker compose exec -T db pg_restore --list "$IN_CONTAINER" | grep -c 'TABLE DATA' || true)
if [ "${TABLES:-0}" -lt 20 ]; then
  echo "$(date -Is) FAIL verify: archive lists only ${TABLES:-0} tables with data" >&2
  exit 1
fi

docker compose cp "db:$IN_CONTAINER" "$OUT.partial"
docker compose exec -T db rm -f "$IN_CONTAINER"
SIZE=$(stat -c%s "$OUT.partial")
[ "$SIZE" -gt 2000 ] || { echo "$(date -Is) FAIL: dump only ${SIZE}b" >&2; rm -f "$OUT.partial"; exit 1; }
mv "$OUT.partial" "$OUT"

USERS=$(docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "SELECT count(*) FROM users"' | tr -d '\r')
echo "$(date -Is) ok $OUT ${SIZE}b tables=$TABLES users=$USERS"

find "$BACKUP_DIR" -name 'familyhub-*.dump' -mtime +$KEEP_DAYS -delete
find "$BACKUP_DIR" -name '*.partial' -mmin +60 -delete
