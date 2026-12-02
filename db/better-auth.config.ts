// Usado só pela CLI para gerar src/shared/db/schema/auth.ts:
//   pnpm dlx auth@<versão do better-auth> generate --config db/better-auth.config.ts \
//     --output src/shared/db/schema/auth.ts -y
// O adaptador não conecta em nada durante a geração, por isso o `db` é um stub.
import { betterAuth } from "better-auth";
import { authOptions, STUB_DEPS } from "../src/modules/auth/infra/auth-options";

export const auth = betterAuth(authOptions({} as never, STUB_DEPS));
