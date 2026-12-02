import "server-only";
import type { z } from "zod";
import type { HandlerArgs, RouteConfig } from "@/shared/http/route-core";

/**
 * Entrada única das rotas de /api/v1 (04, 4.1). O container é carregado na primeira requisição
 * (import dinâmico), não no import: o `next build` não tem as variáveis de produção.
 */
export function withRoute<
  BS extends z.ZodType = z.ZodUndefined,
  QS extends z.ZodType = z.ZodUndefined,
>(
  config: RouteConfig<BS, QS>,
  handler: (args: HandlerArgs<BS, QS>) => Promise<unknown>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const { getContainer } = await import("./container");
    return getContainer().withRoute(config, handler)(req);
  };
}

/** Casos de uso já ligados ao banco, para as rotas (import dinâmico pelo mesmo motivo). */
export async function services() {
  const { getContainer } = await import("./container");
  return getContainer().services;
}

/** Operações de sessão já ligadas ao banco (import dinâmico pelo mesmo motivo). */
export async function sessionOps() {
  const { getContainer } = await import("./container");
  const { revokeOtherSessions } = getContainer();
  return { revokeOtherSessions };
}
