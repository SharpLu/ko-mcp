"""meigu_edgar — official Python SDK for the meigu.io financial data API.

Source-traced SEC & market data for AI agents and quants: 13F institutional
holdings, insider trades, Congress trading, crypto ETF exposure, macro
indicators, and the EDGAR filings gateway.

Quickstart (keyless demo mode)::

    from meigu_edgar import MeiguClient

    meigu = MeiguClient()
    for inst in meigu.institutions.list(search="berkshire"):
        print(inst["name"], inst["portfolio_value"])

Docs: https://github.com/SharpLu/meigu-mcp/tree/main/python
"""

from ._version import __version__
from .aresources import AsyncGovContracts
from .client import AsyncMeiguClient, MeiguClient
from .errors import (
    AuthenticationError,
    BadRequestError,
    MeiguError,
    NotFoundError,
    PlanRequiredError,
    RateLimitError,
    ServerError,
)
from .pagination import paginate
from .resources import GovContracts
from .result import ApiResult

#: Names used by the former ``ko-edgar`` package.
KoClient = MeiguClient
AsyncKoClient = AsyncMeiguClient
KoError = MeiguError

__all__ = [
    "__version__",
    "MeiguClient",
    "AsyncMeiguClient",
    "ApiResult",
    "GovContracts",
    "AsyncGovContracts",
    "paginate",
    "KoClient",
    "AsyncKoClient",
    "KoError",
    "MeiguError",
    "AuthenticationError",
    "BadRequestError",
    "NotFoundError",
    "PlanRequiredError",
    "RateLimitError",
    "ServerError",
]
