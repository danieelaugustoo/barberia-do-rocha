import "server-only";
import { parseEnv } from "./env-schema";

export { isProductionLike, parseEnv, type Env } from "./env-schema";

/** O app não sobe se faltar variável: a validação roda no primeiro import (02, 2.4). */
export const env = parseEnv(process.env);
