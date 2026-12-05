#!/bin/sh
set -eu
app_password=$(cat /run/secrets/db_password)
psql -v ON_ERROR_STOP=1 --username postgres --dbname dropmyinfo --set=app_password="$app_password" <<'SQL'
SELECT format('CREATE ROLE dropmyinfo LOGIN PASSWORD %L', :'app_password') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='dropmyinfo')\gexec
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
GRANT CONNECT, CREATE ON DATABASE dropmyinfo TO dropmyinfo;
ALTER SCHEMA public OWNER TO dropmyinfo;
SQL
