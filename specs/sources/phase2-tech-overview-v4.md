> Source: specs/tech-overview.md, full app with Garmin, kept for phase 2 · Retrieved: 2026-12-21

# Tech overview — how

_v4 · 2026-12-21_

## Summary
One Node.js server: Lit web app, JSON API, Postgres, Claude for meal estimates, Garmin for calories; runs locally with Docker Compose.

## Context
- Product type: agent (PRODUCT.md) · Runtime: Node.js 26 LTS, ES modules · Language: JavaScript + JSDoc, checked with `tsc --noEmit`
- Storage: PostgreSQL 18 · Interface: web (browser on this computer only) + JSON API · Scale: 1 user, about 10 estimates a day
- Layout (layered): `web/` → `server/routes/` → `server/core/` → `server/storage/`, `server/clients/`; core never imports routes
- Constraints: BUSINESS.md → Constraints

## Dependencies
| Package | Version | Why | Docs |
|---|---|---|---|
| node (image `node:26-alpine`) | 26.15 | runtime, LTS until 2029-04 | https://endoflife.date/nodejs |
| postgres (image `postgres:18-alpine`) | 18.7 | storage | https://endoflife.date/postgresql |
| fastify, @fastify/cookie, static, multipart | 5.12.10, 11.1.6, 11.0.0, 10.1.10 | routes, signed cookies, files, uploads | https://fastify.dev |
| pg | 8.23.1 | Postgres driver, raw SQL | https://node-postgres.com |
| @anthropic-ai/sdk | 1.23.0 | Claude API, structured output | https://platform.claude.com/docs/en/build-with-claude/structured-outputs |
| zod | 4.6.7 | schemas for API input and model output | https://zod.dev |
| sharp | 0.35.6 | decode check, resize, drop photo metadata | https://sharp.pixelplumbing.com/api-input |
| lit | 3.3.3 | web app components | https://lit.dev |
| @symblight/wc-material | 0.5.2 | Material 3 UI; README: not production ready | https://www.npmjs.com/package/@symblight/wc-material |
| @open-wc/form-control, form-helpers | 1.0.0 | wc-material peers | https://www.npmjs.com/package/@open-wc/form-control |
| dev: vite, @playwright/test | 8.4.5, 1.66.1 | web build; E2E and smoke | https://vite.dev, https://playwright.dev |
| dev: typescript, @types/node, @types/pg | 7.1.2, 26.6.12, 8.23.1 | JSDoc type check | https://www.typescriptlang.org |
| dev: eslint, @eslint/js, globals, prettier | 10.17.0, 10.0.1, 17.15.0, 3.10.3 | lint, format | https://eslint.org |
| dev: promptfoo | 0.128.0 | eval runner | https://www.promptfoo.dev/docs/usage/command-line/ |

## Components
Flow: `Web app → Routes → Core (Journal, Goal, Estimator, GarminSync) → Storage → PostgreSQL`; Estimator → Claude API; GarminSync → Garmin API

| Component | Responsibility | Serves |
|---|---|---|
| Web app | Lit screens, own bottom nav, native date input, grams scaling and totals before saving | F1, F2, F3, F4, F5.1 |
| Routes | Fastify API, static files, upload limit 10 MB (plugin default 1 MiB), one owner check for all `/api` except login | F1, F2, F3, F4, F5.2 |
| Auth | password check, failed sign-in counter in memory, signed session cookie | F5.1, F5.6, F5.7 |
| Validator | zod schemas, dates, ranges, control characters, UTF-8 | F1.9, F2.8, F2.9, F2.11, F3.5, F3.6, F4.2 |
| Journal | day summary, budget, last 7 days, saved items | F1, F2.5, F2.6, F4.5 |
| Goal | resting burn, goal from pace, date, goal per day | F3, F4.1 |
| ImagePrep | size and format check, rotate, resize to 1,568 px long edge, JPEG without metadata | F2.7, F5.4 |
| Estimator | spend check, prompt, Claude call, output check, call log | F2.1, F2.2, F2.10, F5.3, F5.4, F5.5, E1–E5 |
| GarminSync | key → 24 h token, daily and activity kcal, sync status | F1.6, F4.3, F4.4, F4.6, F4.7, F4.8 |
| Storage | SQL queries, migrations, encryption of the Garmin key | F1, F2, F3, F4, F5.5 |
| EvalRunner | promptfoo config, provider that calls Estimator, wrapper script | E1–E5 |
| Scaffold | Docker, Compose, lint, format, editor config, database backup and restore scripts | ops |

