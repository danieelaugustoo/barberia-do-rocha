"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { OtpInput } from "@/components/OtpInput";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import * as styles from "@/components/form-styles";
import { copy } from "./copy";
import { formatWait, maskEmail } from "./format";

const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5; // erros por código antes de o Better Auth invalidá-lo (05, 5.2)
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Step = "email" | "code";
type Failure = { message: string; kind: "info" | "error" };

async function problemOf(res: Response): Promise<{ code?: string; retryAfter?: number }> {
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  const header = Number(res.headers.get("retry-after"));
  return {
    code: body.code,
    retryAfter: Number.isFinite(header) && header > 0 ? header : undefined,
  };
}

export function LoginForm({ siteKey }: { siteKey: string | null }) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [tokenKey, setTokenKey] = useState(0);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const codeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") codeRef.current?.querySelector("input")?.focus();
  }, [step]);

  function failFrom(status: number, problem: { code?: string; retryAfter?: number }): Failure {
    if (status === 429)
      return { kind: "error", message: copy.rateLimited(formatWait(problem.retryAfter ?? 60)) };
    if (status === 503) return { kind: "error", message: copy.unavailable };
    return { kind: "error", message: copy.generic };
  }

  async function requestCode(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setEmailError(copy.emailInvalid);
      return;
    }
    if (!token) {
      setFailure({ kind: "error", message: copy.captchaMissing });
      return;
    }
    setEmailError(null);
    setFailure(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/email-otp/send-verification-otp", {
        method: "POST",
        headers: { "content-type": "application/json", "x-captcha-response": token },
        body: JSON.stringify({ email: email.trim(), type: "sign-in" }),
      });
      if (res.ok) {
        setStep("code");
        setCode("");
        setWrong(0);
        setCooldown(RESEND_SECONDS);
        setFailure({ kind: "info", message: copy.codeSent });
      } else if (res.status === 400 || res.status === 403) {
        setFailure({ kind: "error", message: copy.captchaFailed });
      } else {
        setFailure(failFrom(res.status, await problemOf(res)));
      }
    } catch {
      setFailure({ kind: "error", message: copy.generic });
    } finally {
      setToken(null);
      setTokenKey((k) => k + 1); // cada token vale uma verificação
      setBusy(false);
    }
  }

  async function verify(value: string) {
    if (busy) return;
    setFailure(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/sign-in/email-otp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim(), otp: value }),
      });
      if (res.ok) {
        await res.text(); // consome o corpo: senão o navegador mantém a requisição "em andamento"
        // O servidor lê o cookie novo e decide entre /cadastro e /perfil.
        router.replace("/perfil");
        router.refresh();
        return;
      }
      const problem = await problemOf(res);
      setCode("");
      if (res.status === 429) setFailure(failFrom(res.status, problem));
      else if (problem.code === "OTP_EXPIRED") setFailure({ kind: "error", message: copy.expired });
      else if (problem.code === "TOO_MANY_ATTEMPTS")
        setFailure({ kind: "error", message: copy.usedUp });
      else if (problem.code === "INVALID_OTP") {
        const next = wrong + 1;
        setWrong(next);
        setFailure({ kind: "error", message: copy.wrongCode(Math.max(0, MAX_ATTEMPTS - next)) });
      } else setFailure(failFrom(res.status, problem));
    } catch {
      setFailure({ kind: "error", message: copy.generic });
    } finally {
      setBusy(false);
    }
  }

  function changeEmail() {
    setStep("email");
    setCode("");
    setFailure(null);
    setCooldown(0);
  }

  const status = failure && (
    <p
      id="login-status"
      role={failure.kind === "error" ? "alert" : "status"}
      className={failure.kind === "error" ? styles.errorBox : styles.hint}
    >
      {failure.kind === "error" ? <span aria-hidden="true">⚠ </span> : null}
      {failure.message}
    </p>
  );

  return (
    <div className="space-y-6">
      {step === "email" ? (
        <form onSubmit={requestCode} noValidate className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email" className={styles.label}>
              {copy.emailLabel}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={254}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() =>
                setEmailError(email && !EMAIL_PATTERN.test(email.trim()) ? copy.emailInvalid : null)
              }
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? "email-error email-help" : "email-help"}
              className={styles.input}
            />
            <p id="email-help" className={styles.hint}>
              {copy.emailHelp}
            </p>
            {emailError ? (
              <p id="email-error" role="alert" className="text-base font-medium">
                <span aria-hidden="true">⚠ </span>
                {emailError}
              </p>
            ) : null}
          </div>
          {status}
          <button type="submit" disabled={busy} className={styles.buttonPrimary}>
            {busy ? copy.sending : copy.receiveCode}
          </button>
        </form>
      ) : (
        <div className="space-y-4" ref={codeRef}>
          <p className="text-base">{copy.codeIntro(maskEmail(email.trim()))}</p>
          <OtpInput
            value={code}
            onChange={setCode}
            onComplete={verify}
            disabled={busy}
            label={copy.codeLabel}
            describedBy={failure ? "login-status" : undefined}
            invalid={failure?.kind === "error"}
          />
          {status}
          <button
            type="button"
            disabled={busy || code.length !== 6}
            onClick={() => verify(code)}
            className={styles.buttonPrimary}
          >
            {busy ? copy.confirming : copy.confirm}
          </button>
          <div className="flex flex-wrap items-center gap-x-4">
            <button
              type="button"
              disabled={busy || cooldown > 0}
              onClick={() => requestCode()}
              className={styles.linkButton}
            >
              {cooldown > 0 ? copy.resendIn(cooldown) : copy.resend}
            </button>
            <button type="button" onClick={changeEmail} className={styles.linkButton}>
              {copy.changeEmail}
            </button>
          </div>
          <p className={styles.hint}>{copy.spamHint}</p>
        </div>
      )}
      {siteKey ? (
        <TurnstileWidget siteKey={siteKey} resetKey={tokenKey} onToken={setToken} />
      ) : null}
    </div>
  );
}
