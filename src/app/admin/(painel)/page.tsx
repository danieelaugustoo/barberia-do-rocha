import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { page } from "@/components/form-styles";
import { getPageSession } from "@/server/page-session";

export const metadata: Metadata = { title: "Painel" };
export const dynamic = "force-dynamic";

/** Provisória: a tela "Hoje" é da fase 6. Já exige a inscrição concluída. */
export default async function PainelPage() {
  const session = await getPageSession();
  if (!session || session.role === "CLIENT") redirect("/admin/entrar");
  if (!session.enrolled) redirect("/admin/seguranca");
  return (
    <main className={page}>
      <h1 className="text-3xl font-semibold" data-testid="panel-title">
        Painel
      </h1>
      <p className="text-base">Você entrou como {session.name}.</p>
    </main>
  );
}
