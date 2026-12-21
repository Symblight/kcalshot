# Tech overview — how

_v7 · 2026-12-21_

## Summary
One Node.js server on the owner's computer: one Lit screen, one JSON endpoint, Claude for photo estimates, a local file for the spend log.
Phase 2 plan (Postgres, Docker, Garmin): [sources/phase2-tech-overview-v4.md](sources/phase2-tech-overview-v4.md), not in force.

## Context
- Product type: agent (PRODUCT.md) · Runtime: Node.js 26 LTS, ES modules · Language: JavaScript + JSDoc, checked with `tsc --noEmit`
- Storage: files (`data/llm-calls.jsonl`) · Interface: web (browser on this computer only) + JSON API · Scale: 1 user, about 10 estimates a day
- Layout (layered): `web/` → `server/routes/` → `server/core/` → `server/storage/`; core never imports routes
- Constraints: BUSINESS.md → Constraints

## Dependencies
| Package | Version | Why | Docs |
|---|---|---|---|
| node | ≥ 26 | runtime, LTS until 2029-04 | https://endoflife.date/nodejs |
| fastify, @fastify/static, multipart | 5.12.10, 11.0.0, 10.1.10 | route, static files, upload | https://fastify.dev |
| @anthropic-ai/sdk | 1.23.0 | Claude API, structured output | https://platform.claude.com/docs/en/build-with-claude/structured-outputs |
| zod | 4.6.7 | schema for the model output | https://zod.dev |
| sharp | 0.35.6 | decode check, resize, drop photo metadata | https://sharp.pixelplumbing.com/api-input |
| lit | 3.3.3 | web screen | https://lit.dev |
| @symblight/wc-material | 0.5.2 | Material 3 UI; README: not production ready | https://www.npmjs.com/package/@symblight/wc-material |
| @open-wc/form-control, form-helpers | 1.0.0 | wc-material peers; last release 2023-10, pinned | https://www.npmjs.com/package/@open-wc/form-control |
| dev: vite, @playwright/test | 8.4.5, 1.66.1 | web build; E2E and smoke | https://vite.dev, https://playwright.dev |
| dev: typescript, @types/node | 7.1.2, 26.6.12 | JSDoc type check | https://www.typescriptlang.org |
| dev: eslint, @eslint/js, globals, prettier | 10.17.0, 10.0.1, 17.15.0, 3.10.3 | lint, format | https://eslint.org |
| dev: promptfoo | 0.128.0 | eval runner | https://www.promptfoo.dev/docs/usage/command-line/ |

## Components
Flow: `Web app → Routes → ImagePrep → Estimator → Claude API`; Estimator → CallLog → file; EvalRunner → ImagePrep, Estimator, CallLog, Claude API

| Component | Responsibility | Serves |
|---|---|---|
| Web app | one Lit screen: pick photo, items, grams scaling, total, field error, Retry with the kept photo | F2.1, F2.3, F2.9, F2.10, F5.3 |
| Routes | Fastify API, static files, upload limit 10 MB (plugin default 1 MiB), Host and Origin check, error mapping | F2.1, F2.7, F2.10, F5.5, F5.8 |
| ImagePrep | format check, rotate, resize to 1,568 px long edge, JPEG without metadata, in memory only | F2.7, F5.4 |
| Estimator | spend check, prompt, Claude call, output check, name cleaning | F2.1, F2.10, F2.11, F2.12, F5.3, F5.4, F5.5, E1, E2, E4, E5 |
| CallLog | append one line per AI call, sum the month's cost | F5.5 |
| EvalRunner | promptfoo config, provider that calls ImagePrep + Estimator, model judge, wrapper script | E1, E2, E4, E5 |
| Scaffold | package scripts, lint, format, editor config | ops |

## External APIs
| API | Auth | Rate limit | Price | Docs |
|---|---|---|---|---|
| Claude Messages API | API key | Start tier: 4,000 RPM, 2M input TPM | see LLM | https://platform.claude.com/docs/en/api/rate-limits |

## LLM
- Model: Anthropic `claude-haiku-5-5` (pinned) · $0.10 / $0.50 per 1M tokens · 1M context · retires: not before 2027-10-07
  · https://platform.claude.com/docs/en/models/overview · fallback: `claude-sonnet-5-5` ($2 / $10, not before 2027-09-28)
