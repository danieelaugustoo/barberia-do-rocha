import { describe, expect, it } from "vitest";
import { deviceFingerprint, parseDevice } from "@/modules/auth";

const UA = {
  chromeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  chromeWindowsNew:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
  chromeAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  operaWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
  safariMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
  chromeIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1",
  firefoxIos:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/128.0 Mobile/15E148 Safari/605.1.15",
  ipad: "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  chromeOs:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("parseDevice", () => {
  it.each([
    [UA.chromeWindows, "Chrome", "Windows", "Chrome em Windows"],
    [UA.safariIphone, "Safari", "iPhone", "Safari em iPhone"],
    [UA.firefoxLinux, "Firefox", "Linux", "Firefox em Linux"],
    [UA.chromeAndroid, "Chrome", "Android", "Chrome em Android"],
    [UA.edgeWindows, "Edge", "Windows", "Edge em Windows"],
    [UA.operaWindows, "Opera", "Windows", "Opera em Windows"],
    [UA.safariMac, "Safari", "macOS", "Safari em macOS"],
    [UA.chromeIos, "Chrome", "iPhone", "Chrome em iPhone"],
    [UA.firefoxIos, "Firefox", "iPhone", "Firefox em iPhone"],
    [UA.ipad, "Safari", "iPad", "Safari em iPad"],
    [UA.chromeOs, "Chrome", "ChromeOS", "Chrome em ChromeOS"],
  ])("%#: navegador, sistema e rótulo", (ua, browser, os, label) => {
    expect(parseDevice(ua)).toEqual({ browser, os, label });
  });

  it("sem User-Agent ou irreconhecível: Dispositivo desconhecido", () => {
    const unknown = {
      browser: "desconhecido",
      os: "desconhecido",
      label: "Dispositivo desconhecido",
    };
    expect(parseDevice(null)).toEqual(unknown);
    expect(parseDevice("")).toEqual(unknown);
    expect(parseDevice("curl/8.5.0")).toEqual(unknown);
  });

  it("só uma das partes reconhecida: rótulo diz qual faltou", () => {
    expect(parseDevice("Mozilla/5.0 (Windows NT 10.0) algo-novo/1.0").label).toBe(
      "Navegador desconhecido em Windows",
    );
    expect(parseDevice("Mozilla/5.0 (Plataforma-X) Chrome/131.0.0.0").label).toBe(
      "Chrome em sistema desconhecido",
    );
  });

  it("User-Agent gigante é cortado e o rótulo cabe na coluna (80)", () => {
    const d = parseDevice(`${UA.chromeWindows} ${"x".repeat(100_000)}`);
    expect(d.label.length).toBeLessThanOrEqual(80);
    expect(d.label).toBe("Chrome em Windows");
  });
});

describe("deviceFingerprint", () => {
  const secret = "s".repeat(40);

  it("é HMAC de 64 hex e não depende da versão do navegador", () => {
    const a = deviceFingerprint(secret, parseDevice(UA.chromeWindows));
    const b = deviceFingerprint(secret, parseDevice(UA.chromeWindowsNew));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
  });

  it("muda com o navegador, com o sistema e com o segredo", () => {
    const base = deviceFingerprint(secret, parseDevice(UA.chromeWindows));
    expect(deviceFingerprint(secret, parseDevice(UA.firefoxLinux))).not.toBe(base);
    expect(deviceFingerprint(secret, parseDevice(UA.chromeAndroid))).not.toBe(base);
    expect(deviceFingerprint("outro".padEnd(40, "o"), parseDevice(UA.chromeWindows))).not.toBe(
      base,
    );
  });

  it("navegador+sistema não colidem por concatenação", () => {
    expect(deviceFingerprint(secret, { browser: "ab", os: "c" })).not.toBe(
      deviceFingerprint(secret, { browser: "a", os: "bc" }),
    );
  });
});
