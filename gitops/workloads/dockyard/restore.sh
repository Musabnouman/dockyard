#!/bin/sh
# Puts a backup back, in two halves:
#   load   fills a new database next to the one in use. Nobody notices anything.
#   swap   gives the new one the name of the old one, in one moment, and keeps the old one.
# In between, "alembic upgrade head" brings the tables of an older backup up to date.
set -euo pipefail

new=dockyard_restored
export PGOPTIONS="--client-min-messages=warning"
sql() { psql --no-psqlrc --quiet --set=ON_ERROR_STOP=1 "$@"; }

# The network rules reach a new pod a moment after it starts. Until then nobody answers it.
timeout 60 sh -c 'until pg_isready -q; do sleep 1; done' || { echo "The database is silent"; exit 1; }

case "$1" in
load)
    file="/backups/${BACKUP:?set this to the name of a backup}"
    [ -f "$file" ] || { echo "There is no backup called $BACKUP"; exit 1; }
    echo "Loading $BACKUP"
    dropdb --if-exists --force "$new"
    createdb --owner=dockyard "$new"
    gunzip -c "$file" | sql --single-transaction --dbname="$new" > /dev/null
    ;;
swap)
    old="dockyard_until_$(date -u +%Y_%m_%d_%H%M%S)"
    if [ "$(sql -At --command="SELECT count(*) FROM pg_database WHERE datname = 'dockyard'")" = 1 ]; then
        # First nobody new gets in, then everybody inside is sent away. Dockyard reconnects by
        # itself. If the renaming fails, the door opens again.
        sql --command="ALTER DATABASE dockyard WITH ALLOW_CONNECTIONS false"
        sql > /dev/null <<SQL || { sql --command="ALTER DATABASE dockyard WITH ALLOW_CONNECTIONS true"; exit 1; }
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'dockyard';
BEGIN;
ALTER DATABASE dockyard RENAME TO $old;
ALTER DATABASE $new RENAME TO dockyard;
COMMIT;
SQL
        echo "The database from before is kept as $old. To delete it:"
        echo "  kubectl --context k3d-dockyard -n dockyard exec db-0 -- dropdb -U postgres $old"
    else
        sql --command="ALTER DATABASE $new RENAME TO dockyard"
    fi
    echo "Dockyard now shows what was in the backup."
    ;;
*)
    echo "usage: restore.sh load|swap"
    exit 2
    ;;
esac
