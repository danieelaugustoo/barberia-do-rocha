import "server-only";
import { betterAuth } from "better-auth";
import { db } from "@/shared/db/client";
import { authOptions } from "./auth-options";

export const auth = betterAuth(authOptions(db));
