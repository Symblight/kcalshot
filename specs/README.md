# kcalshot

> One-liner: Demo web app that estimates the calories of a meal from a photo with AI, to test how accurate the AI is.

## Stage

idea → briefed → tech-planned → tech-approved → tasked → **building** → verified → deployed → operating

- Metrics: review rounds 3 · verify rounds 0 · fix tasks 0 / 0
- Next operate: —
- Human checks: —

## Artifacts

| Artifact | Answers | Status |
|---|---|---|
| [IDEA.md](IDEA.md) | the raw idea | confirmed |
| [BUSINESS.md](BUSINESS.md) | why | confirmed |
| [PRODUCT.md](PRODUCT.md) | what | confirmed |
| [tech-overview.md](tech-overview.md) | how | confirmed |
| [architecture.md](architecture.md) | how, as diagrams | confirmed |
| [tech-review.md](tech-review.md) | is the plan sound | confirmed |
| [tasks.md](tasks.md) | build steps ↔ EARS criteria | confirmed |
| [verify.md](verify.md) | does the code match the spec | — |
| [deploy.md](deploy.md) | what is deployed, where, smoke | — |
| [operate.md](operate.md) | metrics, errors, feedback → actions | — |

Statuses: `—` not started · `draft` · `confirmed` · `skipped` · `outdated` (see `FACTORY.md`).

## Decision log

| Date | Decision | Where |
|---|---|---|
| 2026-12-21 | project initialized without an idea; source text saved for the brief | specs/README.md |
| 2026-12-21 | IDEA.md filled from specs/sources/ | specs/IDEA.md |
| 2026-12-21 | platform: web with @symblight/wc-material; replaces "no web version" in the source | specs/BUSINESS.md |
| 2026-12-21 | personal tool, one user, no monetization; Garmin via Personal API key | specs/BUSINESS.md |
| 2026-12-21 | base burn = resting only, no ×1.2; the mock's 2,140 kcal is wrong | specs/PRODUCT.md |
| 2026-12-21 | type agent with evals; photos and text may go to a model provider | specs/PRODUCT.md |
| 2026-12-21 | all assumed values accepted; saved items can be edited and deleted | specs/PRODUCT.md |
| 2026-12-21 | riskiest test: not run | BUSINESS.md |
| 2026-12-21 | tech-overview v1: 4 ADRs — model, data access, server, tests and evals; 7 diagrams, 0 gaps | tech-overview.md |
| 2026-12-21 | stack & architecture approved by user (v1) | tech-overview.md |
| 2026-12-21 | user: target reached or goal out of range → keep last goal, ask for a new one; not yet in PRODUCT F3.7 | tech-overview.md |
| 2026-12-21 | PRODUCT v2: F3.8 added, F3.7 changed — keep last goal, ask for a new one; plan v2: `needs_new_goal` flag | PRODUCT.md |
| 2026-12-21 | PRODUCT v2 confirmed by user | PRODUCT.md |
| 2026-12-21 | tech review round 1: PASS-with-fixes — 3 major, 3 minor | tech-review.md |
| 2026-12-21 | user: MVP runs on the computer only, no phone access; BUSINESS and PRODUCT to follow | tech-overview.md |
| 2026-12-21 | tech-overview v3: review fixes 1, 4, 5, 6; 4 ADRs unchanged; 7 diagrams, 0 gaps | tech-overview.md |
| 2026-12-21 | PRODUCT v3: review issues 2, 3 → F5.6, F5.7, F1.9 added; F2.1, scenario: computer only | PRODUCT.md |
| 2026-12-21 | BUSINESS v2: used in the browser on the owner's computer; plan v4: new ids mapped | BUSINESS.md |
| 2026-12-21 | PRODUCT v3 confirmed by user | PRODUCT.md |
| 2026-12-21 | user: phase 1 = photo-estimate demo, no Garmin; full app moved to phase 2 | sources/phase2-product-v3.md |
| 2026-12-21 | PRODUCT v4, BUSINESS v3: demo scope; removed ids listed in Out of scope; riskiest = AI accuracy | PRODUCT.md |
| 2026-12-21 | PRODUCT v4 and BUSINESS v3 confirmed by user | PRODUCT.md |
| 2026-12-21 | riskiest test (AI accuracy): not run | BUSINESS.md |
| 2026-12-21 | user: demo storage = a file, no containers; Postgres and Docker return in phase 2 | stack.yml |
| 2026-12-21 | tech-overview v5: 4 ADRs — model, storage, server, tests and evals; 6 diagrams, 0 gaps | tech-overview.md |
| 2026-12-21 | stack & architecture approved by user (v5) | tech-overview.md |
| 2026-12-21 | demo tech review round 1: PASS-with-fixes — 1 major, 3 minor | tech-review.md |
| 2026-12-21 | tech-overview v6: review fixes 2, 3, 4; 4 ADRs unchanged; 6 diagrams, 0 gaps | tech-overview.md |
| 2026-12-21 | PRODUCT v5: review issue 1 → F5.8 added; plan v7: F5.8 mapped to Routes | PRODUCT.md |
| 2026-12-21 | PRODUCT v5 confirmed by user | PRODUCT.md |
| 2026-12-21 | tech plan approved (round 2) | tech-review.md |
| 2026-12-21 | user accepted minor 1: a Sonnet retry after a dropped connection may exceed $0.02 | tech-review.md |
| 2026-12-21 | tasks v1: 8 tasks, 20 seed eval cases (photos pending) | tasks.md |
| 2026-12-21 | seed evals approved: E1 5, E2 5, E4 5, E5 5 | evals/ |
| 2026-12-21 | task board: local | AGENTS.md |
| 2026-12-21 | hold-out (20) + red-team (14): independent author (claude-opus-5-5) | evals/ |
| 2026-12-21 | judge agreement E2: 66%, then 100% after a prompt fix; same 24 user-labelled cases, 6 bad | evals/ |
| 2026-12-21 | baseline E1, E2, E4, E5 + redteam: not run, `evals/photos/` is missing; T5 code done, task stays open | evals/ |
