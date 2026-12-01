import type { PlanPeriod } from "@/modules/pricing";
import type { AppointmentStatus, PaymentKind } from "@/modules/scheduling";

export type SubscriptionPeriod = PlanPeriod;

export type ApptForConversion = {
  id: string;
  startsAt: Date;
  status: AppointmentStatus;
  paymentKind: PaymentKind;
  subscriptionPeriodId: string | null;
};
