# The golden contract gate

> Counterpart of ko-api's 488-case gate, for the 32 MCP tools.
> Code: `src/contract/` (harness + manifest + fixtures), `scripts/golden-gate.mjs` (blocking),
> `scripts/golden-capture.mjs` (re-pin), `src/__tests__/contract/golden.test.ts` (offline half).

## 1. What it does, and what it refuses to do

Before this gate, the deploy workflow verified exactly two things after shipping:
`/health` answers, and `tools/list` returns at least 24 names. Both are satisfied
by a Worker that has forgotten how to render a single row. ko-api owns the JSON
these 32 tools read; a renamed field upstream turns every table into a header
with no body, and nothing in this repo would have noticed. That is the shape of
two mart freezes this org has already paid for (2026-06, 2026-07).

The gate replays 102 recorded tool calls (94 captures and 8 offline government-contract bootstrap captures) against the Worker **built from the
commit under test** and compares the **contract**:

| pinned | not pinned |
|---|---|
| JSON-RPC envelope shape (`result`, `content[]`, `isError`: names and types) | any price, total, share count, rank, weight or CIK |
| the literal `content[].type` values | any date |
| `isError`, exactly | how many rows came back |
| heading words, bold label text, section order | which rows came back |
| every table's column list, character for character | the order of rows |
| table-vs-prose (a table degenerating into a sentence is a failure) | |
| the *class* of an error: `meigu.io API error (403): Access forbidden ...` | the variable part of a leaked upstream URL (normalised to `<URL>`) |
| a zod `-32602` validation body, verbatim | |

Values are erased by `normalizeLine`: money, percents, ISO dates, accession
numbers, URLs, and then a backstop that turns **any remaining whitespace-delimited
token containing a digit** into `<VAL>`. Exactly two digit-bearing forms survive,
because both are classes rather than values: `meigu.io API error (NNN)` and
`(excerpt unavailable: NNN)`. A 403 becoming a 404 must fail the gate. A price
becoming a different price must not.

A zod `-32602` body is pinned **verbatim**, uniquely. zod generates it from the
tool's own input schema -- the required fields, the enum options, the clamp
bounds -- so it contains no data at all, and pinning it byte-for-byte pins the
tool's *input* contract for free.

## 2. The two anti-staleness properties

Both failure modes are ko-api's, both written up in `ko-api/AGENTS.md` §2 "Workflow and conventions" (purge before gate, stable shape across paths),
and both apply to a Worker sitting behind the same edge.

### The gate cannot grade a stale artefact (internal#231)

ko-api's golden gate probed a public URL. Cloudflare answered
`cf-cache-status: HIT, age: 15290`, so the gate graded the **previous** deploy
while reporting on the new one; wave A8's first deploy went red on a change that
was already live and correct. The fix there was `purge_everything` before
probing -- a mitigation that works only as long as someone remembers it.

Here staleness is not mitigated, it is **unreachable**:

1. **There is no published artefact in the loop.** `scripts/golden-gate.mjs`
   starts `wrangler dev` on an ephemeral loopback port, against the working
   tree, and kills it on the way out. The thing under test has no URL anyone
   else can reach and did not exist before this job.
2. **A remote base is refused, not merely discouraged.** `assertLoopback()` in
   `src/contract/skeleton.mjs` throws on any host that is not
   `127.0.0.1` / `localhost` / `[::1]`, and `runGoldenGate` calls it before its
   first fetch. Pointing this gate at `mcp.meigu.io` is not a configuration option.
   Two offline tests assert the refusal.
3. **It runs before the upload.** Red means nothing shipped, so there is never a
   deployed build for the gate to confuse with this one -- which also makes it a
   real gate rather than a post-mortem.

The Worker under test does still call `api.meigu.io`, and Cloudflare's edge may
well serve that from cache. That cannot make this gate stale: a cached ko-api
response is a response **from the same contract**, and the gate compares
contract and never values. A stale ko-api body has the same field names as a
fresh one.

### A conditional or time-varying field can never enter the assertions (internal#236)

ko-api's `/v1/dashboard/metrics` emitted `meta.cached` **only on a cache hit**.
The capture happened to be cold, the gate at 03:41Z happened to be warm, and the
build was byte-identical in between: the gate had become a coin flip, and the
fixture itself was the bug. Three mechanisms stop that here, in the order they
would catch it:

