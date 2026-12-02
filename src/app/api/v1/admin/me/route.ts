import { withRoute } from "@/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Quem sou eu (funcionário). Exige a inscrição concluída (senha trocada, app autenticador e
 * passkey): sem ela, 403 ENROLLMENT_REQUIRED. É também a sonda dos testes dessa regra.
 */
export const GET = withRoute(
  { route: "/api/v1/admin/me", auth: "barber", rateLimit: "read" },
  async ({ session }) => {
    const me = session!;
    return { id: me.userId, name: me.name, role: me.role, enrolled: me.enrolled };
  },
);
