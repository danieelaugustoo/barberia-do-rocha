// Cria admin ou barbeiro: `pnpm admin:create --email x@y.com --name "Nome" --role ADMIN|BARBER`.
// Imprime a senha provisória UMA vez. Não há outro caminho para criar funcionário.
import { drizzle } from "drizzle-orm/node-postgres";
import { hashPassword } from "better-auth/crypto";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { DomainError } from "../src/shared/errors";
import { createStaffUser } from "../src/modules/auth/application/staff-bootstrap";
import * as schema from "../src/shared/db/schema";
import { assertCreateAllowed, parseCreateArgs } from "./admin-create-lib";

async function main() {
  const args = parseCreateArgs(process.argv.slice(2));
  assertCreateAllowed({
    databaseUrl: process.env.DATABASE_URL,
    nodeEnv: process.env.NODE_ENV,
    allow: process.env.ALLOW_STAFF_CREATE,
  });
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    const { bootstrapPassword } = await createStaffUser(
      {
        db: drizzle(pool, { schema }),
        hashPassword,
        random: (n) => new Uint8Array(randomBytes(n)),
        hmacSecret: process.env.IP_HASH_SECRET ?? "cli-sem-ip",
      },
      args,
    );
    console.log(`Funcionário criado (${args.role}).`);
    console.log(`Senha provisória (aparece só agora): ${bootstrapPassword}`);
    console.log(
      "No primeiro acesso a senha deve ser trocada e a inscrição (app autenticador e passkey) concluída.",
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // Só uma mensagem curta: nada de pilha com parâmetros da consulta (dado pessoal).
  if (error instanceof DomainError)
    console.error("Não criado: e-mail já cadastrado ou dados inválidos.");
  else if (error instanceof Error && error.name !== "DrizzleQueryError")
    console.error(error.message);
  else console.error("Falha ao criar o funcionário.");
  process.exit(1);
});
