-- Privilégio mínimo (03, 3.7). Pré-requisito: db/roles.sql já executado no ambiente.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO app_runtime, app_readonly;--> statement-breakpoint

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_runtime;--> statement-breakpoint
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;--> statement-breakpoint

-- audit_log é append-only: o runtime só insere e lê.
REVOKE UPDATE, DELETE, TRUNCATE ON "audit_log" FROM app_runtime;--> statement-breakpoint

-- Tabelas e sequências criadas por migrations futuras (pelo papel que roda a migration) já nascem
-- com esses privilégios. Tabela append-only nova precisa de REVOKE explícito, como acima.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_runtime;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO app_readonly;
