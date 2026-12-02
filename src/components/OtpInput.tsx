"use client";

import { useId } from "react";
import * as styles from "./form-styles";

type Props = {
  value: string;
  onChange: (value: string) => void;
  /** Chamado uma vez quando o sexto dígito entra (digitado ou colado). */
  onComplete: (value: string) => void;
  disabled?: boolean;
  label: string;
  describedBy?: string;
  invalid?: boolean;
};

/**
 * Código de 6 dígitos num único campo (acessível, aceita colar e preenchimento automático do
 * celular: `autocomplete="one-time-code"`). Só dígitos; o que não é dígito some.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  disabled,
  label,
  describedBy,
  invalid,
}: Props) {
  const id = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        name="code"
        value={value}
        disabled={disabled}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        aria-describedby={describedBy}
        aria-invalid={invalid ? true : undefined}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(digits);
          if (digits.length === 6) onComplete(digits);
        }}
        className={`${styles.input} text-center text-2xl tracking-[0.5em]`}
      />
    </div>
  );
}
