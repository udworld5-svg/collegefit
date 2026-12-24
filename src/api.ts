import type { College, DegreeType, PlanPerson, PlanResponse } from './types';

export const API_BASE = 'https://plan.gradbuddy.io';
export const PARTNER = 'cosmo-collegefit';

export interface GradBuddyErrorOptions {
  status?: number;
  field?: string;
  closest?: string[];
  unavailable?: boolean;
}

export class GradBuddyError extends Error {
  status?: number;
  field?: string;
  closest: string[];
  /** True when the API could not be reached or kept failing. The caller may use the saved sample. */
  unavailable: boolean;

  constructor(message: string, options: GradBuddyErrorOptions = {}) {
    super(message);
    this.name = 'GradBuddyError';
    this.status = options.status;
    this.field = options.field;
    this.closest = Array.isArray(options.closest) ? options.closest.map(String) : [];
    this.unavailable = options.unavailable === true;
  }
}

interface RequestOptions {
  retries?: number;
  timeoutMs?: number;
  retryDelayMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Fetch JSON from the GradBuddy Plan API.
 * - 4xx answers become GradBuddyError with the API's own message and closest values (no retry).
 * - Network errors, timeouts, 429 and 5xx are retried, then become an "unavailable" error.
 */
export async function requestJson<T>(path: string, init: RequestInit = {}, options: RequestOptions = {}): Promise<T> {
  const retries = options.retries ?? 2;
  const timeoutMs = options.timeoutMs ?? 18_000;
  const retryDelayMs = options.retryDelayMs ?? 400;
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  let lastError: GradBuddyError | null = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
      });
      const text = await response.text();
      let data: unknown = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = null;
      }

      if (response.ok) {
        if (data === null) {
          throw new GradBuddyError('GradBuddy sent an answer we could not read.', { status: response.status, unavailable: true });
        }
        return data as T;
      }

      const errorBody = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
      const message =
        typeof errorBody.error === 'string'
          ? errorBody.error
          : typeof errorBody.detail === 'string'
            ? errorBody.detail
            : `GradBuddy answered with status ${response.status}.`;

      // Retry on rate limits and server errors; do not retry other 4xx answers.
      const retryable = response.status === 429 || response.status >= 500;
      if (!retryable && response.status >= 400 && response.status < 500) {
        throw new GradBuddyError(message, {
          status: response.status,
          field: typeof errorBody.field === 'string' ? errorBody.field : undefined,
          closest: Array.isArray(errorBody.closest) ? errorBody.closest.map(String) : [],
        });
      }
      lastError = new GradBuddyError(message, { status: response.status, unavailable: true });
    } catch (error) {
      if (error instanceof GradBuddyError) {
        if (!error.unavailable) throw error;
        lastError = error;
      } else {
        const aborted = error instanceof DOMException && error.name === 'AbortError';
        lastError = new GradBuddyError(
          aborted ? 'GradBuddy took too long to answer.' : 'GradBuddy could not be reached.',
          { unavailable: true }
        );
      }
    } finally {
      clearTimeout(timer);
    }

    if (attempt < retries) {
      // When the device is offline, retrying only wastes time.
      if (isOffline()) break;
      await sleep(retryDelayMs * 2 ** attempt);
    }
  }

  throw lastError ?? new GradBuddyError('GradBuddy could not be reached.', { unavailable: true });
}

export async function getColleges(state: string, options: RequestOptions = {}): Promise<College[]> {
  const data = await requestJson<unknown>(`/v1/colleges?state=${encodeURIComponent(state)}`, {}, options);
  if (!Array.isArray(data)) {
    throw new GradBuddyError('GradBuddy sent a college list we could not read.', { unavailable: true });
  }
  return data
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      unit_id: String(item.unit_id ?? ''),
      name: String(item.name ?? ''),
      short_name: String(item.short_name ?? item.name ?? ''),
      alias: typeof item.alias === 'string' ? item.alias : '',
      city: String(item.city ?? ''),
      state: String(item.state ?? ''),
      sector: String(item.sector ?? ''),
      degrees: Array.isArray(item.degrees) ? item.degrees.map(String) : [],
      default_housing: String(item.default_housing ?? ''),
    }))
    .filter((college) => college.unit_id && college.name);
}

export async function getPlan(person: PlanPerson, options: RequestOptions = {}): Promise<PlanResponse> {
  const data = await requestJson<PlanResponse>(
    '/v1/plan',
    { method: 'POST', body: JSON.stringify({ partner: PARTNER, person }) },
    options
  );
  if (!data || typeof data !== 'object' || !data.outcome || !data.explanation) {
    throw new GradBuddyError('GradBuddy sent a plan we could not read.', { unavailable: true });
  }
  return data;
}

export type { DegreeType };
