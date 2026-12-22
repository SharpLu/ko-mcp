/**
 * Probes: one argument set per tool, chosen so that EVERY declared upstream leg
 * and EVERY declared param actually reaches the transport.
 *
 * The registry would be worth little if it were only compared with itself. The
 * behaviour gate runs each tool handler for real against a mocked transport and
 * compares what the code does with what the registry says it does, so a probe
 * that skips an input is a hole in the gate -- hence the assertion that every
 * probe covers every key of the tool's zod schema.
 *
 * `institution` is deliberately free text for the two tools with a
 * name-resolution leg: a CIK or slug short-circuits resolve.ts and that leg
 * would never be observed.
 */
import { registerInstitutionTools } from '../../tools/institutions.js';
import { registerStockTools } from '../../tools/stocks.js';
import { registerInsiderTools } from '../../tools/insiders.js';
import { registerCongressTools } from '../../tools/congress.js';
import { registerSearchTool } from '../../tools/search.js';
import { registerForm144Tools } from '../../tools/form144.js';
import { registerFilingTools } from '../../tools/filings.js';
import { registerFinancialTools } from '../../tools/financials.js';
import { registerMacroTools } from '../../tools/macro.js';
import { registerGovTools } from '../../tools/gov.js';
import { registerCryptoTools } from '../../tools/crypto.js';
import { registerEuTools } from '../../tools/eu.js';
import { makeFakeServer, type CapturedTool } from '../helpers.js';

export const PROBES: Record<string, Record<string, unknown>> = {
  get_gov_contracts: { ticker: 'BA', period: '1Y', agency: '097', sub_agency: '2100', include: 'actions', sort: 'amount', page: 2, limit: 25 },
  search_gov_contracts: { view: 'actions', ticker: 'BA', agency: '097', sub_agency: '2100', period: '1Y', recipient: 'BOEING', naics: '3364', award_type: 'D', min_amount: '1000000', sort_actions: 'amount', page: 2, limit: 25 },
  get_institution_holdings: { institution: 'Berkshire Hathaway', ticker: 'GOOG', entity: 'filer', page: 2, limit: 25 },
  list_institutions: { search: 'Baupost', page: 2, limit: 25 },
  get_stock_profile: { ticker: 'AAPL' },
  get_stock_holders: { ticker: 'NVDA', page: 2, limit: 25 },
  get_stock_activity: { ticker: 'NVDA', quarters: 8 },
  get_stock_price: { ticker: 'AAPL', period: '3y', series: true, limit: 100 },
  get_stock_financials: { ticker: 'AAPL', period_type: 'annual', limit: 8 },
  get_insider_trades: { ticker: 'AAPL', executive_cik: '1214128', period: '1Y', page: 2, limit: 25 },
  list_insider_traders: { search: 'Musk', role: 'ceo', page: 2, limit: 25 },
  get_congress_trades: {
    chamber: 'house', party: 'D', ticker: 'NVDA', state: 'CA',
    search: 'Pelosi', sort: 'recent', page: 2, limit: 25,
  },
  get_congress_member: { member: 'nancy-pelosi', page: 2, limit: 25 },
  search: { query: 'apple', limit: 5 },
  get_form144_notices: { ticker: 'AAPL', insider_cik: '1214128', limit: 25 },
  sec_list_filings: { cik: '320193', form_type: '10-K', from: '2024-01-01', to: '2024-12-31', limit: 25 },
  sec_get_filing_index: { cik: '320193', accession_no: '0000320193-24-000123' },
  sec_get_filing_document: {
    cik: '320193', accession_no: '0000320193-24-000123',
    file: 'aapl-20240928.htm', include_excerpt: true,
  },
  get_treasury_yields: { days: 30 },
  get_fed_rates: { days: 30 },
  get_economic_indicators: { category: 'cpi', days: 365, page: 2, limit: 25 },
  get_ftd_data: { ticker: 'GME', days: 90, page: 2, limit: 25 },
  get_financial_stress: { days: 365, page: 2, limit: 25 },
  get_crypto_exposure: {},
  get_crypto_holders: { product: 'IBIT', page: 2, limit: 25 },
  get_crypto_holder: { institution: 'Goldman Sachs' },
  get_eu_markets: {},
  get_eu_insider_dealings: { country: 'se', issuer: 'lei:549300UINV5RINHGMG07', page: 2, limit: 25 },
  get_eu_major_holdings: { country: 'nl', issuer: 'co:kvk:33216172', page: 2, limit: 25 },
  get_eu_short_positions: { country: 'se', issuer: 'isin:SE0000806994', page: 2, limit: 25 },
  get_eu_annual_reports: { country: 'dk', issuer: 'lei:549300UINV5RINHGMG07', page: 2, limit: 25 },
  get_eu_issuer: { country: 'se', issuer: 'lei:549300UINV5RINHGMG07' },
};

