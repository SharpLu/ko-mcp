"""Synchronous resource namespaces for :class:`meigu_edgar.MeiguClient`."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Callable

from . import _endpoints as ep
from .result import ApiResult

Getter = Callable[[str, Mapping[str, Any]], ApiResult]


class _Resource:
    def __init__(self, get: Getter) -> None:
        self._get = get


class Institutions(_Resource):
    """13F institutional filers and their holdings (85M+ rows, 2013→today)."""

    def list(
        self,
        search: str | None = None,
        category: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """List institutions ranked by portfolio value.

        >>> meigu.institutions.list(search="berkshire")[0]["name"]
        'Berkshire Hathaway Inc'
        """
        return self._get(*ep.institutions_list(search, category, page, per_page))

    def get(self, cik: str) -> ApiResult:
        """Institution profile by CIK (e.g. Berkshire = ``"1067983"``)."""
        return self._get(*ep.institution_get(cik))

    def holdings(
        self,
        cik: str,
        quarter: str | None = None,
        ticker: str | None = None,
        action: str | None = None,
        scope: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Holdings for an institution (or manager family), latest quarter by default.

        ``quarter`` is a quarter-end date like ``"2026-03-31"``. ``action``
        filters by quarter-over-quarter change: ``NEW_POSITION``, ``ADDED``,
        ``TRIMMED``, ``CLEARED``, ``UNCHANGED``. Pass ``ticker`` with
        ``scope="all"`` for the full per-quarter trade history of one stock.
        """
        return self._get(
            *ep.institution_holdings(cik, quarter, ticker, action, scope, page, per_page)
        )

    def quarters(self, cik: str) -> ApiResult:
        """Available quarters for an institution.

        Returns an object: ``{"quarters": [...], "latest_quarter": ...}``.
        """
        return self._get(*ep.institution_quarters(cik))

    def activity(self, cik: str) -> ApiResult:
        """Quarterly buy/sell activity summary."""
        return self._get(*ep.institution_activity(cik))

    def similar(self, cik: str) -> ApiResult:
        """Institutions with a similar strategy profile."""
        return self._get(*ep.institution_similar(cik))


class Stocks(_Resource):
    """Company profiles, prices, financials, and institutional ownership."""

    def list(
        self,
        search: str | None = None,
        sector: str | None = None,
        page: int = 1,
        per_page: int = 24,
    ) -> ApiResult:
        """Search / browse stocks."""
        return self._get(*ep.stocks_list(search, sector, page, per_page))

    def get(self, ticker: str) -> ApiResult:
        """Stock profile: company info, key stats, latest ownership summary."""
        return self._get(*ep.stock_get(ticker))

    def price(
        self,
        ticker: str,
        days: int | None = None,
        start_date: str | None = None,
        end_date: str | None = None,
        page: int = 1,
        per_page: int = 500,
    ) -> ApiResult:
        """Daily OHLCV history (most recent first)."""
        return self._get(*ep.stock_price(ticker, days, start_date, end_date, page, per_page))

    def holders(
        self,
        ticker: str,
        quarter: str | None = None,
        action: str | None = None,
        page: int = 1,
        per_page: int = 12,
    ) -> ApiResult:
        """Institutional holders of a ticker (13F, family-consolidated).

        Note: rows are nested — use ``result.rows`` (handled automatically).
        """
        return self._get(*ep.stock_holders(ticker, quarter, action, page, per_page))

    def activity(self, ticker: str, quarters: int = 8) -> ApiResult:
        """Institutional accumulation/distribution across recent quarters."""
        return self._get(*ep.stock_activity(ticker, quarters))

    def financials(self, ticker: str) -> ApiResult:
        """Latest reported financials."""
        return self._get(*ep.stock_financials(ticker))

    def financials_history(self, ticker: str) -> ApiResult:
        """Historical financials.

        Returns an object with ``quarterly`` and ``annual`` arrays.
        """
        return self._get(*ep.stock_financials_history(ticker))