## External APIs
| API | Auth | Rate limit | Price | Docs |
|---|---|---|---|---|
| Claude Messages API | API key | Start tier: 4,000 RPM, 2M input TPM | see LLM | https://platform.claude.com/docs/en/api/rate-limits |
| Garmin Personal API | API key → OAuth2, 24 h | value unpublished | not stated | https://developer.garmin.com/gc-developer-program/personal/swagger-docs/ |
- Garmin host `personal.connectapi.garmin.com`; token: `POST /personalapitoken-service/personal-api/personal-api-key/token`
  · header `Authorization: ApiKey <key>` (https://developer.garmin.com/gc-developer-program/personal/personal-api/)
- Daily: `GET /usersummary-service/v2/dailysummaries?startDate&endDate` → `data[].calendarDate`, `calories.burnedActive`
- Activities: `GET /activitylist-service/activities/search/activities?startDate&endDate`
  → `activityId`, `activityName`, `startTimeLocal`, `duration` (s), `calories`, `bmrCalories`
- Activity active kcal = `calories` − `bmrCalories`; "daily activity" = `burnedActive` − their sum, minimum 0. Field meaning on real data: UNVERIFIED

## LLM
- Model: Anthropic `claude-haiku-5-5` (pinned) · $0.10 / $0.50 per 1M tokens · 1M context · retires: not before 2027-10-07
  · https://platform.claude.com/docs/en/models/overview · fallback: `claude-sonnet-5-5` ($2 / $10, not before 2027-09-28)
- Call: `messages.parse` + `zodOutputFormat`, effort `medium`, image before text, 1 retry, 30 s in total; stop reason not `end_turn` → F2.10
- Output: `{ items: [{ name, grams, kcal }] }`; empty list = no_food; values outside F2.9 = malformed body
- Prompts: `prompts/estimate.md`, `prompts/judge-dishes.md` in git · Tracing per call: table `llm_call`; never the photo or text
- Tools: none; the model has no read, write or external access; meal text and photo are sent as user content, never in the system prompt
- Evals: promptfoo with custom provider (https://www.promptfoo.dev/docs/providers/custom-api/) · `evals/E<n>.jsonl`, photos in `evals/photos/`
  · seed ≥ M per id, hold-out ≥ 5 per id by an independent agent · E1, E3, E4, E5 judge: rule · E2 judge: `claude-haiku-5-5`
  · judge agreement ≥ 90% on ≥ 20 user-labelled cases · Claude as promptfoo grader: UNVERIFIED
  · wrapper covers the judge call (EvalRunner → Claude), per-id thresholds, redteam at 100%, cost, latency p95, model label
  · photos go through ImagePrep, as in the app · eval and judge calls: `llm_call` with origin `eval`, counted in the $5 month
  · a real run prints its estimated cost first and does not start if it would leave < $1 of the month for the app
- Model access during build: yes · fake = HTTP stub behind `ANTHROPIC_BASE_URL` · score lines print `model: <id | fake>`; fake → not run
- Red-team: `evals/redteam.jsonl` ≥ 10 cases (text in photo, text injection, exfiltration, out-of-scope), tagged F5.2–F5.4 · pass = 100%
- Cost: about $0.001 per photo (3,500 in, 1,000 out), fallback about $0.017; limits $0.02 and $5 / month · Latency p95: UNVERIFIED, evals measure it vs 15 s

## Data model
- `profile` — id = 1, sex, age, height_cm, weight_kg
- `goal` — effective_from (date, PK), mode, target_kg, pace, kcal; a day uses the latest row on or before it, days before the first row use the first
- `meal_item` — id (PK), day, meal, name, grams (nullable), kcal, source (photo / text / manual)
- `garmin_account` — id = 1, key_encrypted (nullable), last_sync_at, last_error, add_to_budget (applies to all days)
- `garmin_day` — day (PK), active_kcal, synced_at · `garmin_activity` — id (PK), day (FK), name, duration_s, active_kcal
- `llm_call` — id (PK), at, origin (app / eval), kind (photo / text / judge), prompt_version, model, tokens_in, tokens_out, cost_usd, latency_ms, status
- Migration: numbered SQL files run once at start, each in a transaction; additive only
  · before an update: AGENTS.md → Backup (`pg_dump` in the db container → `backups/`, git-ignored); revert = AGENTS.md → Restore

## Interfaces
- `POST /api/login` {password} → session cookie, 30 days · 401 wrong (F5.6), 429 + `Retry-After` locked (F5.7) · `GET /healthz` → 200, no data
- `GET /api/days/:date` → goal, food, garmin, left, meals; no goal yet → `goal: null` · `GET /api/week?today=` → 7 × {day, diff or null}
- `POST /api/estimates/photo` (multipart) · `POST /api/estimates/text` {text} → {items}; saves nothing · errors: 400 input, 402 spend limit, 502 AI
- `POST /api/items` {day, meal, items} · `PATCH /api/items/:id` · `DELETE /api/items/:id`
- `GET / PUT /api/profile` · `GET / PUT /api/goal`; goal and day responses carry `needs_new_goal` (F3.8); the browser sends its local date as `today`
  · `today`, `:date`, `day` malformed or in the future → 400 (F1.9); `today` itself must be within 1 day of the server's UTC date
- `PUT / DELETE /api/garmin/key` · `POST /api/garmin/sync` (last 7 days) · `PATCH /api/garmin` {add_to_budget}
- Evals CLI: `npm run evals -- [E1 … E5 | redteam] [--model fake|real] [--sample]`; exit ≠ 0 below a threshold

## Security
- Entry points → `/api/*`: signed HttpOnly, SameSite=Strict cookie of the one owner; `/api/login`: scrypt password hash; `/healthz`, static files: open
- External tokens: Claude API key → own workspace with a $5 spend limit · Garmin key → only scopes for activities and daily summaries (scope choice: UNVERIFIED)
- Sensitive data: body data, meals, Garmin kcal in Postgres and `backups/`, kept until deleted; Garmin key AES-256-GCM encrypted; photo never written to disk
- Threats → login read on the network: port bound to 127.0.0.1 only, no phone access (Scaffold) · prompt injection: no tools, schema output (Estimator)
  · hostile image: 10 MB and pixel limit, re-encoded (ImagePrep)
## Run & deploy
- Secrets (`.env` keys, never committed): `ANTHROPIC_API_KEY`, `APP_PASSWORD_HASH`, `SESSION_SECRET`, `KEY_ENCRYPTION_SECRET`, `POSTGRES_PASSWORD`
- Commands: AGENTS.md → Stack & commands · Deploy target: none (local, Docker Compose) · Prod smoke: — · Rollback: — · Alert: none · Rollout: all at once
- Scaffold: `Dockerfile`, `compose.yaml` (app + db + volume), `.dockerignore`, `eslint.config.js`, `.prettierrc`, `.editorconfig`, `.env.example`
  · optional `EXTRA_CA_FILE` (build secret + `NODE_EXTRA_CA_CERTS`): npm fails on TLS in Docker on this machine without it
- Logs: `docker compose logs app`; logged days: `meal_item`; cost and latency: `llm_call`; accuracy: `npm run evals`
## Testing
- Unit: `node:test` for core · Integration: routes with a real Postgres test database; Claude and Garmin faked over HTTP (`*_BASE_URL`)
- E2E: Playwright, one per feature at 390 × 844 · Smoke: sign in, estimate, save, Left changes · Audit: AGENTS.md → Audit · Evals: LLM section
## Build order
1. Scaffold: Compose, config files, migrations, health check (ops)
2. Sign-in, lock and owner check (F5.1, F5.6, F5.7)
3. Eval runner, datasets, red-team set, fake model; no model runs (E1–E5)
4. Garmin key, sync and errors (F4.3, F4.4, F4.6–F4.8)
5. Profile and goal (F3, F4.1, F4.2)
6. Journal, manual items, edit and delete (F1, F2.5, F2.6, F2.9, F2.11, F4.5)
7. Text estimate with check screen; baseline Haiku vs Sonnet (F2.2–F2.4, F2.8, F2.10, F5.2–F5.5, E3–E5)
8. Photo estimate; judge agreement first, then baseline (F2.1, F2.7, E1, E2)
9. Smoke test passes and evals meet thresholds → `/sf:verify`
## Human checks
- Garmin key test (BUSINESS riskiest assumption): compare one workout day with the Garmin Connect app; Garmin's schema lists both values
- Weigh and photograph 30 meals for E1 / E2, label ≥ 20 judge cases
## Decisions
- ADR-1 Model: chose `claude-haiku-5-5` over `claude-sonnet-5-5` — user choice, about 17× cheaper; the baseline decides if it misses E1–E5
- ADR-2 Data access: chose raw SQL with `pg` over Kysely, Drizzle — user choice, seven small tables
- ADR-3 Server: chose Fastify over Hono, `node:http` — user choice; official plugins for cookies, static files and uploads
- ADR-4 Tests and evals: chose `node:test` + promptfoo over Vitest + own script — no extra unit runner; E2 needs a model judge
## Deviations
- Postgres instead of SQLite; Docker with Compose instead of plain Node.js — user choice (stack.yml)
## Open questions
- none
