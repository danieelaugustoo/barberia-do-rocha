export type StaffRole = "BARBER" | "ADMIN";
export type Role = "CLIENT" | StaffRole;

export type AuthedSession = {
  sessionId: string;
  userId: string;
  email: string;
  name: string;
  role: Role;
  profileComplete: boolean;
  /** Sessão criada há menos de 10 min: vale para ações sensíveis (step-up). */
  fresh: boolean;
  /** Funcionário com senha trocada, TOTP e passkey; cliente é sempre true. */
  enrolled: boolean;
};

export type SessionOpts = {
  roles?: Role[];
  allowIncompleteProfile?: boolean;
  allowUnenrolledStaff?: boolean;
  fresh?: boolean;
};
