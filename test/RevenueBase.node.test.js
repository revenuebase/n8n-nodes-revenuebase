// End-to-end execute() test with a mocked IExecuteFunctions context.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RevenueBase } = require('../dist/nodes/RevenueBase/RevenueBase.node');

function makeContext({ items, params, responses }) {
	const calls = [];
	return {
		calls,
		getInputData: () => items,
		getNodeParameter: (name, i) => params[i][name],
		getNode: () => ({ name: 'RevenueBase', type: 'revenueBase', typeVersion: 1, parameters: {} }),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async function (_cred, options) {
				calls.push(options);
				const next = responses.shift();
				if (next && next.httpCode) throw next;
				return next;
			},
			returnJsonArray: (d) => (Array.isArray(d) ? d : [d]).map((json) => ({ json })),
			constructExecutionMetaData: (data, { itemData }) => data.map((d) => ({ ...d, pairedItem: itemData })),
		},
	};
}

test('Email verify: a 429 (Retry-After: 0) on item 2 is retried instead of failing the whole run', async () => {
	const items = [{ json: {} }, { json: {} }, { json: {} }];
	const params = ['a@x.com', 'b@x.com', 'c@x.com'].map((email) => ({ resource: 'email', operation: 'verify', email, metadata: false }));
	const tooMany = { httpCode: '429', response: { status: 429, headers: { 'retry-after': '0' } } };
	const ctx = makeContext({ items, params, responses: [{ status: 'Valid' }, tooMany, { status: 'Invalid' }, { status: 'Unknown' }] });
	const [out] = await new RevenueBase().execute.call(ctx);
	assert.deepEqual(out.map((o) => o.json.status), ['Valid', 'Invalid', 'Unknown']);
	assert.equal(ctx.calls.length, 4, 'one extra call for the retried item');
	assert.deepEqual(ctx.calls.map((c) => c.body.email), ['a@x.com', 'b@x.com', 'b@x.com', 'c@x.com']);
});
