import type { INodeProperties } from 'n8n-workflow';

export const companyOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: {
			show: {
				resource: ['company'],
			},
		},
		options: [
			{
				name: 'Discover',
				value: 'discover',
				description:
					'Search for companies using a keyword or natural-language description (up to 2,000 results ranked by similarity)',
				action: 'Discover companies by keyword',
			},
			{
				name: 'Resolve',
				value: 'resolve',
				description:
					'Look up a company by its exact name and return firmographic data',
				action: 'Resolve a company name',
			},
		],
		default: 'resolve',
	},
];

export const companyFields: INodeProperties[] = [
	// ── Resolve ──────────────────────────────────────────────────────
	{
		displayName: 'Company Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'Stripe',
		description: 'The exact company name as it appears in RevenueBase',
		displayOptions: {
			show: {
				resource: ['company'],
				operation: ['resolve'],
			},
		},
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: {
			show: {
				resource: ['company'],
				operation: ['resolve'],
			},
		},
		options: [
			{
				displayName: 'Headquarters City',
				name: 'headquarters_city',
				type: 'string',
				default: '',
				placeholder: 'San Francisco',
				description: 'Filter results to companies headquartered in this city (case-sensitive)',
			},
			{
				displayName: 'Headquarters Country',
				name: 'headquarters_country',
				type: 'string',
				default: '',
				placeholder: 'US',
				description:
					'Filter results to companies headquartered in this country (ISO 3166-1 alpha-2 code)',
			},
			{
				displayName: 'Headquarters State',
				name: 'headquarters_state',
				type: 'string',
				default: '',
				placeholder: 'California',
				description:
					'Filter results to companies headquartered in this state or region, spelled as in RevenueBase',
			},
			{
				displayName: 'Result Count',
				name: 'result_count',
				type: 'number',
				default: 3,
				description: 'Maximum number of matching records to return',
				typeOptions: {
					minValue: 1,
				},
			},
		],
	},

	// ── Discover ─────────────────────────────────────────────────────
	{
		displayName: 'Semantic Search',
		name: 'keyword',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'cloud security software',
		description: 'Keywords or natural-language description to search companies by',
		displayOptions: {
			show: {
				resource: ['company'],
				operation: ['discover'],
			},
		},
	},
	{
		displayName: 'Result Count',
		name: 'result_count',
		type: 'number',
		default: 10,
		description: 'Number of results to return. Must be between 1 and 2000.',
		typeOptions: {
			minValue: 1,
			maxValue: 2000,
		},
		displayOptions: {
			show: {
				resource: ['company'],
				operation: ['discover'],
			},
		},
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: {
			show: {
				resource: ['company'],
				operation: ['discover'],
			},
		},
		options: [
			{
				displayName: 'Headquarters City',
				name: 'headquarters_city',
				type: 'string',
				default: '',
				placeholder: 'San Francisco',
				description: 'Filter results to companies headquartered in this city (case-sensitive)',
			},
			{
				displayName: 'Headquarters Country',
				name: 'headquarters_country',
				type: 'string',
				default: '',
				placeholder: 'US',
				description:
					'Filter results to companies headquartered in this country (ISO 3166-1 alpha-2 code)',
			},
			{
				displayName: 'Headquarters State',
				name: 'headquarters_state',
				type: 'string',
				default: '',
				placeholder: 'California',
				description:
					'Filter results to companies headquartered in this state or region, spelled as in RevenueBase',
			},
		],
	},
];
