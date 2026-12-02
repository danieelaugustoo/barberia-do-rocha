import { hmacHex } from "@/shared/http/hmac";

export type Device = { browser: string; os: string; label: string };

const MAX_UA = 512; // User-Agent é entrada do atacante: corta antes de casar
const UNKNOWN = "desconhecido";

// Ordem importa: Edge, Opera e os Chrome/Firefox de iOS também dizem "Chrome"/"Safari".
const BROWSERS: [RegExp, string][] = [
  [/\bEdgA?\/|\bEdgiOS\/|\bEdge\//, "Edge"],
  [/\bOPR\/|\bOPiOS\//, "Opera"],
  [/\bFirefox\/|\bFxiOS\//, "Firefox"],
  [/\bChrome\/|\bCriOS\//, "Chrome"],
  [/\bSafari\//, "Safari"],
];
const SYSTEMS: [RegExp, string][] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/CrOS/, "ChromeOS"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS X/, "macOS"],
  [/Linux|X11/, "Linux"],
];

const firstMatch = (table: [RegExp, string][], ua: string) =>
  table.find(([re]) => re.test(ua))?.[1] ?? UNKNOWN;

/**
 * Navegador e sistema a partir do User-Agent, só para o alerta de "dispositivo novo". Não é
 * identificação confiável (o cabeçalho é do cliente): serve para reconhecer o uso habitual.
 */
export function parseDevice(userAgent: string | null): Device {
  const ua = (userAgent ?? "").slice(0, MAX_UA);
  const browser = firstMatch(BROWSERS, ua);
  const os = firstMatch(SYSTEMS, ua);
  const label =
    browser === UNKNOWN && os === UNKNOWN
      ? "Dispositivo desconhecido"
      : `${browser === UNKNOWN ? "Navegador desconhecido" : browser} em ${os === UNKNOWN ? "sistema desconhecido" : os}`;
  return { browser, os, label };
}

/** HMAC de navegador+sistema (sem versão): é o que fica no banco, nunca o User-Agent. */
export function deviceFingerprint(secret: string, d: { browser: string; os: string }): string {
  return hmacHex(secret, `device:${d.browser.length}:${d.browser}|${d.os}`);
}
