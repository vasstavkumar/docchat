-- Run once in the Neon SQL editor as the project owner, then use this role in DATABASE_URL.
-- The owner connection goes in MIGRATION_DATABASE_URL. The API refuses to start if DATABASE_URL can bypass RLS.
CREATE ROLE docchat_app LOGIN PASSWORD 'replace-with-a-long-random-password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT USAGE ON SCHEMA public TO docchat_app;
