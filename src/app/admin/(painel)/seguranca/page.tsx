import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { page } from "@/components/form-styles";
import { getEnrollmentMissing, getPageSession } from "@/server/page-session";
import { copy } from "./copy";
import { EnrollmentWizard } from "./enrollment-wizard";

export const metadata: Metadata = { title: copy.pageTitle };
export const dynamic = "force-dynamic";

export default async function SegurancaPage() {
  const session = await getPageSession();
  if (!session || session.role === "CLIENT") redirect("/admin/entrar");
  const missing = (await getEnrollmentMissing()) ?? [];
  const siteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    (process.env.NODE_ENV === "production" ? null : "stub");
  return (
    <main className={page}>
      <h1 className="text-3xl font-semibold">{copy.title}</h1>
      {missing.length > 0 ? <p className="text-base">{copy.intro}</p> : null}
      <EnrollmentWizard missing={missing} email={session.email} siteKey={siteKey} />
    </main>
  );
}
