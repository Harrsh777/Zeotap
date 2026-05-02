import type { IncidentStatus } from "@prisma/client";

/**
 * State pattern: each lifecycle state encapsulates allowed transitions.
 */
export interface IIncidentState {
  readonly status: IncidentStatus;
  canTransitionTo(next: IncidentStatus): boolean;
}

export class OpenState implements IIncidentState {
  readonly status: IncidentStatus = "OPEN";

  canTransitionTo(next: IncidentStatus): boolean {
    return next === "INVESTIGATING";
  }
}

export class InvestigatingState implements IIncidentState {
  readonly status: IncidentStatus = "INVESTIGATING";

  canTransitionTo(next: IncidentStatus): boolean {
    return next === "RESOLVED";
  }
}

export class ResolvedState implements IIncidentState {
  readonly status: IncidentStatus = "RESOLVED";

  canTransitionTo(next: IncidentStatus): boolean {
    return next === "CLOSED";
  }
}

export class ClosedState implements IIncidentState {
  readonly status: IncidentStatus = "CLOSED";

  canTransitionTo(_next: IncidentStatus): boolean {
    return false;
  }
}

export function incidentStateFromStatus(status: IncidentStatus): IIncidentState {
  switch (status) {
    case "OPEN":
      return new OpenState();
    case "INVESTIGATING":
      return new InvestigatingState();
    case "RESOLVED":
      return new ResolvedState();
    case "CLOSED":
      return new ClosedState();
  }
}
