"use client";

import { useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
    };
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
export const STUB_SITE_KEY = "stub";
export const STUB_TOKEN = "stub-token";

type Props = {
  siteKey: string;
  /** Troque para pedir um token novo (cada token vale uma verificação). */
  resetKey: number;
  onToken: (token: string | null) => void;
};

/**
 * Captcha invisível (Cloudflare Turnstile). Com a chave `stub` (só fora de produção: o ambiente de
 * produção recusa essa chave) devolve um token fixo sem carregar nenhum script externo.
 * O script oficial entra por inserção dinâmica: o CSP com `strict-dynamic` o aceita porque quem o
 * insere é o nosso script com nonce.
 */
export function TurnstileWidget({ siteKey, resetKey, onToken }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  });

  useEffect(() => {
    onTokenRef.current(null);
    if (siteKey === STUB_SITE_KEY) {
      onTokenRef.current(STUB_TOKEN);
      return;
    }
    let widgetId: string | undefined;
    let cancelled = false;
    const mount = () => {
      if (cancelled || !box.current || !window.turnstile) return;
      widgetId = window.turnstile.render(box.current, {
        sitekey: siteKey,
        action: "login",
        appearance: "interaction-only",
        callback: (token: string) => onTokenRef.current(token),
        "expired-callback": () => onTokenRef.current(null),
        "error-callback": () => onTokenRef.current(null),
      });
    };
    if (window.turnstile) mount();
    else {
      let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
      if (!script) {
        script = document.createElement("script");
        script.src = SCRIPT_SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", mount);
    }
    return () => {
      cancelled = true;
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey, resetKey]);

  return <div ref={box} data-testid="turnstile" />;
}
