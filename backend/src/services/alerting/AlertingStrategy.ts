export type SignalAlertContext = {
  componentId: string;
  /** Original payload severity (stored on incident); alerting tier is derived from `componentId`. */
  severity: string;
  message: string;
};

/**
 * Strategy pattern: pluggable handlers for signal notifications (console, webhooks, etc.).
 */
export interface AlertingStrategy {
  notifySignal(ctx: SignalAlertContext): void;
}

export class CriticalConsoleAlertStrategy implements AlertingStrategy {
  notifySignal(ctx: SignalAlertContext): void {
    console.error("[ims][CRITICAL ALERT]", {
      componentId: ctx.componentId,
      severity: ctx.severity,
      message: ctx.message,
    });
  }
}

export class WarningConsoleAlertStrategy implements AlertingStrategy {
  notifySignal(ctx: SignalAlertContext): void {
    console.warn("[ims][WARNING ALERT]", {
      componentId: ctx.componentId,
      severity: ctx.severity,
      message: ctx.message,
    });
  }
}

export class MediumConsoleAlertStrategy implements AlertingStrategy {
  notifySignal(ctx: SignalAlertContext): void {
    console.info("[ims][MEDIUM ALERT]", {
      componentId: ctx.componentId,
      severity: ctx.severity,
      message: ctx.message,
    });
  }
}

export class NormalLogAlertStrategy implements AlertingStrategy {
  notifySignal(ctx: SignalAlertContext): void {
    console.log("[ims][alert]", ctx.componentId, ctx.severity, ctx.message);
  }
}

/**
 * Maps component identifiers to an alerting strategy (e.g. RDBMS → critical, CACHE → warning).
 * Inject a custom resolver in tests or for different tenant rules.
 */
export interface ComponentAlertStrategyResolver {
  resolve(componentId: string): AlertingStrategy;
}

export class DefaultComponentAlertStrategyResolver implements ComponentAlertStrategyResolver {
  constructor(
    private readonly critical: AlertingStrategy,
    private readonly warning: AlertingStrategy,
    private readonly medium: AlertingStrategy,
    private readonly fallback: AlertingStrategy,
  ) {}

  resolve(componentId: string): AlertingStrategy {
    const id = componentId.toUpperCase();
    if (id.includes("RDBMS")) {
      return this.critical;
    }
    if (id.includes("CACHE")) {
      return this.warning;
    }
    if (id.includes("API")) {
      return this.medium;
    }
    return this.fallback;
  }
}

export class AlertingRegistry {
  constructor(private readonly resolver: ComponentAlertStrategyResolver) {}

  notifySignal(ctx: SignalAlertContext): void {
    this.resolver.resolve(ctx.componentId).notifySignal(ctx);
  }
}
