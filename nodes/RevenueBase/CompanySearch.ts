import type { IDataObject } from 'n8n-workflow';

export interface CompanyLocation extends IDataObject {
	headquarters_country?: string;
	headquarters_state?: string;
	headquarters_city?: string;
	headquarters_street?: string;
	headquarters_zip?: string;
}

function equals(column: string, value: string): IDataObject {
	return { type: 'condition', column, operator: 'eq', value };
}

// Country names as RevenueBase records them, where they differ from Intl.DisplayNames or where
// more than one spelling is in use. Source: https://docs.revenuebase.ai/docs/data-features/data-coverage
const RECORDED_COUNTRY_NAMES: Record<string, string[]> = {
	AG: ['Antigua and Barbuda'],
	AX: ['Åland Islands', 'Aland Islands'],
	BA: ['Bosnia and Herzegovina'],
	BL: ['St. Barths'],
	BN: ['Brunei Darussalam'],
	BQ: ['Bonaire, Saint Eustatius and Saba'],
	CD: ['Dr Congo'],
	CG: ['Congo Republic'],
	CI: ["Cote d'Ivoire", "Côte D'Ivoire"],
	CV: ['Cabo Verde'],
	CW: ['Curaçao', 'Curacao'],
	CZ: ['Czech Republic', 'Czechia'],
	FM: ['Micronesia, Fed. Sts.'],
	FO: ['Faroe Islands', 'Faeroe Islands'],
	GS: ['South Georgia and South Sandwich Is.'],
	HK: ['Hong Kong'],
	HM: ['Heard and McDonald Islands'],
	KG: ['Kyrgyzstan', 'Kyrgyz Republic'],
	KN: ['St. Kitts and Nevis'],
	MF: ['Saint-Martin'],
	MM: ['Myanmar'],
	MO: ['Macau'],
	PM: ['St. Pierre and Miquelon'],
	PN: ['Pitcairn'],
	PS: ['Palestine'],
	RE: ['Réunion', 'Reunion'],
	SJ: ['Svalbard and Jan Mayen Islands'],
	ST: ['Sao Tome and Principe'],
	TC: ['Turks and Caicos Islands'],
	TT: ['Trinidad and Tobago'],
	UM: ['United States Minor Outlying Islands'],
	VA: ['Vatican'],
	VC: ['St. Vincent and the Grenadines'],
	VI: ['United States Virgin Islands'],
	WF: ['Wallis and Futuna Islands'],
};

/** The API filters on the country name, while this node asks for an ISO alpha-2 code. */
export function toCountryNames(country: string): string[] {
	if (country.length > 3) return [country];

	const code = country.toUpperCase();
	if (RECORDED_COUNTRY_NAMES[code]) return RECORDED_COUNTRY_NAMES[code];

	const name = /^[A-Z]{2}$/.test(code)
		? new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(code)
		: undefined;
	if (!name) throw new Error(`"${country}" is not a valid ISO 3166-1 alpha-2 country code`);
	return [name];
}

// Expressions can return numbers, for example a company called 1800.
function toText(value: unknown): string {
	return String(value ?? '').trim();
}

function locationConditions(location: CompanyLocation): IDataObject[] {
	// Company Preview has no headquarters street or postal code field. Saved workflows can still
	// carry these values, and dropping them would return companies the user meant to filter out.
	if (toText(location.headquarters_street) || toText(location.headquarters_zip)) {
		throw new Error(
			'The RevenueBase API can no longer filter companies by headquarters street or zip. Remove these fields and use city, state or country instead.',
		);
	}

	const conditions: IDataObject[] = [];
	const country = toText(location.headquarters_country);
	const state = toText(location.headquarters_state);
	const city = toText(location.headquarters_city);
	if (country) {
		conditions.push({
			type: 'condition',
			column: 'HEADQUARTERS_COUNTRY_NAME_ORG',
			operator: 'in',
			valueList: toCountryNames(country),
		});
	}
	if (state) conditions.push(equals('HEADQUARTERS_STATE_NAME_ORG', state));
	if (city) conditions.push(equals('HEADQUARTERS_CITY_ORG', city));
	return conditions;
}

function group(children: IDataObject[]): IDataObject {
	return { type: 'group', op: 'AND', children };
}

export function buildResolveBody(
	name: string,
	limit: number,
	location: CompanyLocation,
): IDataObject {
	const companyName = toText(name);
	if (!companyName) throw new Error('Enter a company name');
	return {
		filter: group([equals('COMPANY_NAME_ORG', companyName), ...locationConditions(location)]),
		limit,
	};
}

export function buildDiscoverBody(
	text: string,
	limit: number,
	location: CompanyLocation,
): IDataObject {
	const searchText = toText(text);
	if (!searchText) throw new Error('Enter a keyword or description to search for');
	return {
		filter: group([
			{ type: 'semantic', on: 'company', text: searchText, match: 'similar' },
			...locationConditions(location),
		]),
		limit,
		// Results are only sorted by similarity when scores are requested.
		includeScores: true,
	};
}
