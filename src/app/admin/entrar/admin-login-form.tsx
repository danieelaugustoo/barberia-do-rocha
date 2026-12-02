"use client";

import { useRouter } from "next/navigation";
import { StaffSignIn } from "./staff-sign-in";

export function AdminLoginForm({ siteKey }: { siteKey: string | null }) {
  const router = useRouter();
  return (
    <StaffSignIn
      siteKey={siteKey}
      mode="login"
      onDone={() => {
        router.replace("/admin");
        router.refresh();
      }}
    />
  );
}
