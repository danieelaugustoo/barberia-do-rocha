export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lê process.env direto (só dado público) para o `next build` não exigir as variáveis de produção.
/**
 * Substituto local do siteverify do Turnstile, só para E2E e desenvolvimento. Existe quando
 * TURNSTILE_VERIFY_URL está configurada; essa variável é proibida em produção (validação do
 * ambiente), então lá a rota responde 404. (Não dá para usar `NODE_ENV`: o build de produção o
 * fixa em "production" no código do servidor, inclusive no E2E.) O token `stub-token` passa;
 * qualquer outro falha.
 */
export async function POST(req: Request) {
  if (!process.env.TURNSTILE_VERIFY_URL) return new Response(null, { status: 404 });
  const type = req.headers.get("content-type") ?? "";
  let response: unknown;
  if (type.includes("application/json")) {
    response = ((await req.json().catch(() => null)) as { response?: unknown } | null)?.response;
  } else {
    response = (await req.formData().catch(() => null))?.get("response");
  }
  const ok = response === "stub-token";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return Response.json({
    success: ok,
    hostname: new URL(appUrl).hostname,
    action: "login",
    ...(ok ? {} : { "error-codes": ["invalid-input-response"] }),
  });
}
