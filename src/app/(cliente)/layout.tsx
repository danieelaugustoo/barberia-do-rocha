import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getPageSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Área do cliente: sem sessão, vai para /entrar. Isto é experiência do usuário; a proteção real
 * está em cada rota e na camada de dados (05, 5.7). Quem completa o perfil é decidido pelas páginas.
 */
export default async function ClienteLayout({ children }: { children: React.ReactNode }) {
  const session = await getPageSession();
  if (!session) redirect("/entrar");
  return <div className="flex flex-1 flex-col">{children}</div>;
}
