"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJson } from "@/components/auth-client";
import * as styles from "@/components/form-styles";

export function PanelSignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      className={styles.linkButton}
      onClick={async () => {
        setBusy(true);
        await postJson("/api/auth/sign-out", {}).catch(() => undefined);
        router.replace("/admin/entrar");
        router.refresh();
      }}
    >
      {busy ? "Saindo…" : "Sair"}
    </button>
  );
}
