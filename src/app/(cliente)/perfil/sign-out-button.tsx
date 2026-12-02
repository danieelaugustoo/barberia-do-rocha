"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import * as styles from "@/components/form-styles";
import { copy } from "./copy";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      if (!res.ok) throw new Error("sign-out");
      await res.text();
      router.replace("/entrar");
      router.refresh();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" onClick={signOut} disabled={busy} className={styles.buttonSecondary}>
        {busy ? copy.signingOut : copy.signOut}
      </button>
      {failed ? (
        <p role="alert" className={styles.errorBox}>
          <span aria-hidden="true">⚠ </span>
          {copy.signOutFailed}
        </p>
      ) : null}
    </div>
  );
}
