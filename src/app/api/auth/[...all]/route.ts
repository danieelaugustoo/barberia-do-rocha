export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Import dinâmico: o container valida o ambiente ao ser carregado, e o `next build` não tem as
// variáveis de produção. Na primeira requisição o app falha rápido se faltar alguma.
async function handle(req: Request) {
  const { getContainer } = await import("@/server/container");
  return getContainer().handleAuthRequest(req);
}
export { handle as GET, handle as POST };
