# Tech review

## Round 1 · 2026-12-21 · tech-overview v2

Verdict: PASS-with-fixes
Passed: 2, 3, 4, 6, 8
Issues:
1. [major] (check 9, 12) App binds to 127.0.0.1, but the owner uses a phone; opening it to the LAN sends
  password and cookie over plain HTTP → plan an HTTPS path for the phone (tunnel or TLS proxy), `Secure`
  cookie, a component owning it (Security, Human checks; BUSINESS Users, F5.1)
2. [major] (check 12) Wrong password and repeated login attempts have no criterion; the plan has no limit
  → add an F5 criterion (reject, then delay / lock), then map it to Auth (Security; F5.1) → PRODUCT
3. [major] (check 1) Plan-added inputs `today`, `:date`, `day` have no error criterion for a malformed
  or future date; F1.3 only disables days in the UI → add one, map to Validator (Interfaces; F1.3) → PRODUCT
4. [minor] (check 5) Token call says header `ApiKey`; docs use `Authorization: ApiKey <key>`; a fake built
  from the plan would hide it → correct it (External APIs;
  https://developer.garmin.com/gc-developer-program/personal/personal-api/)
5. [minor] (check 10, 11) Judge calls Claude, but no EvalRunner → Claude edge; evals via Estimator share
  `llm_call` and the $5 cap, so a Sonnet baseline (est. up to ~$2) can block the app → draw the edge, tag
  or separate eval spend, run E1 / E2 photos through ImagePrep (LLM, architecture; F5.5)
6. [minor] (check 7) Migrations run at start, but nothing makes the `pg_dump` that revert needs → dump
  automatically before a pending migration, or give the command (Data model; F1)
Verified: npm versions, licenses, Claude ids / prices / limits, Garmin fields; @open-wc peers: no release since 2023-10.

### Fixes applied
- 1 → user chose computer only: no phone access, port bound to 127.0.0.1 only, so no HTTPS path (Context, Security, Human checks);
  BUSINESS Users / Platform and PRODUCT F2.1, scenario still say phone → `/sf:brief`
- 2 → not fixed: PRODUCT (→ /sf:brief)
- 3 → not fixed: PRODUCT (→ /sf:brief)
- 4 → token header is `Authorization: ApiKey <key>` (External APIs)
- 5 → EvalRunner edges drawn; `llm_call.origin`; eval spend counts in the $5, a run must leave ≥ $1; photos via ImagePrep (LLM, Data model)
- 6 → Backup and Restore commands, run before an update (Data model, Scaffold, AGENTS.md)

## Reset · 2026-12-21 · scope change: phase 1 is a photo-estimate demo without Garmin

## Round 1 · 2026-12-21 · tech-overview v5

Verdict: PASS-with-fixes
Passed: 1, 2, 4, 5, 6, 7, 8, 9
Issues:
1. [major] (check 12) The plan mitigates "another website spends the budget" with a Host and
  Origin check → 403, but no EARS id requires it, so no test would prove it → add an F5
  criterion: a request with a wrong Host or Origin is rejected without an AI call; then map
  it to Routes (Security, Interfaces; F5) → PRODUCT
2. [minor] (check 10) No `max_tokens`, and cost assumes one call: fallback plus its 1 retry is
  about $0.034, over the $0.02 limit → set `max_tokens` (it must also cover thinking), state
  the worst case with retry, log each attempt (LLM; BUSINESS cost metric, F5.5)
3. [minor] (check 11) The diagram has an EvalRunner → CallLog edge, but the Components flow
  does not → add it to the flow, since judge calls count as spend (Components; F5.5)
4. [minor] (check 3) `@open-wc/form-control` and `form-helpers`: last release 2023-10-02 →
  note the risk; they are required wc-material peers, so keep them pinned
  (Dependencies; https://www.npmjs.com/package/@open-wc/form-control)
Verified: all npm versions are latest; model id, prices, rate limits and retirement match docs.

### Fixes applied
- 1 → not fixed: PRODUCT (→ /sf:brief)
- 2 → `max_tokens` per model, retry only after connection error / 429 / 5xx, worst case stated, one log line per attempt (LLM, Data model)
- 3 → EvalRunner → CallLog added to the flow (Components)
- 4 → last release noted, exact version pinned (Dependencies)

## Round 2 · 2026-12-21 · tech-overview v7

Verdict: PASS
Passed: 1, 3, 6, 11, 12 (recheck scope only; 10 has one minor)
Issues:
1. [minor] (check 10) Retry after a connection error may follow a billed call, and it is
  logged at worst-case cost: fallback 2 × $0.0194 = $0.039 > $0.02 → on the fallback retry
  only 429 / 5xx, or state the exception (LLM Call, Cost; BUSINESS cost metric)
Verified: rechecks 1, 3, 4 fixed; 2 fixed except issue 1; F5.8 mapped; model prices match docs

### Minor decisions
- 1 → accept
