"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { OtpInput } from "@/components/OtpInput";
import { authClient, postJson } from "@/components/auth-client";
import * as styles from "@/components/form-styles";
import { StaffSignIn } from "../../entrar/staff-sign-in";
import { copy } from "./copy";

export type Missing = "PASSWORD_CHANGE" | "TOTP" | "PASSKEY";
const ORDER: Missing[] = ["PASSWORD_CHANGE", "TOTP", "PASSKEY"];
const MIN_PASSWORD = 12;

type Passkey = { id: string; name?: string | null; createdAt?: string | Date | null };

function Alert({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <p id={id} role="alert" className={styles.errorBox}>
      <span aria-hidden="true">⚠ </span>
      {children}
    </p>
  );
}

function PasswordStep({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (next.length < MIN_PASSWORD) return setError(copy.passwordTooShort);
    if (next !== again) return setError(copy.passwordMismatch);
    setBusy(true);
    setError(null);
    try {
      const res = await postJson<{ code?: string }>("/api/auth/change-password", {
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: true,
      });
      if (res.ok) return onDone();
      if (res.status === 429) setError(copy.rateLimited);
      else if (res.data.code === "PASSWORD_COMPROMISED") setError(copy.passwordCompromised);
      else if (res.data.code === "PASSWORD_UNCHANGED") setError(copy.passwordUnchanged);
      else if (res.data.code === "INVALID_PASSWORD") setError(copy.passwordWrong);
      else setError(copy.generic);
    } catch {
      setError(copy.generic);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-base">{copy.passwordHelp}</p>
      <div className="space-y-2">
        <label htmlFor="pw-current" className={styles.label}>
          {copy.currentPassword}
        </label>
        <input
          id="pw-current"
          type="password"
          autoComplete="current-password"
          maxLength={128}
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className={styles.input}
        />
      </div>
      <div className="space-y-2">
        <label htmlFor="pw-new" className={styles.label}>
          {copy.newPassword}
        </label>
        <input
          id="pw-new"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          required
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className={styles.input}
        />
      </div>
      <div className="space-y-2">
        <label htmlFor="pw-again" className={styles.label}>
          {copy.confirmPassword}
        </label>
        <input
          id="pw-again"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          required
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          className={styles.input}
        />
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <button type="submit" disabled={busy} className={styles.buttonPrimary}>
        {busy ? copy.passwordSaving : copy.passwordSubmit}
      </button>
    </form>
  );
}

function secretOf(uri: string): string {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function TotpStep({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [setup, setSetup] = useState<{ uri: string; backupCodes: string[] } | null>(null);
  const [saved, setSaved] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await postJson<{ totpURI?: string; backupCodes?: string[]; code?: string }>(
        "/api/auth/two-factor/enable",
        { password },
      );
      if (res.ok && res.data.totpURI) {
        setSetup({ uri: res.data.totpURI, backupCodes: res.data.backupCodes ?? [] });
        setPassword("");
      } else if (res.status === 429) setError(copy.rateLimited);
      else if (res.data.code === "INVALID_PASSWORD") setError(copy.passwordWrong);
      else setError(copy.generic);
    } catch {
      setError(copy.generic);
    } finally {
      setBusy(false);
    }
  }

  async function verify(value: string) {
    if (busy) return;
    if (!saved) return setError(copy.totpNeedSaved);
    setBusy(true);
    setError(null);
    try {
      const res = await postJson("/api/auth/two-factor/verify-totp", { code: value });
      if (res.ok) return onDone();
      setCode("");
      setError(res.status === 429 ? copy.rateLimited : copy.totpWrong);
    } catch {
      setError(copy.generic);
    } finally {
      setBusy(false);
    }
  }

  if (!setup)
    return (
      <form onSubmit={start} noValidate className="space-y-4">
        <p className="text-base">{copy.totpIntro}</p>
        <div className="space-y-2">
          <label htmlFor="totp-password" className={styles.label}>
            {copy.totpPasswordLabel}
          </label>
          <input
            id="totp-password"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={styles.input}
          />
        </div>
        {error ? <Alert>{error}</Alert> : null}
        <button type="submit" disabled={busy} className={styles.buttonPrimary}>
          {copy.totpStart}
        </button>
      </form>
    );

  const secret = secretOf(setup.uri);
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3 className="text-lg font-semibold">{copy.totpSecretLabel}</h3>
        <p className="text-base">{copy.totpSecretHelp}</p>
        <p className="break-all font-mono text-lg" data-testid="totp-secret">
          {secret}
        </p>
        <a
          href={setup.uri}
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          {copy.totpOpenLink}
        </a>
      </div>
      <div className="space-y-2">
        <h3 className="text-lg font-semibold">{copy.recoveryTitle}</h3>
        <p className="text-base">{copy.recoveryHelp}</p>
        <ul data-testid="recovery-codes" className="grid grid-cols-2 gap-2 font-mono text-base">
          {setup.backupCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex min-h-11 items-start gap-3">
          <input
            id="recovery-saved"
            type="checkbox"
            checked={saved}
            onChange={(e) => setSaved(e.target.checked)}
            className="mt-1 size-6 shrink-0 accent-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          />
          <label htmlFor="recovery-saved" className="text-base">
            {copy.recoverySaved}
          </label>
        </div>
      </div>
      <OtpInput
        value={code}
        onChange={setCode}
        onComplete={verify}
        disabled={busy}
        label={copy.totpCodeLabel}
        describedBy={error ? "totp-status" : undefined}
        invalid={Boolean(error)}
      />
      {error ? <Alert id="totp-status">{error}</Alert> : null}
      <button
        type="button"
        disabled={busy || code.length !== 6}
        onClick={() => verify(code)}
        className={styles.buttonPrimary}
      >
        {busy ? copy.totpVerifying : copy.totpVerify}
      </button>
    </div>
  );
}

function PasskeyStep({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("Meu aparelho");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authClient.passkey.addPasskey({ name: name.trim() || "Meu aparelho" });
      if (res?.error) setError(copy.passkeyFailed);
      else onDone();
    } catch {
      setError(copy.passkeyFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={add} noValidate className="space-y-4">
      <p className="text-base">{copy.passkeyIntro}</p>
      <div className="space-y-2">
        <label htmlFor="passkey-name" className={styles.label}>
          {copy.passkeyNameLabel}
        </label>
        <input
          id="passkey-name"
          type="text"
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={styles.input}
        />
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <button type="submit" disabled={busy} className={styles.buttonPrimary}>
        {busy ? copy.passkeyAdding : copy.passkeyAdd}
      </button>
    </form>
  );
}

function Sessions({ email, siteKey }: { email: string; siteKey: string | null }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [stepUp, setStepUp] = useState(false);

  const revoke = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await postJson<{ revoked?: number; code?: string }>(
        "/api/v1/admin/sessions/revoke-others",
        {},
      );
      if (res.ok) {
        setStepUp(false);
        setMessage({ text: copy.revoked(res.data.revoked ?? 0), error: false });
      } else if (res.data.code === "STEP_UP_REQUIRED") setStepUp(true);
      else
        setMessage({
          text: res.status === 429 ? copy.rateLimited : copy.revokeFailed,
          error: true,
        });
    } catch {
      setMessage({ text: copy.revokeFailed, error: true });
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <section aria-labelledby="sessions-title" className="space-y-3">
      <h2 id="sessions-title" className="text-xl font-semibold">
        {copy.sessionsTitle}
      </h2>
      <p className="text-base">{copy.sessionsText}</p>
      {stepUp ? (
        <div className="space-y-3 rounded-md border-2 border-foreground p-4" data-testid="step-up">
          <h3 className="text-lg font-semibold">{copy.stepUpTitle}</h3>
          <StaffSignIn siteKey={siteKey} mode="reauth" email={email} onDone={revoke} />
        </div>
      ) : (
        <button type="button" onClick={revoke} disabled={busy} className={styles.buttonSecondary}>
          {busy ? copy.revoking : copy.revokeOthers}
        </button>
      )}
      {message ? (
        message.error ? (
          <Alert>{message.text}</Alert>
        ) : (
          <p role="status" className="text-base" data-testid="revoke-result">
            {message.text}
          </p>
        )
      ) : null}
    </section>
  );
}

export function EnrollmentWizard({
  missing,
  email,
  siteKey,
}: {
  missing: Missing[];
  email: string;
  siteKey: string | null;
}) {
  const router = useRouter();
  const [passkeys, setPasskeys] = useState<Passkey[]>([]);
  const current = ORDER.find((s) => missing.includes(s));
  const refresh = () => router.refresh();

  useEffect(() => {
    let cancelled = false;
    authClient.passkey
      .listUserPasskeys()
      .then((r) => {
        if (!cancelled) setPasskeys((r?.data as Passkey[] | null) ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [missing]);

  return (
    <div className="space-y-8">
      {current ? (
        <section aria-labelledby="step-title" className="space-y-4">
          <p className={styles.hint}>{copy.step(ORDER.indexOf(current) + 1, ORDER.length)}</p>
          <h2 id="step-title" className="text-2xl font-semibold">
            {current === "PASSWORD_CHANGE"
              ? copy.passwordTitle
              : current === "TOTP"
                ? copy.totpTitle
                : copy.passkeyTitle}
          </h2>
          {current === "PASSWORD_CHANGE" ? <PasswordStep onDone={refresh} /> : null}
          {current === "TOTP" ? <TotpStep onDone={refresh} /> : null}
          {current === "PASSKEY" ? <PasskeyStep onDone={refresh} /> : null}
        </section>
      ) : (
        <section aria-labelledby="done-title" className="space-y-3">
          <h2 id="done-title" className="text-2xl font-semibold" data-testid="enrolled">
            {copy.doneTitle}
          </h2>
          <p className="text-base">{copy.doneText}</p>
          <a href="/admin" className={`${styles.buttonPrimary} no-underline`}>
            {copy.goToPanel}
          </a>
        </section>
      )}

      <section aria-labelledby="passkeys-title" className="space-y-2">
        <h2 id="passkeys-title" className="text-xl font-semibold">
          {copy.passkeysTitle}
        </h2>
        {passkeys.length === 0 ? (
          <p className="text-base">{copy.noPasskeys}</p>
        ) : (
          <ul className="space-y-1 text-base" data-testid="passkey-list">
            {passkeys.map((p) => (
              <li key={p.id}>{p.name || "Passkey"}</li>
            ))}
          </ul>
        )}
      </section>

      <Sessions email={email} siteKey={siteKey} />
    </div>
  );
}
