#!/bin/sh
# Copies the database into a file and proves that the file works. It is kept only after a second,
# empty PostgreSQL has loaded it and then holds exactly the same content.
# The login used here (dockyard_backup) can read everything and change nothing.
set -euo pipefail

folder=/backups
file="$folder/.$(hostname).part"  # does not count as a backup until it gets its real name
work=$(mktemp -d)
export PGDATA="$work/data"

say() { echo "$(date -u +%H:%M:%S)  $*"; }

# Runs a command against the second PostgreSQL. It lives in this pod only and has no network.
on_copy() { env -u PGPASSWORD PGHOST="$work" PGUSER=postgres "$@"; }

finish() {
    result=$?
    pg_ctl --silent --mode=immediate stop 2> /dev/null || true
    if [ "$result" -ne 0 ]; then
        rm -f "$file"
        [ ! -f "$work/log" ] || tail -n 20 "$work/log"
        say "BACKUP FAILED. No file was kept."
    fi
}
trap finish EXIT

# The network rules reach a new pod a moment after it starts. Until then nobody answers it.
timeout 60 sh -c 'until pg_isready -q; do sleep 1; done' || { say "The database is silent"; exit 1; }

say "Copying the database"
# A dump contains a random word, different every time. With a fixed one instead, the same data
# always gives the same text, and two dumps can be compared.
pg_dump --restrict-key=dockyard --compress=gzip --file="$file"

say "Loading the file into an empty PostgreSQL"
initdb --username=postgres --auth=trust --no-sync > "$work/log" 2>&1
pg_ctl --silent --wait --log="$work/log" \
    --options="-c listen_addresses= -c unix_socket_directories=$work -c fsync=off" start
for role in dockyard dockyard_api dockyard_backup; do on_copy createuser "$role"; done
on_copy createdb --owner=dockyard dockyard
gunzip -c "$file" \
    | on_copy psql --no-psqlrc --quiet --single-transaction --set=ON_ERROR_STOP=1 dockyard > /dev/null

say "Comparing the two databases, letter by letter"
on_copy pg_dump --restrict-key=dockyard --file="$work/again.sql" dockyard
gunzip -c "$file" | cmp - "$work/again.sql"

# The name says what is inside, for the person who has to choose one some day.
teams=$(on_copy psql --no-align --tuples-only --command="SELECT count(*) FROM teams" dockyard)
people=$(on_copy psql --no-align --tuples-only --command="SELECT count(*) FROM users" dockyard)
name="dockyard-$(date -u +%Y-%m-%dT%H-%M-%SZ)-$teams-teams-$people-people.sql.gz"
sync
mv "$file" "$folder/$name"
say "Kept $name ($(wc -c < "$folder/$name") bytes)"

# Keep the last 48, and from the time before that the last one of each day, for 30 days. This
# counts files, not hours: if backups ever stop, the old ones must not disappear one by one.
find "$folder" -maxdepth 1 -name 'dockyard-*.sql.gz' | sort -r | awk -F/ '
    NR <= 48 { next }
    { day = substr($NF, 10, 10) }
    day != last && days < 30 { last = day; days++; next }
    { print }
' | while read -r old; do
    rm "$old"
    say "Removed $(basename "$old")"
done
find "$folder" -maxdepth 1 -name '.*.part' -mmin +120 -delete  # left behind by a killed pod
