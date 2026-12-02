import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { page } from "@/components/form-styles";
import { getPageSession } from "@/server/page-session";
import { copy } from "./copy";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = { title: copy.pageTitle, robots: { index: false } };
export const dynamic = "force-dynamic";

/** Provisória: nome, e-mail e "Sair". A tela real (plano, privacidade, preferências) é da fase 3/6. */
export default async function PerfilPage() {
  const session = await getPageSession();
  if (!session) redirect("/entrar");
  if (session.role !== "CLIENT") redirect("/entrar");
  if (!session.profileComplete) redirect("/cadastro");
  return (
    <section className={page}>
      <h1 className="text-3xl font-semibold">{copy.title}</h1>
      <dl className="space-y-3 text-base">
        <div>
          <dt className="font-medium">{copy.name}</dt>
          <dd data-testid="profile-name">{session.name}</dd>
        </div>
        <div>
          <dt className="font-medium">{copy.email}</dt>
          <dd>{session.email}</dd>
        </div>
      </dl>
      <SignOutButton />
    </section>
  );
}
