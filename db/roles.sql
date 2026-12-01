-- Papéis do banco (03, 3.7). Rodar UMA vez por ambiente, como administrador do banco.
-- Idempotente. NÃO define senha: defina a senha de cada papel no console do provedor (Neon) e
-- guarde nas variáveis de ambiente (DATABASE_URL = app_runtime; DATABASE_MIGRATION_URL = app_migrator).
--
--   app_migrator : DDL. Usado só no deploy; deve ser dono do schema `public` no ambiente real:
--                  ALTER SCHEMA public OWNER TO app_migrator;
--   app_runtime  : DML nas tabelas de domínio; só SELECT e INSERT em audit_log. Sem DDL.
--   app_readonly : SELECT. Para análise e suporte.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_migrator') THEN
    CREATE ROLE app_migrator LOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime LOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_readonly') THEN
    CREATE ROLE app_readonly LOGIN;
  END IF;
END
$$;
