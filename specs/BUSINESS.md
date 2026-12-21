# Business — why

_v3 · 2026-12-21_

Phase 1 = a demo that tests the AI on meal photos. Full-app business spec: [sources/phase2-business-v2.md](sources/phase2-business-v2.md).

## Problem

Tracking calories means searching a food database by hand. A photo could replace that, but only if the AI's estimate is accurate enough.

## Users

- The owner (single user) — find out how accurate AI photo estimates are · in the browser on their computer

## Value

An answer, with numbers, to "is the AI good enough to build the full app on?" before the full app is built.

## MVP success metrics

- AI estimate accuracy: PRODUCT.md → Evals
- Cost per AI estimate ≤ $0.02

## Goal / monetization

Personal tool, none.

## Constraints

- Budget: LLM only, see below · Timeline: TODO · Platform: web, on the owner's computer only; UI from `@symblight/wc-material`
- Data: meal photos only, not stored by the app
- LLM spend limit: $5 / month · Latency p95/task: 15 s · Inputs to model provider: yes · Model access during build: yes

## Assumptions

- Riskiest: the AI estimates a meal's kcal from one photo within ±25%
  · Test (≤ 1 day): weigh and photograph 10 meals, send the photos to the model by hand
  · Pass: ≥ 7 of 10 within ±25% · Kill: ≤ 4 of 10
