import type { AuditEntry } from "@/modules/audit";
import { clientIp } from "@/shared/http/client-ip";
import type { AppLogger } from "@/shared/logger";
import type { Clock } from "@/shared/time";
import { deviceFingerprint, parseDevice } from "../domain/device";
import { normalizeEmail } from "../domain/email";
import { loginAttemptActionFor, securityChangeFor } from "../domain/staff-events";
import type { DeviceRepo } from "../infra/device-repo";
import type { StaffNotifier } from "./staff-notifier";

export type StaffEventsDeps = {
  devices: DeviceRepo;
  notifier: StaffNotifier;
  audit: (entry: AuditEntry) => Promise<void>;
  hmacSecret: string;
  clock: Clock;
  logger: AppLogger;
};

export interface StaffEvents {
  /** Sessão criada (login concluído). Só funcionário gera alerta e auditoria. */
  sessionCreated(i: { userId: string; headers: Headers | undefined; path?: string }): Promise<void>;
  /** Fim de um endpoint observado do Better Auth (sucesso ou falha). */
  endpointFinished(i: {
    path: string;
    ok: boolean;
    status: number;
    userId: string | null;
    email: string | null;
    headers: Headers | undefined;
  }): Promise<void>;
}

export const NOOP_STAFF_EVENTS: StaffEvents = {
  sessionCreated: async () => undefined,
  endpointFinished: async () => undefined,
};

/**
 * Alertas e auditoria de funcionários (05, 5.12; 08, 8.1). Nunca derruba o login: erro aqui vira
 * log sem dado pessoal. O que entra na auditoria nunca tem senha, código nem IP puro.
 */
export function createStaffEvents(deps: StaffEventsDeps): StaffEvents {
  const fail = (what: string, error: unknown) =>
    deps.logger.error(
      { what, errorName: (error as { name?: string } | null)?.name },
      "falha ao registrar evento de funcionário",
    );

  return {
    async sessionCreated({ userId, headers, path }) {
      try {
        const user = await deps.devices.loadUser(userId);
        if (!user || user.role === "CLIENT") return;
        // Senha certa de quem tem 2FA: o plugin apaga esta sessão logo depois; o login de verdade
        // acontece (e é registrado) na verificação do segundo fator.
        if (path === "/sign-in/email" && user.twoFactorEnabled) return;
        const now = deps.clock.now();
        const device = parseDevice(headers?.get("user-agent") ?? null);
        const sighting = await deps.devices.register({
          userId,
          fingerprint: deviceFingerprint(deps.hmacSecret, device),
          label: device.label,
          now,
        });
        const ip = headers ? clientIp(headers) : null;
        await deps.audit({
          actorId: userId,
          actorKind: user.role,
          action: "auth.login",
          entity: "user",
          entityId: userId,
          after: { device: device.label },
          ip,
        });
        if (sighting === "NEW") {
          await deps.audit({
            actorId: userId,
            actorKind: user.role,
            action: "auth.new_device",
            entity: "user",
            entityId: userId,
            after: { device: device.label },
            ip,
          });
          await deps.notifier.newDevice({
            userId,
            email: user.email,
            label: device.label,
            at: now,
          });
        }
      } catch (error) {
        fail("sessionCreated", error);
      }
    },

    async endpointFinished({ path, ok, status, userId, email, headers }) {
      try {
        const ip = headers ? clientIp(headers) : null;
        const attempt = loginAttemptActionFor(path);
        if (attempt && !ok) {
          const found = userId
            ? await deps.devices.loadUser(userId)
            : email
              ? await deps.devices.findUserByEmail(normalizeEmail(email))
              : null;
          const staff = found && found.role !== "CLIENT" ? found : null;
          await deps.audit({
            actorId: staff?.id ?? null,
            actorKind: staff?.role ?? "SYSTEM",
            action: attempt,
            entity: "user",
            entityId: staff?.id,
            // Só o caminho e o status: nunca o corpo (senha, código).
            after: { path, status },
            ip,
          });
          return;
        }
        const what = securityChangeFor(path);
        if (what && ok && userId) {
          const user = await deps.devices.loadUser(userId);
          if (!user || user.role === "CLIENT") return;
          const now = deps.clock.now();
          if (what === "PASSWORD") await deps.devices.clearMustChangePassword(userId);
          await deps.audit({
            actorId: userId,
            actorKind: user.role,
            action: "auth.security_change",
            entity: "user",
            entityId: userId,
            after: { what },
            ip,
          });
          await deps.notifier.securityChange({ userId, email: user.email, what, at: now });
        }
      } catch (error) {
        fail("endpointFinished", error);
      }
    },
  };
}
