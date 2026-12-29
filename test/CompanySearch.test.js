const assert = require('node:assert/strict');
const { test } = require('node:test');

const { RevenueBase } = require('../dist/nodes/RevenueBase/RevenueBase.node.js');

const PREVIEW_URL = 'https://api.revenuebase.ai/v2/contact/company/preview';

async function run(params, { response = { rows: [] }, continueOnFail = false } = {}) {
	const requests = [];
	const context = {
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name) => ({ resource: 'company', additionalFields: {}, ...params })[name],
		getNode: () => ({ name: 'RevenueBase', type: 'revenueBase', typeVersion: 1 }),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async (_credential, options) => {
				requests.push(options);
				return response;
			},
			returnJsonArray: (data) => [data].flat().map((json) => ({ json })),
			constructExecutionMetaData: (items, { itemData }) =>
				items.map((item) => ({ ...item, pairedItem: itemData })),
		},
	};
	const [output] = await new RevenueBase().execute.call(context);
	return { requests, output };
}

const resolve = (additionalFields) => ({
	operation: 'resolve',
	name: 'Stripe',
	additionalFields,
});

test('Resolve looks up the exact name through Company Preview', async () => {
	const rows = [{ RBID_ORG: 'rb-1', COMPANY_NAME_ORG: 'Stripe' }];
	const { requests, output } = await run(resolve({}), { response: { rows, rowCount: 1 } });

	assert.equal(requests.length, 1);
	assert.equal(requests[0].method, 'POST');
	assert.equal(requests[0].url, PREVIEW_URL);
	assert.deepEqual(requests[0].body, {
		filter: {
			type: 'group',
			op: 'AND',
			children: [
				{ type: 'condition', column: 'COMPANY_NAME_ORG', operator: 'eq', value: 'Stripe' },
			],
		},
		limit: 3,
	});
	assert.deepEqual(output, [{ json: { companies: rows }, pairedItem: { item: 0 } }]);
});

test('Discover sends a semantic filter and asks for ranked results', async () => {
	const { requests } = await run({
		operation: 'discover',
		keyword: 'cloud security software',
		result_count: 25,
		additionalFields: {
			headquarters_country: 'us',
			headquarters_state: 'California',
			headquarters_city: 'San Francisco',
		},
	});

	const countryIn = (...valueList) => ({
		type: 'condition',
		column: 'HEADQUARTERS_COUNTRY_NAME_ORG',
		operator: 'in',
		valueList,
	});
	const equals = (column, value) => ({ type: 'condition', column, operator: 'eq', value });
	assert.equal(requests[0].url, PREVIEW_URL);
	assert.deepEqual(requests[0].body, {
		filter: {
			type: 'group',
			op: 'AND',
			children: [
				{ type: 'semantic', on: 'company', text: 'cloud security software', match: 'similar' },
				countryIn('United States'),
				equals('HEADQUARTERS_STATE_NAME_ORG', 'California'),
				equals('HEADQUARTERS_CITY_ORG', 'San Francisco'),
			],
		},
		limit: 25,
		includeScores: true,
	});
});

test('Resolve keeps a custom result count and a full country name', async () => {
	const { requests } = await run(
		resolve({ result_count: 7, headquarters_country: 'United Kingdom' }),
	);
	assert.equal(requests[0].body.limit, 7);
	assert.deepEqual(requests[0].body.filter.children[1].valueList, ['United Kingdom']);
});

for (const [field, value, message] of [
	['headquarters_zip', '94105', /street or zip/],
	['headquarters_street', '123 Main St', /street or zip/],
	['headquarters_country', 'XX', /country code/],
	['headquarters_country', 'USA', /country code/],
]) {
	test(`${field}=${value} fails with a clear message instead of being ignored`, async () => {
		const { requests, output } = await run(resolve({ [field]: value }), { continueOnFail: true });
		assert.equal(requests.length, 0);
		assert.match(output[0].json.error, message);
	});
}

for (const [code, names] of [
	['HK', ['Hong Kong']],
	['cz', ['Czech Republic', 'Czechia']],
	['TR', ['Türkiye']],
]) {
	test(`country ${code} is sent as ${names.join(' or ')}`, async () => {
		const { requests } = await run(resolve({ headquarters_country: code }));
		assert.deepEqual(requests[0].body.filter.children[1].valueList, names);
	});
}

test('A numeric company name from an expression is sent as text', async () => {
	const { requests } = await run({ ...resolve({}), name: 1800 });
	assert.equal(requests[0].body.filter.children[0].value, '1800');
});

test('An empty company name stops the node before any request', async () => {
	await assert.rejects(run({ ...resolve({}), name: ' ' }), /Enter a company name/);
});

test('A response without rows is reported as an error', async () => {
	await assert.rejects(run(resolve({}), { response: {} }), /without company rows/);
});
