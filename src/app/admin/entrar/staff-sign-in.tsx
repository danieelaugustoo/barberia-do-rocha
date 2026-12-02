"use client";

import { useRef, useState, type FormEvent } from "react";
import { OtpInput } from "@/components/OtpInput";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { authClient, postJson, type JsonResult } from "@/components/auth-client";
import * as styles from "@/components/form-styles";
import { formatWait } from "@/app/(public)/entrar/format";
import { copy } from "./copy";

type Step = "credentials" | "totp" | "recovery";

type Props = {
  siteKey: string | null;
  /** `reauth`: confirmar a identidade de quem já está logado (e-mail fixo, texto próprio). */
  mode: "login" | "reauth";
  email?: string;
  onDone: () => void;
};

/** Entrada de funcionário: passkey (principal) ou senha + código do app, ou código de recuperação. */
export function StaffSignIn({ siteKey, mode, email: fixedEmail, onDone }: Props) {
  const [step, setStep] = useState<Step>("credentials");
  const [email, setEmail] = useState(fixedEmail ?? "");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [tokenKey, setTokenKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeBox = useRef<HTMLDivElement>(null);

  function describe(res: JsonResult, fallback: string): string {
    if (res.status === 429)
      return copy.rateLimited(res.retryAfter ? formatWait(res.retryAfter) : "alguns minutos");
    if (res.status === 503) return copy.unavailable;
    if (res.status === 400 || res.status === 403) {
      const code = (res.data as { code?: string }).code;
      if (code === "CAPTCHA_VERIFICATION_FAILED" || code === "MISSING_RESPONSE")
        return copy.captchaFailed;
    }
    return fallback;
  }

  async function submitCredentials(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!token) return setError(copy.captchaMissing);
    setBusy(true);
    setError(null);
    try {
      const res = await postJson<{ twoFactorRedirect?: boolean }>(
        "/api/auth/sign-in/email",
        { email: email.trim(), password },
        { "x-captcha-response": token },
      );
      if (!res.ok) return setError(describe(res, copy.wrongCredentials));
      setPassword("");
      if (res.data.twoFactorRedirect) {
        setStep("totp");
        setTimeout(() => codeBox.current?.querySelector("input")?.focus(), 0);
        return;
      }
      onDone(); // ainda sem app autenticador: entra e a inscrição guia o resto
    } catch {
      setError(copy.generic);
    } finally {
      setToken(null);
      setTokenKey((k) => k + 1);
      setBusy(false);
    }
  }

  async function verify(value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const recovery = step === "recovery";
      const res = await postJson(
        recovery ? "/api/auth/two-factor/verify-backup-code" : "/api/auth/two-factor/verify-totp",
        { code: value },
      );
      if (res.ok) return onDone();
      setCode("");
      setError(describe(res, recovery ? copy.wrongRecovery : copy.wrongTotp));
    } catch {
      setError(copy.generic);
    } finally {
      setBusy(false);
    }
  }

  async function withPasskey() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authClient.signIn.passkey();
      if (res?.error) setError(copy.passkeyFailed);
      else onDone();
    } catch {
      setError(copy.passkeyFailed);
    } finally {
      setBusy(false);
    }
  }

  const status = error ? (
    <p id="staff-status" role="alert" className={styles.errorBox}>
      <span aria-hidden="true">⚠ </span>
      {error}
    </p>
  ) : null;

  return (
    <div className="space-y-6">
      {mode === "reauth" ? <p className="text-base">{copy.reauthIntro}</p> : null}
      {step === "credentials" ? (
        <>
          <button
            type="button"
            onClick={withPasskey}
            disabled={busy}
            className={styles.buttonPrimary}
          >
            {busy ? copy.passkeyWorking : copy.passkey}
          </button>
          <p className={styles.hint}>{copy.or}</p>
          <form onSubmit={submitCredentials} noValidate className="space-y-4">
            {mode === "login" ? (
              <div className="space-y-2">
                <label htmlFor="staff-email" className={styles.label}>
                  {copy.emailLabel}
                </label>
                <input
                  id="staff-email"
                  name="email"
                  type="email"
                  autoComplete="username webauthn"
                  inputMode="email"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={254}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={styles.input}
                />
              </div>
            ) : null}
            <div className="space-y-2">
              <label htmlFor="staff-password" className={styles.label}>
                {copy.passwordLabel}
              </label>
              <input
                id="staff-password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={128}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={styles.input}
              />
            </div>
            {status}
            <button type="submit" disabled={busy} className={styles.buttonSecondary + " w-full"}>
              {busy ? copy.continuing : copy.continue}
            </button>
          </form>
        </>
      ) : (
        <div className="space-y-4" ref={codeBox}>
          <h2 className="text-xl font-semibold">{copy.totpTitle}</h2>
          <p className="text-base">{step === "totp" ? copy.totpHelp : copy.recoveryHelp}</p>
          {step === "totp" ? (
            <OtpInput
              value={code}
              onChange={setCode}
              onComplete={verify}
              disabled={busy}
              label={copy.totpLabel}
              describedBy={error ? "staff-status" : undefined}
              invalid={Boolean(error)}
            />
          ) : (
            <div className="space-y-2">
              <label htmlFor="staff-recovery" className={styles.label}>
                {copy.recoveryLabel}
              </label>
              <input
                id="staff-recovery"
                name="recovery"
                type="text"
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={32}
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (code) verify(code);
                  }
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "staff-status" : undefined}
                className={styles.input}
              />
            </div>
          )}
          {status}
          <button
            type="button"
            disabled={busy || (step === "totp" ? code.length !== 6 : code.length === 0)}
            onClick={() => verify(code)}
            className={styles.buttonPrimary}
          >
            {busy ? copy.continuing : copy.confirm}
          </button>
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => {
              setCode("");
              setError(null);
              setStep(step === "totp" ? "recovery" : "totp");
            }}
          >
            {step === "totp" ? copy.useRecovery : copy.useApp}
          </button>
        </div>
      )}
      {siteKey ? (
        <TurnstileWidget siteKey={siteKey} resetKey={tokenKey} onToken={setToken} />
      ) : null}
    </div>
  );
}
