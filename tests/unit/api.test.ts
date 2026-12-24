import { afterEach, describe, expect, it, vi } from 'vitest';
import { getColleges, getPlan, GradBuddyError } from '../../src/api';
import type { PlanPerson, PlanResponse } from '../../src/types';

const PERSON: PlanPerson = {
  college: '174066',
  major: 'Economics',
  degree_type: 'bachelors',
  state: 'MN',
  family_income: 48000,
  parent_contribution: 0,
  student_employment_contribution: 0,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GradBuddy client error handling', () => {
  it('retries a server error and returns the answer when a later try works', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: 'overloaded' }, 503))
      .mockResolvedValueOnce(jsonResponse({ error: 'still busy' }, 502))
      .mockResolvedValueOnce(
        jsonResponse({ outcome: { kind: 'plan', result: {} }, explanation: { title: 't', lead: 'l' } } as unknown as PlanResponse)
      );
    vi.stubGlobal('fetch', fetchMock);
    const data = await getPlan(PERSON, { retries: 2, retryDelayMs: 1, timeoutMs: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(data.outcome.kind).toBe('plan');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('https://plan.gradbuddy.io/v1/plan');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ partner: 'cosmo-collegefit', person: PERSON });
  });

  it('does not retry a 400 and keeps the API message, field and closest values', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: 'person.major "Nope" is not a major the planner lists.',
          field: 'major',
          closest: ['Economics', 'Finance and Financial Management Services'],
        },
        400
      )
    );
    vi.stubGlobal('fetch', fetchMock);
    const error = await getPlan(PERSON, { retries: 2, retryDelayMs: 1 }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(GradBuddyError);
    const apiError = error as GradBuddyError;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(apiError.unavailable).toBe(false);
    expect(apiError.status).toBe(400);
    expect(apiError.field).toBe('major');
    expect(apiError.closest).toEqual(['Economics', 'Finance and Financial Management Services']);
    expect(apiError.message).toContain('not a major');
  });

  it('marks the API as unavailable after every retry fails on network errors', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);
    const error = await getColleges('MN', { retries: 2, retryDelayMs: 1 }).catch((err: unknown) => err);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(error).toBeInstanceOf(GradBuddyError);
    expect((error as GradBuddyError).unavailable).toBe(true);
  });

  it('treats an unreadable 200 answer as unavailable so the saved sample can take over', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response('<html>gateway</html>', { status: 200 })));
    const error = await getColleges('MN', { retries: 0 }).catch((err: unknown) => err);
    expect((error as GradBuddyError).unavailable).toBe(true);
  });

  it('treats a timeout as unavailable', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const error = await getColleges('MN', { retries: 0, timeoutMs: 20 }).catch((err: unknown) => err);
    expect((error as GradBuddyError).unavailable).toBe(true);
    expect((error as GradBuddyError).message).toMatch(/too long/i);
  });
});