1. **At capture.** `golden-capture.mjs` probes every case **twice** and writes
   the fixture only if the two contracts agree. Disagreement is the cold-vs-warm
   comparison #236 never made; the script refuses the write and names the
   differing line, and the answer is to normalise the varying part or exclude
   the case with a reason -- never to pick a winner.
2. **At capture, again, structurally.** A skeleton cannot contain a value in the
   first place: `normalizeLine`'s backstop erases every digit-bearing token, and
   `buildCase` aborts the capture if `rawValuesIn` finds one anyway.
3. **Offline, on the committed bytes.** `npm test` scans every skeleton line of
   every case for a surviving raw value and fails the suite. Nothing looked at
   ko-api's committed fixture; something looks at this one, on every push, with
   no network involved.

`meta.cached`'s MCP analogue -- a section or line rendered only under some
runtime condition -- is caught by exactly the same machinery, because the
skeleton records which lines exist and in what order.

## 3. Counts

| | |
|---|---|
| tools covered | 32 / 32 (`tools/list` returns 32; the deploy check asserts `>= 32`) |
| fixture files | 32, one per tool, in `src/contract/golden/` |
| replayed cases | 102 (76 + 18 for the six EU tools on 2026-10-12, + 5 `pending` cases when SE went live, - 5 when UK and DK were both live, + 8 offline government-contract bootstrap cases) |
| excluded cases | 2, each with a written reason (below) |
| annotated known defects | 1 case: `list_institutions.empty` (see §4) |
| offline tests added | 37 (suite total 77 -> 114) |
| plan-gated tools pinning a 403 rather than data | 5 (§6) |
| activation-gated tools pinning only a pending state | 0 since SE went live (5 from 2026-10-12); the 5 EU dataset tools pin SE rows; no pending answer since every market is live (§6b) |

## 4. Known defects: annotated, never pinned

The M0 audit (`KO_MCP_TOOL_MATRIX_20260912.md`) found four live defects, so the
recordings this gate was seeded from contain **wrong output**. Pinning it would
freeze the bug into the contract and the gate would then block its own repair.

**One of the four is now fixed, and the mechanism is what fixed it honestly.**
internal#126 (a `limit` no upstream route read, plus three tools that sent no
row-count param at all) held four of the seven annotations. The fix made all four
probes stop holding, and the gate went red naming each one -- `rendered 5 data
rows; the defect renders exactly 50`, and `rendered 100` for `get_ftd_data` --
which is precisely the forced, deliberate re-pin this section was built for. The
four annotations and the `DEFECT_126_LIMIT` factory are gone, the five affected
fixtures were re-captured in that same PR, and `npm test` now asserts that **no
fixture cites #126 any more**: the absence is enforced the same way the presence
used to be.

The mechanism: the skeleton is defect-neutral by construction (row counts
collapse, values are erased), and the defect lives in a `knownDefect.probe` that
asserts **the bug is still there**. Fix the bug and the gate goes red naming the
issue, forcing a deliberate re-pin. A silent re-pin is unreachable.

| case | issue | probe | what a red means |
|---|---|---|---|
| `list_institutions.empty` | audit §3 warning 5 (no issue filed) | `headerWithoutRows` | the empty result became a soft sentence; re-pin |

**Retired 2026-10-09: the congress member headed-empty-table defect.**
The `empty` case already pins the keyless `SIGNIN_REQUIRED` error for page 9999;
it cannot exercise a successful empty response. The new `paper_only` case uses
`mccaul`, whose paper disclosures are absent from the machine-readable rows.
It pins the soft empty sentence and upstream coverage note, with no zero-trades
claim or empty table. Coverage also reaches `structuredContent`, preserving an
unknown paper count as null. `congress-coverage.test.ts` covers bare arrays,
missing/unknown coverage, mixed paper/electronic histories, and plan refusals.
The registry guard now permits only `list_institutions` to emit an empty table.

This case intentionally depends on McCaul remaining paper-only. If electronic
trades become available, inspect the new response before changing the case;
do not silently re-pin a populated history as the paper-only regression check.

**internal#127 (no timeout) was never annotated, and is now FIXED.** It had no
signature in a response body, only in latency: the same input produced a 60.2 s
502 once and a 404 the next time, so its case was excluded rather than pinned.
`koFetch` is now bounded at `KO_FETCH_TIMEOUT_MS` = 20 s -- under the 30 s the
upstream ko-api route declares, ~19x the slowest healthy call ever measured
(1,050 ms) -- and a stall raises `KoTimeoutError`, which reads as OUR limit and
never as a `meigu.io API error (5xx)`. `sec_get_filing_index.empty` is pinned again
as a result. Retry and circuit breaking remain out of scope and belong to the SLO
wave.

