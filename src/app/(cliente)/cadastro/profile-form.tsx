"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import * as styles from "@/components/form-styles";
import { copy } from "./copy";
import { maskPhone } from "./phone-mask";

type Errors = Partial<Record<"name" | "phone" | "terms", string>>;

/** Campo do corpo → campo da tela (erros de VALIDATION_FAILED vindos do servidor). */
const FIELD: Record<string, keyof Errors> = { name: "name", phone: "phone", acceptTerms: "terms" };

export function ProfileForm({ initialName }: { initialName: string }) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  function validate(): Errors {
    const found: Errors = {};
    if (name.trim().length < 2) found.name = copy.nameInvalid;
    if (phone.replace(/\D/g, "").length !== 11) found.phone = copy.phoneInvalid;
    if (!terms) found.terms = copy.termsRequired;
    return found;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    try {
      const res = await fetch("/api/v1/me/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone,
          acceptTerms: true,
          marketingOptIn: marketing,
        }),
      });
      if (res.ok) {
        await res.text();
        router.replace("/perfil");
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => ({}))) as {
        code?: string;
        errors?: { field: string; message: string }[];
      };
      if (res.status === 400 && body.errors?.length) {
        const mapped: Errors = {};
        for (const err of body.errors) {
          const key = FIELD[err.field];
          if (key) mapped[key] = err.message;
        }
        if (Object.keys(mapped).length > 0) {
          setErrors(mapped);
          return;
        }
      }
      if (res.status === 429) setFormError(copy.rateLimited);
      else if (res.status === 401) setFormError(copy.unauthenticated);
      else setFormError(copy.generic);
    } catch {
      setFormError(copy.generic);
    } finally {
      setBusy(false);
    }
  }

  const err = (key: keyof Errors) =>
    errors[key] ? (
      <p id={`${key}-error`} role="alert" className="text-base font-medium">
        <span aria-hidden="true">⚠ </span>
        {errors[key]}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="space-y-2">
        <label htmlFor="name" className={styles.label}>
          {copy.nameLabel}
        </label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          autoCapitalize="words"
          maxLength={80}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "name-error" : undefined}
          className={styles.input}
        />
        {err("name")}
      </div>

      <div className="space-y-2">
        <label htmlFor="phone" className={styles.label}>
          {copy.phoneLabel}
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel-national"
          inputMode="tel"
          maxLength={15}
          required
          value={phone}
          onChange={(e) => setPhone(maskPhone(e.target.value))}
          aria-invalid={errors.phone ? true : undefined}
          aria-describedby={errors.phone ? "phone-error phone-help" : "phone-help"}
          className={styles.input}
        />
        <p id="phone-help" className={styles.hint}>
          {copy.phoneHelp}
        </p>
        {err("phone")}
      </div>

      <div className="space-y-2">
        <div className="flex min-h-11 items-start gap-3">
          <input
            id="terms"
            name="terms"
            type="checkbox"
            checked={terms}
            onChange={(e) => setTerms(e.target.checked)}
            aria-invalid={errors.terms ? true : undefined}
            aria-describedby={errors.terms ? "terms-error" : undefined}
            className="mt-1 size-6 shrink-0 accent-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          />
          <label htmlFor="terms" className="text-base">
            {copy.terms}{" "}
            <a
              href="/termos"
              target="_blank"
              rel="noopener"
              className="underline underline-offset-4"
            >
              {copy.termsLink}
            </a>{" "}
            {copy.and}{" "}
            <a
              href="/privacidade"
              target="_blank"
              rel="noopener"
              className="underline underline-offset-4"
            >
              {copy.privacyLink}
            </a>
          </label>
        </div>
        {err("terms")}
      </div>

      <div className="flex min-h-11 items-start gap-3">
        <input
          id="marketing"
          name="marketing"
          type="checkbox"
          checked={marketing}
          onChange={(e) => setMarketing(e.target.checked)}
          className="mt-1 size-6 shrink-0 accent-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        />
        <label htmlFor="marketing" className="text-base">
          {copy.marketing}
        </label>
      </div>

      {formError ? (
        <p role="alert" className={styles.errorBox}>
          <span aria-hidden="true">⚠ </span>
          {formError}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className={styles.buttonPrimary}>
        {busy ? copy.submitting : copy.submit}
      </button>
    </form>
  );
}
