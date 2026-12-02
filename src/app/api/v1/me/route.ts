import { withRoute } from "@/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Quem sou eu: só o que a tela precisa, tirado da sessão (sem consulta extra ao banco). */
export const GET = withRoute(
  { route: "/api/v1/me", auth: "client", allowIncompleteProfile: true, rateLimit: "read" },
  async ({ session }) => {
    const me = session!;
    return {
      id: me.userId,
      name: me.name,
      email: me.email,
      role: me.role,
      profileComplete: me.profileComplete,
    };
  },
);
