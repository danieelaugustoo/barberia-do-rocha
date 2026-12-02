import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { page } from "@/components/form-styles";
import { getPageSession } from "@/server/page-session";
import { copy } from "./copy";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: copy.pageTitle, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function EntrarPage() {
  // Quem já tem sessão vai direto para a área do cliente (que decide entre /cadastro e /perfil).
  // Só cliente: funcionário com sessão que abre /entrar não pode cair num laço com /perfil.
  if ((await getPageSession())?.role === "CLIENT") redirect("/perfil");
  // Lida no servidor, na requisição: nada de variável inlinada no build. Fora de produção, sem
  // chave configurada, usa a chave de teste; em produção sem chave, o formulário avisa.
  const siteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    (process.env.NODE_ENV === "production" ? null : "stub");
  return (
    <main className={page}>
      <h1 className="text-3xl font-semibold">{copy.title}</h1>
      <LoginForm siteKey={siteKey} />
    </main>
  );
}
