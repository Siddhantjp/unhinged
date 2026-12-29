#!/bin/bash
# A local stand-in for Supabase: real Postgres, real PostgREST, real auth server, and a small storage server that obeys the same policies.
R=$(cd "$(dirname "$0")/.." && pwd); S=${STACK_DIR:?set STACK_DIR to a folder holding the postgrest and supabase auth binaries}; D=/tmp/pgdata; B=/usr/lib/postgresql/16/bin; export PGHOST=/tmp PGPORT=5544
pkill -x auth; pkill -x postgrest; pkill -f storage-shim; sleep 1
[ -f $D/postmaster.pid ] && su postgres -c "$B/pg_ctl -D $D -m immediate stop" >/dev/null 2>&1
rm -rf /tmp/pgdata; mkdir -p $D && chown postgres $D && su postgres -c "$B/initdb -D $D -A trust -U postgres" >/dev/null && su postgres -c "$B/pg_ctl -w -D $D -o '-p 5544 -k /tmp' -l /tmp/pg.log start" >/dev/null
psql -qU postgres -v ON_ERROR_STOP=1 <<'Q'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;
create role supabase_auth_admin login createrole superuser; create schema auth authorization supabase_auth_admin; alter role supabase_auth_admin set search_path = auth;
create schema storage; grant usage on schema auth, storage, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, mime text, unique (bucket_id, name));
alter table storage.objects enable row level security; grant select, insert, delete on storage.objects to authenticated, anon;
Q
SECRET=local-secret-local-secret-local-secret-1234
( cd $S && GOTRUE_DB_DRIVER=postgres DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:5544/postgres?sslmode=disable" GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin@127.0.0.1:5544/postgres?sslmode=disable" GOTRUE_DB_MIGRATIONS_PATH=$S/migrations API_EXTERNAL_URL=http://127.0.0.1:9999 GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=9999 GOTRUE_SITE_URL=http://localhost:4180 GOTRUE_JWT_SECRET=$SECRET GOTRUE_JWT_EXP=3600 GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_PASSWORD_MIN_LENGTH=8 GOTRUE_RATE_LIMIT_HEADER= setsid ./auth >/tmp/auth.log 2>&1 & )
for i in $(seq 40); do curl -sf http://127.0.0.1:9999/health >/dev/null && break; sleep .5; done
psql -qU postgres -v ON_ERROR_STOP=1 -c "create or replace function auth.uid() returns uuid language sql stable as \$\$ select nullif(current_setting('request.jwt.claims', true)::jsonb->>'sub','')::uuid \$\$; grant execute on function auth.uid() to public;" 
for f in $R/supabase/1-setup.sql; do psql -qU postgres -v ON_ERROR_STOP=1 -f $f || exit 1; done
cat > /tmp/prest.conf <<Q
db-uri = "postgres://authenticator@127.0.0.1:5544/postgres"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 3001
Q
( setsid $S/postgrest /tmp/prest.conf >/tmp/prest.log 2>&1 & )
( cd $R && SECRET=$SECRET setsid node tests/storage-shim.mjs >/tmp/shim.log 2>&1 & )
sleep 2; psql -qU postgres -c "update public.settings set value = 'true' where key = 'review_required'" # the walkthrough covers the review desk
psql -qU postgres -c "insert into public.invites values ('PILOT',1000,'tests')"; curl -s -o /dev/null -w "gateway %{http_code}\n" http://127.0.0.1:54321/auth/v1/health
for i in 1 2 3; do curl -s -o /dev/null -X POST http://127.0.0.1:54321/auth/v1/signup -H "content-type: application/json" -d "{\"email\":\"warm$i@test.dev\",\"password\":\"correct-horse-9\"}"; done