/**
 * Extra argument sets for tools whose legs are MUTUALLY EXCLUSIVE, so no single
 * probe can reach them all. The behaviour gate runs the main probe AND every
 * variant and judges the union of the calls: each declared leg must be seen,
 * nothing undeclared may be sent. The union covers all inputs and, separately for each upstream leg, all wire
 * parameters. Every individual call must remain a subset of its declaration.
 */
export const PROBE_VARIANTS: Record<string, Array<Record<string, unknown>>> = {
  get_gov_contracts: [
    { ticker: 'BA', fiscal_year: 2026, include: 'actions', page: 1, limit: 50 },
    { ticker: 'BA', from: '2025-10-01', to: '2026-03-31', include: 'actions', page: 1, limit: 50 },
    { ticker: 'BA', award_id: 'CONT_AWD_X', page: 1, limit: 50 },
  ],
  search_gov_contracts: [
    { view: 'actions', fiscal_year: 2026, page: 1, limit: 50 },
    { view: 'actions', from: '2025-10-01', to: '2026-03-31', page: 1, limit: 50 },
    { view: 'companies', fiscal_year: 2026, agency: '097', sort_companies: 'gross', page: 2, limit: 25 },
    { view: 'companies', ticker: 'BA', sub_agency: '2100', period: '1Y', page: 1, limit: 50 },
    { view: 'companies', from: '2025-10-01', to: '2026-03-31', page: 1, limit: 50 },
  ],
  // executive_cik present -> /insider/:cik/transactions (main probe);
  // absent -> /insider-trades (this variant).
  get_insider_trades: [{ ticker: 'AAPL', period: '1Y', page: 2, limit: 25 }],
};

/**
 * Canned upstream payloads. Only the legs whose RESULT decides whether a later
 * leg runs need to be realistic: resolve.ts returns null on an empty match list
 * and the tool then never calls its primary route. Everything else may throw
 * during rendering -- the transport call has already been recorded by then.
 */
export function cannedResponse(path: string): unknown {
  if (path === '/api/v1/institutions') {
    return [{ cik: '1067983', name: 'Berkshire Hathaway', slug: 'berkshire-hathaway' }];
  }
  if (path.endsWith('/share')) {
    return { url: 'https://api.meigu.io/signed', expires_at: '2026-09-13T00:00:00Z' };
  }
  return [];
}

export function registerAllTools(): Map<string, CapturedTool> {
  const { server, tools } = makeFakeServer();
  const config = { baseUrl: 'https://api.meigu.io', apiKey: '' };
  registerInstitutionTools(server, config);
  registerStockTools(server, config);
  registerInsiderTools(server, config);
  registerCongressTools(server, config);
  registerSearchTool(server, config);
  registerForm144Tools(server, config);
  registerFilingTools(server, config);
  registerFinancialTools(server, config);
  registerMacroTools(server, config);
  registerCryptoTools(server, config);
  registerEuTools(server, config);
  registerGovTools(server, config);
  return tools;
}

/** `/api/v1/holdings/:cik` -> matcher for the concrete paths it can produce. */
export function templateToRegExp(template: string): RegExp {
  const escaped = template
    .split('/')
    .map((seg) => (seg.startsWith(':') ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('/');
  return new RegExp(`^${escaped}$`);
}
