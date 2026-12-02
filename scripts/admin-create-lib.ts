import { parseArgs } from "node:util";
import { z } from "zod";

const Args = z.strictObject({
  email: z.email().max(254),
  name: z.string().trim().min(2).max(80),
  role: z.enum(["ADMIN", "BARBER"]),
});
export type CreateArgs = z.infer<typeof Args>;

/**
 * Argumentos de `pnpm admin:create`. `--role CLIENT` (ou qualquer outro valor) é recusado. O erro
 * lista só os NOMES dos campos inválidos, nunca os valores (e-mail é dado pessoal).
 */
export function parseCreateArgs(argv: string[]): CreateArgs {
  const { values } = parseArgs({
    args: argv,
    options: {
      email: { type: "string" },
      name: { type: "string" },
      role: { type: "string" },
    },
    strict: true,
  });
  const result = Args.safeParse(values);
  if (!result.success) {
    const fields = [
      ...new Set(
        result.error.issues.flatMap((i) => (i.path.length ? i.path.map(String) : ["argumentos"])),
      ),
    ];
    throw new Error(
      `Argumentos inválidos: ${fields.join(", ")}. Use --email, --name e --role ADMIN|BARBER.`,
    );
  }
  return result.data;
}

/**
 * Criar funcionário só em banco local ou com autorização explícita: banco que não é local, e
 * qualquer execução com NODE_ENV=production, exigem `ALLOW_STAFF_CREATE` definida.
 */
export function assertCreateAllowed(env: {
  databaseUrl: string | undefined;
  nodeEnv: string | undefined;
  allow: string | undefined;
}): void {
  if (!env.databaseUrl) throw new Error("DATABASE_URL não definida.");
  let host: string;
  try {
    host = new URL(env.databaseUrl).hostname;
  } catch {
    throw new Error("DATABASE_URL inválida.");
  }
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  const allowed = Boolean(env.allow);
  if ((!local || env.nodeEnv === "production") && !allowed)
    throw new Error(
      "Recusado: banco não local ou NODE_ENV=production exigem ALLOW_STAFF_CREATE definida (confirme que é de propósito).",
    );
}
