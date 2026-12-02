import pino, { type DestinationStream } from "pino";

/** O mínimo que o app usa do logger (o pino satisfaz; testes passam um falso). */
export interface AppLogger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

// Dado pessoal e credencial nunca vão para o log (CLAUDE.md, LGPD). `*.x` cobre um nível de aninhamento.
const REDACT = [
  "email",
  "phone",
  "password",
  "cookie",
  "authorization",
  "*.email",
  "*.phone",
  "*.password",
  "*.cookie",
  "*.authorization",
  "req.headers.cookie",
  "req.headers.authorization",
  "headers.cookie",
  "headers.authorization",
];

export function createLogger(
  opts: { destination?: DestinationStream; level?: string } = {},
): AppLogger {
  const logger = pino(
    { level: opts.level ?? "info", redact: { paths: REDACT, censor: "[Redacted]" } },
    opts.destination,
  );
  return logger as unknown as AppLogger;
}
