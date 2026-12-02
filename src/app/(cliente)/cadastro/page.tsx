import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { page } from "@/components/form-styles";
import { getPageSession } from "@/server/page-session";
import { copy } from "./copy";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: copy.pageTitle, robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function CadastroPage() {
  const session = await getPageSession();
  if (!session) redirect("/entrar");
  if (session.profileComplete) redirect("/perfil");
  return (
    <section className={page}>
      <h1 className="text-3xl font-semibold">{copy.title}</h1>
      <p className="text-base">{copy.intro}</p>
      <ProfileForm initialName="" />
    </section>
  );
}
