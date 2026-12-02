export {
  authPolicyFor,
  CAPTCHA_PATHS,
  isAllowedAuthPath,
  isCaptchaGuarded,
  type AuthPolicy,
} from "./domain/auth-policies";
export { normalizeEmail } from "./domain/email";
export { sessionTimes, slideSession } from "./domain/session-policy";
export type { AuthedSession, Role, SessionOpts, StaffRole } from "./domain/session-types";
export { enrollmentStatus, type EnrollmentStep } from "./domain/enrollment";
export {
  getSessionOrNull,
  requireSession,
  type SessionDeps,
  type SessionSource,
} from "./application/require-session";
