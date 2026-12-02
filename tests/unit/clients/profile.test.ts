import { describe, expect, it } from "vitest";
import { ProfileInput, TERMS_VERSION } from "@/modules/clients/domain/profile";

const valid = {
  name: "Ana Souza",
  phone: "(11) 91234-5678",
  acceptTerms: true,
  marketingOptIn: false,
};
const fields = (input: unknown) => {
  const r = ProfileInput.safeParse(input);
  return r.success
    ? []
    : r.error.issues.map((i) =>
        [...i.path, ...(i.code === "unrecognized_keys" ? i.keys : [])].join("."),
      );
};

describe("ProfileInput (corpo de POST /me/profile)", () => {
  it("aceita o corpo válido e apara o nome", () => {
    const r = ProfileInput.parse({ ...valid, name: "  Ana Souza  " });
    expect(r.name).toBe("Ana Souza");
  });

  it("a versão dos termos é uma constante do servidor", () => {
    expect(TERMS_VERSION).toBe("2026-12");
  });

  it.each(["role", "status", "email", "userId", "id", "termsVersion"])(
    "campo extra %s é recusado (o servidor decide papel, status, dono e versão)",
    (key) => {
      expect(fields({ ...valid, [key]: "ADMIN" })).toContain(key);
    },
  );

  it("exige aceitar os termos (só `true` vale)", () => {
    expect(fields({ ...valid, acceptTerms: false })).toContain("acceptTerms");
    expect(fields({ ...valid, acceptTerms: "true" })).toContain("acceptTerms");
    expect(fields({ name: valid.name, phone: valid.phone, marketingOptIn: false })).toContain(
      "acceptTerms",
    );
  });

  it("nome: 2 a 80 caracteres, sem caractere de controle", () => {
    expect(fields({ ...valid, name: "A" })).toContain("name");
    expect(fields({ ...valid, name: "A".repeat(81) })).toContain("name");
    expect(ProfileInput.safeParse({ ...valid, name: "A".repeat(80) }).success).toBe(true);
    expect(fields({ ...valid, name: "Ana\u0000Souza" })).toContain("name");
    expect(fields({ ...valid, name: "Ana\nSouza" })).toContain("name");
    expect(fields({ ...valid, name: 42 })).toContain("name");
  });

  it("telefone: até 20 caracteres e tem que ser celular brasileiro válido (erro no campo phone)", () => {
    expect(fields({ ...valid, phone: "12345" })).toContain("phone");
    expect(fields({ ...valid, phone: "1".repeat(21) })).toContain("phone");
    expect(fields({ ...valid, phone: "" })).toContain("phone");
  });

  it("marketingOptIn é booleano obrigatório", () => {
    expect(fields({ ...valid, marketingOptIn: "sim" })).toContain("marketingOptIn");
    expect(fields({ name: valid.name, phone: valid.phone, acceptTerms: true })).toContain(
      "marketingOptIn",
    );
  });
});