`npm test` enforces the annotations: every one must name an issue or an audit
section, carry a summary of real length, and carry a probe -- an annotation
without a probe would let the fix pass silently, which is the whole failure this
section exists to prevent.

## 5. Excluded cases

| case | why it is not pinned |
|---|---|
| `get_crypto_exposure.empty` | **Cannot be constructed.** The tool's input schema is `{}` and it always returns the whole spot-ETF complex, so no input yields an empty result. A structural absence, not a coverage gap -- the same reason the M0 set has 75 files and not 76. |
| `get_ftd_data.normal` | The recorded "normal" call (`{ticker: GME}`, default 90-day window) returned `No FTD data found for GME.` -- an **empty result**, because SEC had published no GME fails-to-deliver inside 90 days that day. Pinning it would pin a data state that flips the moment SEC publishes one, and the gate would go red on a change in the world. This tool's populated-table contract is carried by its `truncation` case instead. |

`npm test` requires every exclusion to name a real tool, give a reason of real
length, and *not* also appear as a pinned case. It also pins the exclusion list
itself, so an exclusion cannot be added or dropped without saying why here.

**Retired 2026-09-12: `sec_get_filing_index.empty`.** It was excluded because the
error CLASS the input produced was nondeterministic -- a 404 in one M0 recording,
a 502-after-60.2 s in another, and a 404 -> 502 move between a local run and CI
that blocked a main deploy (run 34711440107). That was an unbounded wait, not a
property of the input. With `koFetch` bounded (internal#127) the call either
answers 404 or raises this proxy's own named timeout, so the case is pinned
again.

## 6. The 5 plan-gated tools pin a GATE, not data

`get_treasury_yields`, `get_fed_rates`, `get_economic_indicators` and
`get_financial_stress` are blocked for free/demo callers by ko-api's
`blockedPrefixes`, and `sec_get_filing_document` has both of its upstream legs
on paid routes (flagged since 2026-09-26, when its plan refusal stopped hiding
inside a success envelope). Their `normal` and `empty` fixtures therefore pin a
**403 plan gate** and contain no data whatsoever.

That is a real contract and worth pinning -- the day an unauthenticated caller
stops getting a 403 there, a paid dataset is being given away and this gate says
so -- but **it is not data coverage**, and their rendering path is completely
untested here. The fixtures carry `planGated: true`, their `why` strings say
`PLAN GATE, NOT DATA`, the gate prints the five names on every run, and
`npm test` asserts all five are flagged and all five actually pin a 403. Nobody
should be able to read these fixtures later and count them as tool coverage.

Closing the gap needs a paid-tier API key. At capture time `.secrets/` was
empty, `CLOUDFLARE_API_TOKEN` was unset and `wrangler whoami` reported not
logged in, so the QA Pro key (`qa_mcp_test_f7a2b3e7`, in prod D1) could not be
read.

## 6b. The 5 EU dataset tools pin a live market

`get_eu_insider_dealings`, `get_eu_major_holdings`, `get_eu_short_positions`,
`get_eu_annual_reports` and `get_eu_issuer` proxy ko-api `/api/v1/eu/*`, where a
market is served only once ko-api's `KO_EU_LIVE` lists it (ko-api
`AGENTS.md#eu-activation`). Two markets are pinned, named once at the top of the
EU block in `src/contract/cases.mjs`:

- `EU_LIVE` (`se`): each `normal` case pins the **populated rendering** -- the
  heading, window line, table column list and source credit. `get_eu_issuer.normal`
  uses `EU_LIVE_ISSUER` (Tele2 AB), chosen because its live issuer view has rows
  in all four keyless windows (92 days; 365 for annual reports), so every section
  pins a table, not a "No rows" line. Pick the issuer from the live
  `/eu/<cc>/issuers/<id>` answer, not from mart counts: BONESUPPORT HOLDING AB
  had mart rows in all four tables but the issuer view returned only its insider
  dealings.
