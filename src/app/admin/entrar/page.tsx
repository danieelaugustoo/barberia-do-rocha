import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { page } from "@/components/form-styles";
import { getPageSession } from "@/server/page-session";
import { AdminLoginForm } from "./admin-login-form";
import { copy } from "./copy";

export const metadata: Metadata = {
  title: copy.pageTitle,
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function AdminEntrarPage() {
  const session = await getPageSession();
  if (session && session.role !== "CLIENT") redirect("/admin");
  const siteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    (process.env.NODE_ENV === "production" ? null : "stub");
  return (
    <main className={page}>
      <h1 className="text-3xl font-semibold">{copy.title}</h1>
      <AdminLoginForm siteKey={siteKey} />
    </main>
  );
}
