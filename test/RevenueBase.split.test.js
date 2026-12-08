// Run with: npm run build && npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RevenueBase, splitCompanies } = require('../dist/nodes/RevenueBase/RevenueBase.node');

const discoverResponse = { companies: [{ company_name: 'A' }, { company_name: 'B' }, { company_name: 'C' }] };

function run(params) {
	const ctx = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
		getNode: () => ({ name: 'RevenueBase' }),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async () => JSON.parse(JSON.stringify(discoverResponse)),
			returnJsonArray: (d) => (Array.isArray(d) ? d : [d]).map((json) => ({ json })),
			constructExecutionMetaData: (data, { itemData }) => data.map((d) => ({ ...d, pairedItem: itemData })),
		},
	};
	return new RevenueBase().execute.call(ctx);
}

const base = { resource: 'company', operation: 'discover', keyword: 'saas', result_count: 3, additionalFields: {} };

test('default (splitIntoItems=false) keeps the v1.0.1 output shape: one item with companies[]', async () => {
	const [out] = await run({ ...base, splitIntoItems: false });
	assert.equal(out.length, 1);
	assert.equal(out[0].json.companies.length, 3);
});

test('parameter absent (workflows saved before this change) behaves like false', async () => {
	const [out] = await run(base);
	assert.equal(out.length, 1);
});

test('splitIntoItems=true emits one item per company, all paired to the input item', async () => {
	const [out] = await run({ ...base, splitIntoItems: true });
	assert.deepEqual(out.map((o) => o.json.company_name), ['A', 'B', 'C']);
	assert.ok(out.every((o) => o.pairedItem.item === 0));
});

test('splitCompanies leaves unexpected shapes untouched', () => {
	assert.deepEqual(splitCompanies({ detail: 'x' }), { detail: 'x' });
	assert.deepEqual(splitCompanies([{ a: 1 }]), [{ a: 1 }]);
	assert.deepEqual(splitCompanies({ companies: [] }), []);
});
