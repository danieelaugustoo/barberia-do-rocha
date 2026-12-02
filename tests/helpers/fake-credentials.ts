// Senhas FALSAS de teste, montadas em tempo de execução: o scanner de segredos (gitleaks) não deve
// ver "senha = literal" no repositório, e nenhum valor aqui é uma credencial real.
const join = (...parts: string[]) => parts.join("-");

export const STAFF_PW = join("senha", "qualquer", "longa", "1");
export const NEW_PW = join("outra", "senha", "bem", "longa", "2");
export const WRONG_PW = join("errada", "errada", "errada");
