// Run with: npm run build && npm test   (tests execute the compiled dist/ output)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { NodeApiError } = require('n8n-workflow');
const {
	computeRetryDelayMs,
	getErrorStatus,
	revenueBaseApiRequest,
	DEFAULT_RATE_LIMIT_POLICY,
} = require('../dist/nodes/RevenueBase/GenericFunctions');

const node = { id: '1', name: 'RevenueBase', type: 'revenueBase', typeVersion: 1, position: [0, 0], parameters: {} };
const rateLimited = (headers = {}) => ({ httpCode: '429', response: { status: 429, headers } });

function ctx(responses) {
	const calls = [];
	return {
		calls,
		getNode: () => node,
		helpers: {
			httpRequestWithAuthentication: async function (credType, options) {
				calls.push({ credType, options });
				const next = responses.shift();
				if (next instanceof Error || (next && next.httpCode)) throw next;
				return next;
			},
		},
	};
}

test('getErrorStatus reads NodeApiError.httpCode', () => {
	const err = new NodeApiError(node, { message: 'Too Many Requests' }, { httpCode: '429' });
	assert.equal(getErrorStatus(err), 429);
	assert.equal(getErrorStatus({ response: { status: 503 } }), 503);
	assert.equal(getErrorStatus(new Error('boom')), undefined);
});

test('computeRetryDelayMs honours Retry-After seconds, HTTP date and X-RateLimit-Reset', () => {
	const p = DEFAULT_RATE_LIMIT_POLICY;
	const now = Date.UTC(2026, 0, 1, 0, 0, 0);
	assert.equal(computeRetryDelayMs(rateLimited({ 'Retry-After': '2' }), 0, p, now), 2000);
	assert.equal(computeRetryDelayMs(rateLimited({ 'retry-after': new Date(now + 3000).toUTCString() }), 0, p, now), 3000);
	assert.equal(computeRetryDelayMs(rateLimited({ 'x-ratelimit-reset': String(now / 1000 + 4) }), 0, p, now), 4000);
	assert.equal(computeRetryDelayMs(rateLimited({ 'retry-after': '3600' }), 0, p, now), p.maxDelayMs, 'clamped');
	assert.equal(computeRetryDelayMs(rateLimited({ 'retry-after': '-5' }), 0, p, now), 0, 'never negative');
});

test('computeRetryDelayMs falls back to exponential backoff 1,2,4,8,16s', () => {
	const delays = [0, 1, 2, 3, 4].map((a) => computeRetryDelayMs(rateLimited(), a, DEFAULT_RATE_LIMIT_POLICY));
	assert.deepEqual(delays, [1000, 2000, 4000, 8000, 16000]);
});

test('revenueBaseApiRequest retries 429 then returns the successful body', async () => {
	const waits = [];
	const c = ctx([rateLimited({ 'retry-after': '1' }), rateLimited(), { result: 'valid' }]);
	const out = await revenueBaseApiRequest.call(c, { url: 'x' }, DEFAULT_RATE_LIMIT_POLICY, async (ms) => waits.push(ms));
	assert.deepEqual(out, { result: 'valid' });
	assert.equal(c.calls.length, 3);
	assert.deepEqual(waits, [1000, 2000]);
	assert.ok(c.calls.every((x) => x.credType === 'revenueBaseApi'));
});

test('revenueBaseApiRequest gives up after maxRetries and rethrows the original error', async () => {
	const last = rateLimited();
	const c = ctx([rateLimited(), rateLimited(), last]);
	const policy = { ...DEFAULT_RATE_LIMIT_POLICY, maxRetries: 2 };
	await assert.rejects(revenueBaseApiRequest.call(c, { url: 'x' }, policy, async () => {}), (e) => e === last);
	assert.equal(c.calls.length, 3);
});

test('revenueBaseApiRequest does not retry non-429 errors', async () => {
	const err = new NodeApiError(node, { message: 'Unauthorized' }, { httpCode: '401' });
	const c = ctx([err, { never: 'reached' }]);
	await assert.rejects(revenueBaseApiRequest.call(c, { url: 'x' }, DEFAULT_RATE_LIMIT_POLICY, async () => {}), (e) => e === err);
	assert.equal(c.calls.length, 1);
});