class Insiders(_Resource):
    """Insider (Form 3/4/5) transactions by executives and directors."""

    def trades(
        self,
        ticker: str | None = None,
        role: str | None = None,
        period: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Recent insider trades, optionally filtered by ticker or role."""
        return self._get(*ep.insider_trades(ticker, role, period, page, per_page))

    def by_company(self, ticker: str) -> ApiResult:
        """Insiders who traded a company's stock."""
        return self._get(*ep.insider_by_company(ticker))

    def get(self, cik: str) -> ApiResult:
        """Profile of one insider (person) by CIK."""
        return self._get(*ep.insider_get(cik))

    def transactions(
        self,
        cik: str,
        ticker: str | None = None,
        signal: str | None = None,
        side: str | None = None,
        page: int = 1,
        per_page: int = 25,
    ) -> ApiResult:
        """One insider's transactions. ``side``: ``BUY`` or ``SELL``."""
        return self._get(*ep.insider_transactions(cik, ticker, signal, side, page, per_page))

    def executive_trades(self, ticker: str) -> ApiResult:
        """Executive trades for a ticker (the view behind the MCP tool)."""
        return self._get(*ep.executive_trades(ticker))


class Congress(_Resource):
    """US Congress member stock trades (STOCK Act disclosures)."""

    def trades(
        self,
        ticker: str | None = None,
        chamber: str | None = None,
        search: str | None = None,
        sort: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Congress trades. ``chamber``: house/senate. ``search``: member name.

        ``sort``: ``volume`` | ``trades`` | ``recent``. There is no party
        filter: the API does not implement one (the former ``party`` argument
        was silently ignored and has been removed).
        """
        return self._get(*ep.congress_trades(ticker, chamber, search, sort, page, per_page))

    def member(self, slug: str, page: int = 1, per_page: int = 50) -> ApiResult:
        """A member's trades by slug (e.g. ``"nancy-pelosi"``)."""
        return self._get(*ep.congress_member(slug, page, per_page))

    def stock(self, ticker: str, page: int = 1, per_page: int = 50) -> ApiResult:
        """All Congress trades in one ticker."""
        return self._get(*ep.congress_stock(ticker, page, per_page))


class Crypto(_Resource):
    """Institutional spot-BTC-ETF exposure derived from 13F filings."""

    def exposure_summary(self) -> ApiResult:
        """Market-wide exposure. Returns an object ``{complex, products}``."""
        return self._get(*ep.crypto_exposure_summary())

    def holders(
        self,
        product: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Institutions holding spot BTC ETFs (``product`` e.g. ``"IBIT"``)."""
        return self._get(*ep.crypto_holders(product, page, per_page))

    def holder(self, cik: str) -> ApiResult:
        """One institution's crypto ETF exposure."""
        return self._get(*ep.crypto_holder(cik))


class Form144(_Resource):
    """Form 144 notices — proposed insider sales filed before the trade."""

    def list(
        self,
        ticker: str | None = None,
        cik: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Recent Form 144 notices."""
        return self._get(*ep.form144_list(ticker, cik, page, per_page))


class Short(_Resource):
    """Short-side stress data: fails-to-deliver and Reg SHO threshold list."""

    def ftd(
        self,
        ticker: str | None = None,
        days: int = 90,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """SEC fails-to-deliver records."""
        return self._get(*ep.ftd(ticker, days, page, per_page))

    def reg_sho(
        self,
        symbol: str | None = None,
        min_consecutive_days: int | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Reg SHO threshold list (persistent settlement failures)."""
        return self._get(*ep.reg_sho(symbol, min_consecutive_days, page, per_page))


class Macro(_Resource):
    """US macro data. Requires a Pro plan or higher (403 on Free/demo)."""

    def treasury_yields(
        self,
        days: int = 30,
        from_: str | None = None,
        to: str | None = None,
    ) -> ApiResult:
        """Daily Treasury yield curve. **Pro+**"""
        return self._get(*ep.treasury_yields(days, from_, to))

    def fed_rates(self, days: int = 365, series: str | None = None) -> ApiResult:
        """Federal Reserve policy rates. **Pro+**"""
        return self._get(*ep.fed_rates(days, series))

    def economic_indicators(
        self,
        category: str | None = None,
        series_id: str | None = None,
        days: int = 365,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """CPI, unemployment, NFP, PPI, JOLTS. **Pro+**"""
        return self._get(*ep.economic_indicators(category, series_id, days, page, per_page))

    def financial_stress(
        self,
        days: int = 365,
        series_name: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """OFR Financial Stress Index. **Pro+** Paginated like every list method."""
        return self._get(*ep.financial_stress(days, series_name, page, per_page))


class Filings(_Resource):
    """SEC EDGAR source-document gateway (white-labeled, cached)."""

    def list(
        self,
        cik: str,
        form: str | None = None,
        from_: str | None = None,
        to: str | None = None,
        limit: int = 50,
    ) -> ApiResult:
        """List an entity's SEC filings (``form`` e.g. ``"10-K"``)."""
        return self._get(*ep.filings_list(cik, form, from_, to, limit))

    def index(self, cik: str, accession: str) -> ApiResult:
        """Enumerate the files inside one filing."""
        return self._get(*ep.filings_index(cik, accession))

    def share(self, cik: str, accession: str, file: str | None = None) -> ApiResult:
        """Mint a signed, keyless, browser-openable link to a document. **Paid**"""
        return self._get(*ep.filings_share(cik, accession, file))


class Eu(_Resource):
    """European market disclosures: Sweden, Netherlands, Denmark, UK (``country`` = se/nl/dk/uk).

    Until meigu.io activates a market its datasets raise ``NotFoundError`` with code
    ``DATASET_NOT_LIVE`` (pending -- not an outage); UK short positions raise
    ``DATASET_NOT_OFFERED``. Every row carries its source credit in ``source.attribution``.
    """

    def markets(self) -> ApiResult:
        """Status per market and dataset: live, pending (not activated yet) or not_offered."""
        return self._get(*ep.eu_markets())

    def insider_dealings(
        self,
        country: str,
        issuer: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Insider dealings (PDMR, MAR art. 19), newest disclosure first."""
        return self._get(*ep.eu_list(country, "insider_dealings", issuer, page, per_page))

    def major_holdings(
        self,
        country: str,
        issuer: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Major holdings (voting-rights) notifications, newest first."""
        return self._get(*ep.eu_list(country, "major_holdings", issuer, page, per_page))

    def short_positions(
        self,
        country: str,
        issuer: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Disclosed net short positions (not offered for the UK)."""
        return self._get(*ep.eu_list(country, "short_positions", issuer, page, per_page))

    def annual_reports(
        self,
        country: str,
        issuer: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        """Annual financial report filings, newest first."""
        return self._get(*ep.eu_list(country, "annual_reports", issuer, page, per_page))

    def issuer(self, country: str, issuer: str) -> ApiResult:
        """One issuer (an ``issuer.id`` from any EU row) with its newest rows per live dataset."""
        return self._get(*ep.eu_issuer(country, issuer))


class GovContracts(_Resource):
    """USAspending prime-contract obligations. Amounts remain exact decimal strings.

    Free covers trailing 92 days. History requires Pro. One window form per call.
    Automatic links cover companies listed today; no link is not proof of no contracts.
    """

    def company(
        self,
        ticker: str,
        *,
        period: str | None = None,
        fiscal_year: int | None = None,
        from_: str | None = None,
        to: str | None = None,
        agency: str | None = None,
        sub_agency: str | None = None,
    ) -> ApiResult:
        return self._get(
            *ep.gov_contracts_company(
                ticker,
                period=period,
                fiscal_year=fiscal_year,
                to=to,
                agency=agency,
                sub_agency=sub_agency,
                **{"from": from_},
            )
        )

    def transactions(
        self,
        ticker: str,
        *,
        period: str | None = None,
        fiscal_year: int | None = None,
        from_: str | None = None,
        to: str | None = None,
        agency: str | None = None,
        sub_agency: str | None = None,
        award_id: str | None = None,
        award_type: str | None = None,
        min_amount: str | None = None,
        sort: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        return self._get(
            *ep.gov_contracts_transactions(
                ticker,
                period=period,
                fiscal_year=fiscal_year,
                to=to,
                agency=agency,
                sub_agency=sub_agency,
                award_id=award_id,
                award_type=award_type,
                min_amount=min_amount,
                sort=sort,
                page=page,
                per_page=per_page,
                **{"from": from_},
            )
        )

    def search(
        self,
        *,
        ticker: str | None = None,
        period: str | None = None,
        fiscal_year: int | None = None,
        from_: str | None = None,
        to: str | None = None,
        agency: str | None = None,
        sub_agency: str | None = None,
        recipient: str | None = None,
        naics: str | None = None,
        award_type: str | None = None,
        min_amount: str | None = None,
        sort: str | None = None,
        facets: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        return self._get(
            *ep.gov_contracts_search(
                ticker=ticker,
                period=period,
                fiscal_year=fiscal_year,
                to=to,
                agency=agency,
                sub_agency=sub_agency,
                recipient=recipient,
                naics=naics,
                award_type=award_type,
                min_amount=min_amount,
                sort=sort,
                facets=facets,
                page=page,
                per_page=per_page,
                **{"from": from_},
            )
        )

    def companies(
        self,
        *,
        ticker: str | None = None,
        period: str | None = None,
        fiscal_year: int | None = None,
        from_: str | None = None,
        to: str | None = None,
        agency: str | None = None,
        sub_agency: str | None = None,
        sort: str | None = None,
        page: int = 1,
        per_page: int = 50,
    ) -> ApiResult:
        return self._get(
            *ep.gov_contracts_companies(
                ticker=ticker,
                period=period,
                fiscal_year=fiscal_year,
                to=to,
                agency=agency,
                sub_agency=sub_agency,
                sort=sort,
                page=page,
                per_page=per_page,
                **{"from": from_},
            )
        )

    def coverage(
        self,
    ) -> ApiResult:
        return self._get(
            *ep.gov_contracts_coverage(
            )
        )
