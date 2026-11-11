export interface DomainCircuitState {
  domain: string;
  isOpen: boolean;
  consecutiveFailures: number;
  lastFailureTime?: number;
  openUntil?: number;
  tripReason?: string;
}

export class DomainCircuitBreaker {
  private states = new Map<string, DomainCircuitState>();
  private readonly maxFailuresBeforeTrip = 2;
  private readonly tripCoolingPeriodMs = 30 * 60 * 1000; // 30 minutes

  canRequest(domain: string): { allowed: boolean; reason?: string } {
    const state = this.states.get(domain);
    if (!state) return { allowed: true };

    if (state.isOpen) {
      if (Date.now() < (state.openUntil || 0)) {
        return {
          allowed: false,
          reason: `Circuit Breaker đang mở cho tên miền ${domain} do: ${state.tripReason}. Chờ đến ${new Date(state.openUntil!).toLocaleTimeString()} hoặc dùng Extension thủ công.`,
        };
      }
      // Half-open: allow one probe
      state.isOpen = false;
      return { allowed: true };
    }

    return { allowed: true };
  }

  recordSuccess(domain: string) {
    const state = this.states.get(domain);
    if (state) {
      state.consecutiveFailures = 0;
      state.isOpen = false;
    }
  }

  recordBlock(domain: string, reason: string) {
    const state = this.states.get(domain) || {
      domain,
      isOpen: false,
      consecutiveFailures: 0,
    };

    state.consecutiveFailures++;
    state.lastFailureTime = Date.now();
    state.tripReason = reason;

    if (state.consecutiveFailures >= this.maxFailuresBeforeTrip) {
      state.isOpen = true;
      state.openUntil = Date.now() + this.tripCoolingPeriodMs;
      console.warn(`[CIRCUIT BREAKER] Tripped OPEN for domain: ${domain} (Reason: ${reason})`);
    }

    this.states.set(domain, state);
  }

  getAllStates(): DomainCircuitState[] {
    return Array.from(this.states.values());
  }
}

export const domainCircuitBreaker = new DomainCircuitBreaker();

