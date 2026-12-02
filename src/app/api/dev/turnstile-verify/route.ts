export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lê process.env direto (só dado público) para o `next build` não exigir as variáveis de produção.
/**
 * Substituto local do siteverify do Turnstile, só para E2E e desenvolvimento. Em produção não
 * existe (404). O token `stub-token` passa; qualquer outro falha.
 */
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const form = await req.formData().catch(() => null);
  const json = form ? null : await req.json().catch(() => null);
  const response = form?.get("response") ?? (json as { response?: string } | null)?.response;
  const ok = response === "stub-token";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return Response.json({
    success: ok,
    hostname: new URL(appUrl).hostname,
    action: "login",
    ...(ok ? {} : { "error-codes": ["invalid-input-response"] }),
  });
}
