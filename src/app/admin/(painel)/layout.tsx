import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPageSession } from "@/server/page-session";
import { PanelSignOut } from "./panel-sign-out";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Área do painel: sem sessão (ou de cliente), vai para /admin/entrar. Experiência do usuário; a
 * proteção real está em cada rota e na camada de dados (05, 5.7). Quem ainda não concluiu a
 * inscrição é mandado para /admin/seguranca pelas páginas (não aqui, para não criar laço).
 */
export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const session = await getPageSession();
  if (!session || session.role === "CLIENT") redirect("/admin/entrar");
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-x-6 border-b border-foreground/30 px-4">
        <nav aria-label="Painel" className="flex flex-1 items-center gap-x-6">
          <Link href="/admin" className="inline-flex min-h-11 items-center text-base font-medium">
            Painel
          </Link>
          <Link
            href="/admin/seguranca"
            className="inline-flex min-h-11 items-center text-base underline underline-offset-4"
          >
            Segurança
          </Link>
        </nav>
        <PanelSignOut />
      </header>
      {children}
    </div>
  );
}
