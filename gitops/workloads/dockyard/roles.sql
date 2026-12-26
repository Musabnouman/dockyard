-- Runs once, when the database's volume is still empty (the postgres image takes care of that).
-- Every program gets a login of its own, which can do only what that program needs.

\getenv owner_password OWNER_PASSWORD
\getenv api_password API_PASSWORD
\getenv backup_password BACKUP_PASSWORD

-- Owns the tables and may change them. Used for a few seconds, when a new version starts.
CREATE ROLE dockyard LOGIN PASSWORD :'owner_password';

-- The running API. It reads and writes rows. It cannot drop a table, and it cannot switch off the
-- rule that the log of changes only grows (migration 0003): both take the owner.
CREATE ROLE dockyard_api LOGIN PASSWORD :'api_password';

-- Backups. Reads everything, changes nothing.
CREATE ROLE dockyard_backup LOGIN PASSWORD :'backup_password' IN ROLE pg_read_all_data;

CREATE DATABASE dockyard OWNER dockyard;
\connect dockyard
ALTER DEFAULT PRIVILEGES FOR ROLE dockyard
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dockyard_api;