- No `pending` case: since `KO_EU_LIVE=NL,SE,UK,DK` no market is pending. Until
  then `EU_PENDING` (DK) pinned the **pending
  status answer** -- a success envelope saying the dataset is not live yet, not an
  outage and not an empty result. That rendering stays covered offline
  (`src/__tests__/eu.test.ts`); a newly offered or withdrawn market brings the
  case back (skip the tools it does not offer: UK has no short positions).

The `not_covered` (`fr`), `not_offered` (UK short positions) and `error` cases
are answered from configuration or zod and stay stable. `get_eu_markets` is not
market-specific: its table body collapses and its legend line is constant.
`npm test` asserts `normal` populated (the issuer with four tables), no `pending`
case, and `ACTIVATION_GATED_TOOLS` empty.

History: from 2026-10-12 every market was pending, so `normal` could only pin the
pending answer. Those fixtures were flagged `activationGated: true` (`why`:
`ACTIVATION GATE, NOT DATA`) and exempt from the populated-answer test. That
mechanism stays in `cases.mjs` for a future market-gated tool with no live market.

### Activation runbook (ko-mcp half)

**Trigger:** ko-api's `KO_EU_LIVE` changes `EU_LIVE`: SE is removed. NL, UK or DK
alone leaves every case green; call the newly live tools on mcp.meigu.io by hand
instead (step 5). The flip is not a ko-mcp change, so nothing here notices it:
after it, **every** ko-mcp `server/**` deploy fails its golden gate -- and so does
the same gate on every `server/**` pull request (`.github/workflows/golden-pr.yml`)
-- until the steps below land. Do them in the same authorized sitting as the flip:

1. **Purge everything** on the meigu.io zone (ko-api's activation step already
   does). Pending 404s carry `s-maxage=3600`; without the purge a re-capture
   can re-pin the old state.
2. Branch ko-mcp from `origin/main`. In `src/contract/cases.mjs` move the
   market that changed: `EU_LIVE` (with `EU_LIVE_ISSUER`) to a live market. Check first that the
   issuer has rows in all four sections:
   `curl -s 'https://api.meigu.io/api/v1/eu/<cc>/issuers/<id>?demo=true'`.
3. For the five tools run
   `npm run golden:capture -- --tool get_eu_insider_dealings --tool get_eu_major_holdings --tool get_eu_short_positions --tool get_eu_annual_reports --tool get_eu_issuer`
   (keyless, live api.meigu.io). Read the diff: only the moved market's cases may change.
4. Update `why` strings and the test's expectations if the case set changed, and
   the counts in section 3.
5. Merge -> the deploy runs the golden gate -> call each changed tool on live
   `mcp.meigu.io` (iron rule 7).
6. **Undo** (the flip is reverted): the same steps, back to the previous markets.

## 7. Refreshing the fixtures

```bash
cd server
npm run golden:gate       # blocking gate: boots the local Worker and replays
                          # (CI runs it on server/** PRs via golden-pr.yml and
                          # again in deploy-server.yml before every upload)
npm run golden:capture    # re-pin every fixture from the local Worker
```

`golden:capture` boots the Worker built from the working tree, replays every
case in `src/contract/cases.mjs`, probes each one twice, and writes
`src/contract/golden/<tool>.json` only when the two probes agree.

### When re-recording is legitimate

Only when the **contract** actually changed and the change was intended:

- a tool's rendering was deliberately edited -- a column added, a heading
  reworded, an empty result turned from a headed table into a sentence;
- a tool's input schema changed, so its zod `-32602` body changed with it;
- a known defect was **fixed**, which the gate reports by name and issue number.

### When a diff is a regression

Everything else. In particular:

- a column that vanished or was renamed;
- a section that stopped rendering;
- a table that became a sentence, or a populated answer that became an empty one;
- `isError` flipping in either direction;
- an error class changing (403 -> 404, or a soft answer becoming `isError`).

Those are ko-api changing its JSON underneath this Worker -- the exact failure
this gate exists to catch. Re-recording them makes the bug the contract. The
gate's own failure message says this; read it before reaching for
`golden:capture`.

### When the gate says RATE LIMITED

