import type { ErrorCode } from "../errors";
import { CATALOG } from "./problem-catalog";

export type FieldError = { field: string; message: string };
export type ProblemBody = {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail: string;
  requestId?: string;
  errors?: FieldError[];
};

/** "30 segundos", "5 minutos", "1 hora": para o texto de "tente de novo em ...". */
export function formatWait(seconds: number): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (seconds < 60) return plural(seconds, "segundo", "segundos");
  if (seconds < 3600) return plural(Math.ceil(seconds / 60), "minuto", "minutos");
  return plural(Math.ceil(seconds / 3600), "hora", "horas");
}

function fill(template: string, meta: Record<string, unknown>): string | null {
  let missing = false;
  const text = template.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const value =
      key === "tempo" && typeof meta.retryAfterSeconds === "number"
        ? formatWait(meta.retryAfterSeconds)
        : meta[key];
    if (value === undefined || value === null) missing = true;
    return String(value);
  });
  return missing ? null : text;
}

/**
 * Corpo e status de um erro (RFC 9457). O `detail` vem só do catálogo: `meta` preenche placeholders
 * mas nada técnico (SQL, stack) chega ao usuário.
 */
export function problemFor(
  code: ErrorCode,
  meta: Record<string, unknown> = {},
  requestId?: string,
  errors?: FieldError[],
): { status: number; body: ProblemBody } {
  const entry = CATALOG[code];
  const detail = fill(entry.detail, meta) ?? entry.fallback ?? entry.detail;
  const body: ProblemBody = {
    type: entry.type,
    title: entry.title,
    status: entry.status,
    code,
    detail,
  };
  if (requestId) body.requestId = requestId;
  if (errors && errors.length > 0) body.errors = errors;
  return { status: entry.status, body };
}
