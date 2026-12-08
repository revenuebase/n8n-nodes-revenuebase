import type { IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { sleep } from 'n8n-workflow';

/**
 * Retry policy for HTTP 429 (rate limited) responses.
 *
 * RevenueBase documents 1 request/second per user for POST /v2/email/verify and
 * 10 requests/second (shared) for the contact/company routes. A 429 means the
 * request was rejected before processing, so it is safe to re-send for every
 * operation, including batch upload.
 * See https://docs.revenuebase.ai/api-reference/v2/rate-limits
 */
export interface RateLimitRetryPolicy {
	/** Number of additional attempts after the first 429. 0 disables retrying. */
	maxRetries: number;
	/** First fallback delay when no Retry-After / X-RateLimit-Reset is available. */
	baseDelayMs: number;
	/** Upper bound for any single wait, including server-provided Retry-After. */
	maxDelayMs: number;
}

export const DEFAULT_RATE_LIMIT_POLICY: RateLimitRetryPolicy = {
	maxRetries: 5,
	baseDelayMs: 1000,
	maxDelayMs: 30000,
};

type HeaderBag = Record<string, unknown> | undefined;

interface ErrorLike {
	httpCode?: string | number | null;
	cause?: { response?: { status?: number; headers?: HeaderBag } };
	response?: { status?: number; headers?: HeaderBag };
}

function readHeader(headers: HeaderBag, name: string): string | undefined {
	if (!headers) return undefined;
	const wanted = name.toLowerCase();
	for (const key of Object.keys(headers)) {
		if (key.toLowerCase() === wanted) {
			const value = headers[key];
			if (Array.isArray(value)) return value.length ? String(value[0]) : undefined;
			return value === undefined || value === null ? undefined : String(value);
		}
	}
	return undefined;
}

/** Returns the HTTP status carried by an error thrown from the n8n request helpers. */
export function getErrorStatus(error: unknown): number | undefined {
	const e = error as ErrorLike | undefined;
	if (!e) return undefined;
	const candidates = [e.httpCode, e.response?.status, e.cause?.response?.status];
	for (const candidate of candidates) {
		const parsed =
			typeof candidate === 'number' ? candidate : parseInt(String(candidate ?? ''), 10);
		if (Number.isFinite(parsed)) return parsed;
	}
	return undefined;
}

/**
 * Computes how long to wait before the next attempt.
 * Order of precedence: Retry-After (seconds or HTTP date) → X-RateLimit-Reset
 * (unix seconds) → exponential backoff (base * 2^attempt). Always clamped to
 * [0, maxDelayMs].
 */
export function computeRetryDelayMs(
	error: unknown,
	attempt: number,
	policy: RateLimitRetryPolicy,
	now: number = Date.now(),
): number {
	const e = error as ErrorLike | undefined;
	const headers = e?.cause?.response?.headers ?? e?.response?.headers;
	let delay: number | undefined;

	const retryAfter = readHeader(headers, 'retry-after');
	if (retryAfter !== undefined) {
		const seconds = Number(retryAfter);
		if (Number.isFinite(seconds)) {
			delay = seconds * 1000;
		} else {
			const date = Date.parse(retryAfter);
			if (Number.isFinite(date)) delay = date - now;
		}
	}

	if (delay === undefined) {
		const reset = Number(readHeader(headers, 'x-ratelimit-reset'));
		if (Number.isFinite(reset) && reset > 0) delay = reset * 1000 - now;
	}

	if (delay === undefined) delay = policy.baseDelayMs * Math.pow(2, attempt);

	return Math.min(Math.max(delay, 0), policy.maxDelayMs);
}

/**
 * Sends an authenticated RevenueBase request and transparently retries HTTP 429
 * responses. Any other error is re-thrown unchanged so existing error handling
 * (continueOnFail, NodeApiError wrapping) keeps working.
 */
export async function revenueBaseApiRequest(
	this: IExecuteFunctions,
	options: IHttpRequestOptions,
	policy: RateLimitRetryPolicy = DEFAULT_RATE_LIMIT_POLICY,
	// Injected for unit tests; production code uses n8n-workflow's sleep.
	wait: (ms: number) => Promise<void> = sleep,
): ReturnType<IExecuteFunctions['helpers']['httpRequestWithAuthentication']> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await this.helpers.httpRequestWithAuthentication.call(this, 'revenueBaseApi', options);
		} catch (error) {
			if (getErrorStatus(error) !== 429 || attempt >= policy.maxRetries) throw error;
			await wait(computeRetryDelayMs(error, attempt, policy));
		}
	}
}
