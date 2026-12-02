import { ProfileInput } from "@/modules/clients";
import { services, withRoute } from "@/server/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Completa o cadastro (nome, WhatsApp, termos). O dono é sempre o usuário da sessão. */
export const POST = withRoute(
  {
    route: "/api/v1/me/profile",
    auth: "client",
    allowIncompleteProfile: true,
    rateLimit: "profile",
    body: ProfileInput,
  },
  async ({ session, body, ctx }) => {
    const { completeProfile } = await services();
    return completeProfile(
      {
        userId: session!.userId,
        name: body.name,
        phone: body.phone,
        marketingOptIn: body.marketingOptIn,
      },
      ctx.clock.now(),
    );
  },
);
