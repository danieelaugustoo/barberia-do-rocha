-- Correções da revisão final da fase 1 (I4 e I8). Pré-requisito: db/roles.sql executado.

-- I4: o papel de análise/suporte lê dados de cliente, mas NÃO tokens de sessão, hash de senha,
-- segredos 2FA, códigos de verificação nem chaves de passkey.
REVOKE SELECT ON "session", "account", "verification", "two_factor", "passkey" FROM app_readonly;--> statement-breakpoint

-- I8: privilégios padrão explícitos para o papel que cria as tabelas (app_migrator), valendo mesmo
-- que esta migration seja executada por um administrador em vez do próprio migrator.
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO app_runtime;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE app_migrator IN SCHEMA public GRANT SELECT ON TABLES TO app_readonly;