ko-api answered 429 (the keyless demo limit) for the listed cases, so they carry
no contract evidence either way. The gate is **red**, but this is **not** a
contract move: rerun the gate once the per-IP limit window has passed, and never
re-pin. The gate retries a limited case once after a 5 s backoff, at most 3 times
per run. If a limited case is the sibling of an `identicalToCase` defect probe,
the gate also lists that defect as appearing fixed ("sibling case ... was not
replayed, cannot compare"); that line is a side effect of the same limit, not a
fix, and is red either way.

### Who re-pins

**Whoever is shipping the change that moved the contract, in the same PR**, with
the diff of `src/contract/golden/*.json` visible in review. Never a follow-up
commit, never a separate PR, and never someone clearing a red build they did not
cause. If a red gate surprises you, you are not the person who should re-pin it.

## 8. Provenance of the arguments

The M0 audit saved 75 verbatim JSON-RPC **response bodies** but not the
arguments that produced them, so a recording could be read and never re-run.
`src/contract/cases.mjs` is the missing half: every argument was reconstructed
from the recorded output -- the echoed ticker, CIK, member slug, accession and
zod error body pin it almost completely -- and then **confirmed** by replaying it
against a locally built Worker and comparing against the recording.

70 of 71 reproduced their recording on the first attempt. The one that did not
was `get_crypto_holder.normal`: the recorded body names *Brevan Howard Capital
Management LP* with no `*Interpreted ... as ...*` preamble, which proves a CIK
was used -- the name `"Brevan Howard"` resolves to *Brevan Howard Investment
Management Ltd* (CIK 2080817), which holds no crypto ETF and 404s. Corrected to
CIK `1512857`, it reproduced exactly. After that correction all 71 cases matched.

Two consequences worth writing down:

- **The `resolveInstitution` name path is not covered.** Both institution tools
  are pinned with CIKs, because that is what the recordings show was used.
- Fixtures record which mode produced them (`provenance.mode`:
  `recordings` for this seeding, `build` for every later refresh), and the
  offline suite requires the field.

## 8b. The one data-conditional line left, named on purpose

`meta.cached` was dangerous because it was a field nobody had noticed was
conditional. The honest thing is to enumerate this surface's equivalent rather
than claim there is none.

Nine pinned cases contain a pagination hint that nine tools emit **only when
there is a next page** (`rows.length === limit`, a computed page count > 1, or a
`total_count` above the rows shown):

| case | line | why the condition cannot flip |
|---|---|---|
| `get_institution_holdings.normal` | `*Page N -- use page=N+1 for more.*` | asks for 5 of Berkshire's ~40 13F positions |
| `get_stock_holders.normal` | same | asks for 5 of AAPL's 6,127 institutional holders |
| `get_crypto_holders.normal` | same | asks for 5 of IBIT's 1,481 holders |
| `get_congress_trades.normal` | same | asks for 5 of the whole STOCK Act feed |
| `get_form144_notices.normal` | `*More notices exist than this answer shows (keyless cap: N rows)...*` | asks for 5 of ABNB's keyless 3-month window: never below 16 on any day 2024-10-17..2026-10-17 (min 16 on 2026-05-07, max 40); 23 on 2026-10-17 |
| `list_institutions.normal` | `*More results available -- use page=N+1*` | asks for 5 of ~6,000 tracked institutions |
| `get_insider_trades.normal` | `*Full page of N rows -- more may exist; use page=N+1.*` | asks for 5 of AAPL's Form 4 history |
| `get_congress_member.normal` | `*Showing N trades -- use page=N+1 for more.*` | asks for 5 of Pelosi's multi-year disclosure history |
| `get_ftd_data.truncation` | `*Full page of N rows -- more may exist; use page=N+1.*` | takes the default 100 of a 1,825-day window with `total_count` 1,025 |

The bottom four arrived with the internal#126 fix: before it, the page size
never reached ko-api, so `rows.length === limit` was false by accident and the
hint could not fire -- these tools rendered a full 50-row page and said nothing.
The hint firing is the fix.

`list_insider_traders` is the one tool where the #126 fix does NOT add a line,
and the reason is worth recording because it moved twice in one afternoon. Its
two cases differ only in `search`, and while `search` was inert (internal#125)
both returned the same full 20-row page, so the hint fired on both. ko-api #260
shipped the #125 filter mid-session; `search=Musk` and `search=zzzqqq` now match
nobody, both cases render an empty table, and the hint correctly does not fire.
Its fixture is therefore UNCHANGED by the #126 PR -- the page size now reaches
ko-api, but there is no page to speak of. Note the side effect: #125's
`identicalToCase` probe still passes, because two empty answers are also
byte-identical. The row count is what actually signals that #125 shipped.

Every row asks for far fewer rows than the set holds. For a line to disappear the
underlying set would have to fall below the requested page size, which is itself
an incident worth a red build. `get_ftd_data.truncation` is the tightest margin
(100 of 1,025) and the only one where the set is finite and historical rather
than growing; SEC never unpublishes fails-to-deliver, so it only grows. The
double-probe at capture cannot catch a conditional this slow-moving -- it catches
cold-vs-warm, not month-over-month -- so this table, and the arithmetic in it, is
the control.

The Form 144 row was AAPL until 2026-10-17: its window held 0-1 notices on 121
of 290 days in 2026, so the footer came and went with the filing calendar and
the gate went red on an unrelated PR. The margin is re-derived on A1 with:

```sql
WITH (SELECT groupArray(fd) FROM (SELECT accession_no, any(filed_date) AS fd
        FROM marts.fact_form144_notices WHERE issuer_ticker = 'ABNB'
        AND filed_date >= toDate('2024-07-01') GROUP BY accession_no)) AS ds
SELECT min(c), argMin(d, c), max(c) FROM (SELECT d,
  arrayCount(x -> x > addMonths(d, -3) AND x <= d, ds) AS c
  FROM (SELECT toDate('2024-10-17') + number AS d
        FROM numbers(dateDiff('day', toDate('2024-10-17'), today()) + 1)))
SETTINGS use_query_cache = 0
```

If a tenth such line ever appears, it belongs here before the fixture is
committed.

## 9. What this gate does not prove

- **The data path of the 5 plan-gated tools** (§6). Needs a paid key.
- **`resolveInstitution` by name** (§8).
- **Latency, retries and circuit breaking.** `koFetch` is bounded at 20 s since
  internal#127, and the gate has a 90 s per-call ceiling so a hang cannot wedge
  CI, but neither asserts how long a call SHOULD take. Per-tool p95, retry policy
  and a breaker belong to the SLO wave.
- **Anything beyond the free/demo tier.** The Worker under test carries no key,
  so every case goes to ko-api as `?demo=true`.
- **That the pinned rendering is *correct*.** It pins what the tools render
  today; §4 is the explicit list of places where today's rendering is known to
  be wrong. Note what §4 does NOT claim: `get_ftd_data.truncation` now pins a
  disclosure line that says a page is full, not a total. koFetch discards
  ko-api's `meta` when it unwraps `{ data, meta }`, so `total_count` never
  reaches this Worker and an honest "showing 100 of 1,025" is not available here
  yet. That is internal#127's file.
- **ko-api's own behaviour.** ko-api has its own 488-case gate for that. This
  one watches the seam between the two.

## Government contracts bootstrap (1.3.0)

The two new tools have normal, empty, invalid-input, and keyless-history-denied cases.
Their initial fixtures are machine captures through a real MCP Server/Client pair with synthetic API responses.
They are explicitly **offline contract evidence**, not production captures or liveness evidence.
Existing fixtures are unchanged. No fixture is edited by hand.

```bash
MEIGU_CAPTURE_GOV_FIXTURES=1 npm test -- src/__tests__/contract/gov-golden.test.mjs --maxWorkers=1 --minWorkers=1
npm test -- src/__tests__/contract --maxWorkers=1 --minWorkers=1
```

Capture probes each case twice, checks strict contract equality and rejects raw values in skeleton lines.
Ordinary test runs replay the synthetic captures in `src/contract/gov-offline/` without writing them.
Initial capture also seeds `src/contract/golden/`; it never overwrites a subsequent live capture.
This separation lets the offline regression suite keep passing after live softwall metadata replaces bootstrap fixtures.
Before merging, after the API is live, use the normal `golden:capture -- --tool get_gov_contracts --tool search_gov_contracts`
workflow and run the full `golden:gate`. The bootstrap cannot replace that gate.
Confirm a populated normal case and a successful filtered empty case against the published corpus before capture.
Changes to those arguments must retain the intended case semantics.
The deploy health guard requires at least 32 tools (`MIN_TOOLS`).

The transactions contract has `meta.identity = {ticker,cik,company_name,issuer_tickers}`,
plus `meta.scope`, `meta.refreshed_at`, `meta.caveats`, window fields and `meta.provisional_from`, including empty windows.
For `award_id`, only the transactions leg runs. Company totals and series are absent.
Award metadata comes from this issuer's latest attributed action on the award.
A null award block is handled defensively as an upstream regression; actions remain available.
Issuer-attributed award totals may be null for Free callers.
