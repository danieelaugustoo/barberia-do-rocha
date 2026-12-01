export { availableSlots } from "./domain/availability";
export type {
  AvailabilitySettings,
  BusyInterval,
  ScheduleBlock,
  Slot,
} from "./domain/availability";
export { cancelDeadline, canClientCancel, type CancelSettings } from "./domain/cancellation";
export { checkClientLimits, weekRange } from "./domain/limits";
export {
  canAdminCancel,
  closeDay,
  complete,
  correct,
  creditDelta,
  markNoShow,
  markPaid,
  type ApptState,
  type PaymentStatus,
} from "./domain/lifecycle";
export type { AppointmentStatus, PaymentKind } from "./domain/types";
