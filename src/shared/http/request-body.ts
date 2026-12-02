import { DomainError } from "../errors";

export const MAX_BODY_BYTES = 16 * 1024;

/**
 * Lê o corpo como JSON com teto de tamanho, sem carregar corpos gigantes: aborta a leitura assim
 * que passa do limite. Sem corpo devolve undefined. Não-JSON é 415; JSON quebrado é 400.
 */
export async function readJsonBody(req: Request, maxBytes = MAX_BODY_BYTES): Promise<unknown> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new DomainError("PAYLOAD_TOO_LARGE");

  const reader = req.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new DomainError("PAYLOAD_TOO_LARGE");
    }
    chunks.push(value);
  }
  if (size === 0) return undefined;

  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    throw new DomainError("UNSUPPORTED_MEDIA_TYPE");
  }
  try {
    return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
  } catch {
    throw new DomainError("VALIDATION_FAILED");
  }
}
