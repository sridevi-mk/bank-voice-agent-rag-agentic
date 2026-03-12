export type RequestMetricsSnapshot = {
  totalRequests: number;
  inFlightRequests: number;
  successRequests: number;
  failureRequests: number;
  averageResponseTimeMs: number;
  maxResponseTimeMs: number;
  minResponseTimeMs: number;
  startedAt: string;
};

type MutableMetrics = {
  totalRequests: number;
  inFlightRequests: number;
  successRequests: number;
  failureRequests: number;
  totalResponseTimeMs: number;
  sampleCount: number;
  maxResponseTimeMs: number;
  minResponseTimeMs: number | null;
  startedAt: string;
};

const initialState: MutableMetrics = {
  totalRequests: 0,
  inFlightRequests: 0,
  successRequests: 0,
  failureRequests: 0,
  totalResponseTimeMs: 0,
  sampleCount: 0,
  maxResponseTimeMs: 0,
  minResponseTimeMs: null,
  startedAt: new Date().toISOString(),
};

const state: MutableMetrics = { ...initialState };

export const startRequest = (): void => {
  state.totalRequests += 1;
  state.inFlightRequests += 1;
};

export const finishRequest = (isSuccess: boolean, durationMs: number): void => {
  state.inFlightRequests = Math.max(0, state.inFlightRequests - 1);
  if (durationMs >= 0) {
    state.totalResponseTimeMs += durationMs;
    state.sampleCount += 1;
    state.maxResponseTimeMs = Math.max(state.maxResponseTimeMs, durationMs);
    state.minResponseTimeMs = state.minResponseTimeMs === null ? durationMs : Math.min(state.minResponseTimeMs, durationMs);
  }

  if (isSuccess) {
    state.successRequests += 1;
    return;
  }

  state.failureRequests += 1;
};

export const resetRequestMetrics = (): void => {
  state.totalRequests = initialState.totalRequests;
  state.inFlightRequests = initialState.inFlightRequests;
  state.successRequests = initialState.successRequests;
  state.failureRequests = initialState.failureRequests;
  state.totalResponseTimeMs = initialState.totalResponseTimeMs;
  state.sampleCount = initialState.sampleCount;
  state.maxResponseTimeMs = initialState.maxResponseTimeMs;
  state.minResponseTimeMs = initialState.minResponseTimeMs;
  state.startedAt = new Date().toISOString();
};

export const getRequestMetrics = (): RequestMetricsSnapshot => {
  const averageResponseTimeMs =
    state.sampleCount > 0 ? Math.round(state.totalResponseTimeMs / state.sampleCount) : 0;

  return {
    totalRequests: state.totalRequests,
    inFlightRequests: state.inFlightRequests,
    successRequests: state.successRequests,
    failureRequests: state.failureRequests,
    averageResponseTimeMs,
    maxResponseTimeMs: state.maxResponseTimeMs,
    minResponseTimeMs: state.minResponseTimeMs ?? 0,
    startedAt: state.startedAt,
  };
};