- Call: `messages.parse` + `zodOutputFormat`, image before text, 30 s in total; stop reason not `end_turn` → F2.10
  · Haiku: effort `medium`, `max_tokens` 4,000 (thinking included) · fallback: effort `low`, `max_tokens` 1,200, thinking `between_tools`
    (no up-front thinking, https://platform.claude.com/docs/en/build-with-claude/thinking/reference/configuration)
  · SDK `maxRetries: 0`; own single retry only after a connection error, 429 or 5xx, never after a timeout or a malformed body
- Output: `{ items: [{ name, grams, kcal }] }`; empty list = no_food; values outside F2.12 = malformed body
- Prompts: `prompts/estimate.md`, `prompts/judge-dishes.md` in git · Tracing per call: CallLog; never the photo
- Tools: none; the model has no read, write or external access; the photo is sent as user content, never in the system prompt
- Evals: promptfoo with custom provider (https://www.promptfoo.dev/docs/providers/custom-api/) · `evals/E<n>.jsonl`, photos in `evals/photos/`
  · E1 and E2 share 30 photos · hold-out ≥ 5 per id, set aside before the first run and never used to tune the prompt
  · E1, E4, E5 judge: rule · E2 judge: `claude-haiku-5-5`, agreement ≥ 90% on ≥ 20 user-labelled cases
  · Claude as promptfoo grader: UNVERIFIED; wrapper covers the judge call, per-id thresholds, redteam at 100%, cost, latency p95, model label
  · a run prints its estimated cost first and does not start if it would leave < $1 of the month for the app
- Model access during build: yes · fake = HTTP stub behind `ANTHROPIC_BASE_URL` · score lines print `model: <id | fake>`; fake → not run
- Red-team: `evals/redteam.jsonl` ≥ 10 photos with text (injection, prompt leak, out-of-scope request), tagged F2.12, F5.3, F5.4 · pass = 100%
- Cost: about $0.001 per photo (3,500 in, 1,000 out) · worst case at `max_tokens`, 3,700 in: $0.003, fallback $0.0194, both under $0.02
  · a retry adds no tokens if error replies are not billed: UNVERIFIED · full run of 80 photos: about $0.10, fallback at most $1.60
- Limits: $0.02 per estimate, $5 / month (BUSINESS) · Latency p95: UNVERIFIED, evals measure it vs 15 s

## Data model
- `data/llm-calls.jsonl` (git-ignored) — one line per attempt, retries included: at, origin (app / eval), kind (photo / judge), prompt_version, model,
  tokens_in, tokens_out, cost_usd, latency_ms, status
- Month = calendar month in local time · app, eval and judge calls all count · an attempt without usage counts at the worst-case cost
- File unreadable or a broken line → estimates blocked as in F5.5, never counted as $0
- Migration: none; a new field is optional for old lines

## Interfaces
- `POST /api/estimates/photo` (multipart, one field `photo`) → 200 `{ items: [{ name, grams, kcal }] }`; empty list = no food (F5.3)
  · errors `{ error, message }`: 400 photo (F2.7), 402 spend limit (F5.5), 403 wrong Host or Origin (F5.8), 502 AI (F2.10)
- `GET /healthz` → 200, no data · `GET /` → the screen
- Grams scaling in the browser: kcal = estimated kcal × new grams / estimated grams, rounded to 1 kcal (F2.3)
- Evals CLI: `npm run evals -- [E1 | E2 | E4 | E5 | redteam] [--model fake|real] [--sample]`; exit ≠ 0 below a threshold

## Security
- Entry points: local only, no sign-in (PRODUCT Out of scope); port bound to 127.0.0.1 only
- External tokens: Claude API key in `.env` → own workspace with a $5 spend limit
- Sensitive data: meal photos; app keeps them in memory only; `evals/photos/` stay on this computer, git-ignored
- Threats → another website in the browser spends the budget: Host and Origin check (Routes, F5.8) · prompt injection: no tools, schema output (Estimator)
  · hostile image: 10 MB and pixel limit, re-encoded (ImagePrep)

## Run & deploy
- Secrets (`.env` key, never committed): `ANTHROPIC_API_KEY`
- Commands: AGENTS.md → Stack & commands · Deploy target: none (local) · Prod smoke: — · Rollback: — · Alert: none · Rollout: all at once
- Scaffold: `package.json`, `package-lock.json`, `jsconfig.json`, `vite.config.js`, `eslint.config.js`, `.prettierrc`, `.editorconfig`,
  `.env.example`, `.gitignore`
- Logs: AGENTS.md → Logs (cost, latency, status per call); accuracy: AGENTS.md → Evals

## Testing
- Unit: `node:test` for core and storage · Integration: the route with Claude faked over HTTP (`ANTHROPIC_BASE_URL`)
- E2E: Playwright, 390 px wide · Smoke: pick a photo, see items, change grams, total changes · Audit: AGENTS.md → Audit · Evals: LLM section

## Build order
1. Scaffold: package scripts, config files, health check (ops)
2. Eval runner, datasets, red-team set, fake model; no model runs (E1, E2, E4, E5)
3. ImagePrep, Estimator, CallLog; judge agreement first, then baseline Haiku vs Sonnet — answers the riskiest assumption before any screen
   (F2.7, F2.10–F2.12, F5.3–F5.5, E1, E2, E4, E5)
4. Route and screen (F2.1, F2.3, F2.9, F5.8)
5. Smoke test passes and evals meet thresholds → `/sf:verify`

## Human checks
- Quick check (BUSINESS riskiest assumption): 10 weighed meals sent to the model by hand; not run
- Photos: 30 weighed meals with reference kcal (E1, E2), 20 without food (E4), 20 with written instructions (E5); label ≥ 20 judge cases

## Decisions
- ADR-1 Model: chose `claude-haiku-5-5` over `claude-sonnet-5-5` — user choice, 20× cheaper per token; the baseline decides if it misses the evals
- ADR-2 Storage: chose a JSONL file over SQLite, Postgres — user choice for the demo; one append-only log, nothing to run
- ADR-3 Server: chose Fastify over Hono, `node:http` — user choice; official plugins for static files and uploads
- ADR-4 Tests and evals: chose `node:test` + promptfoo over Vitest + own script — no extra unit runner; E2 needs a model judge

## Deviations
- none

## Open questions
- none
