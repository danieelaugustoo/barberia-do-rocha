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
export { deviceFingerprint, parseDevice, type Device } from "./domain/device";
export {
  loginAttemptActionFor,
  OBSERVED_PATHS,
  securityChangeFor,
  type SecurityChange,
} from "./domain/staff-events";
export { enrollmentStatus, type EnrollmentStep } from "./domain/enrollment";
export {
  createStaffEvents,
  NOOP_STAFF_EVENTS,
  type StaffEvents,
  type StaffEventsDeps,
} from "./application/staff-events";
export { createEmailStaffNotifier, type StaffNotifier } from "./application/staff-notifier";
export {
  getSessionOrNull,
  requireSession,
  type SessionDeps,
  type SessionSource,
} from "./application/require-session";
