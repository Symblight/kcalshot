# Tasks

_v1 · 2026-12-21 · from tech-overview v7_

- [x] T1 (step 1 · ops) Scaffold: package scripts, config files, health check · tests 2
  - Files: `package.json`, `jsconfig.json`, `vite.config.js`, `eslint.config.js`, `.gitignore`, `.env.example`, `server/index.js`
  - Done when: install, test, lint and type check pass; `npm start` → `GET /healthz` 200 on 127.0.0.1 only
- [x] T2 (step 2 · E1, E2, E4, E5) Eval datasets + runner · tests 15
  - Files: `evals/E1.jsonl`, `evals/E2.jsonl`, `evals/E4.jsonl`, `evals/E5.jsonl`, `evals/redteam.jsonl`, `evals/run.js`, `evals/fake-claude.js`
  - Done when: Evals loads every dataset, no model run, a case without its photo = not run; hold-out + red-team by the independent author
- [x] T3 (step 3 · F2.7, F5.5) Photo check and resize, spend log · tests 26
  - Files: `server/core/image-prep.js`, `server/storage/call-log.js`
- [x] T4 (step 3 · ops) Model judge for dish names + agreement check · tests 34
  - Files: `prompts/judge-dishes.md`, `evals/judge.js`, `evals/judge-labels.jsonl`
  - Done when: judge agrees with ≥ 90% of ≥ 20 user-labelled cases, calls logged; no model access → pending: model access
- [~] T5 (step 3 · F2.10, F2.11, F2.12, F5.3, F5.4, F5.5, E1, E2, E4, E5) Estimator + accuracy baseline
  - Files: `server/core/estimator.js`, `prompts/estimate.md`, `evals/provider.js`
  - Done when: baseline recorded (model vs fallback) for E1, E2, E4, E5; redteam 100%; cost and latency p95 printed
- [ ] T6 (step 4 · F2.7, F5.5, F5.8) Photo endpoint
  - Files: `server/routes/estimates.js`, `server/index.js`
- [ ] T7 (step 4 · F2.1, F2.3, F2.9, F2.10, F5.3) Photo estimate screen
  - Files: `web/index.html`, `web/photo-estimate.js`, `test/e2e/photo-estimate.spec.js`
  - Done when: test command green + `F2 e2e`, `F5 e2e`
- [ ] T8 (step 5) Smoke test passes + evals at threshold → `/sf:verify`
  - Done when: `npm run smoke` passes; `npm run evals -- --model real` → every E id ≥ threshold, redteam 100%

## Notes
- T3: `call-log.js` has no default path and no prices: the caller passes the file and `cost_usd` (worst case without usage). `CallLogError` = block
- T4: agreement check = `node --env-file-if-exists=.env evals/judge.js --model real`
- T5: baseline (main model, then fallback) = `node --env-file-if-exists=.env evals/baseline.js [ids] [--sample]`; `--sample` = no hold-out
- T1: `npm start` does not run `npm run build` yet; the screen task must add it (vite: `web/` → `dist/`). `npm test` runs `test/**/*.test.js` only
