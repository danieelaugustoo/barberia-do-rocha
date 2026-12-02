/** Mesma pessoa, mesmo balde: NFKC (largura total), minúsculas e sem espaços nas pontas. */
export function normalizeEmail(raw: string): string {
  return raw.normalize("NFKC").toLowerCase().trim();
}
