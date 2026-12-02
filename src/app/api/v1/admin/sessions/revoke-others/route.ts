import { sessionOps, withRoute } from "@/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Encerrar todas as outras sessões". Ação sensível: pede sessão recente (step-up); se vencida,
 * 403 STEP_UP_REQUIRED e a tela leva a "Confirme sua identidade". Funciona também durante a
 * inscrição (a pessoa pode querer derrubar uma sessão antiga antes de terminar).
 */
export const POST = withRoute(
  {
    route: "/api/v1/admin/sessions/revoke-others",
    auth: "barber",
    allowUnenrolledStaff: true,
    stepUp: true,
    rateLimit: "sensitive",
  },
  async ({ session }) => {
    const { revokeOtherSessions } = await sessionOps();
    const revoked = await revokeOtherSessions(session!.userId, session!.sessionId);
    return { revoked };
  },
);
