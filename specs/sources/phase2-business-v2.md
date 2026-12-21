> Source: specs/BUSINESS.md, full app with Garmin, kept for phase 2 · Retrieved: 2026-12-21

# Business — why

_v2 · 2026-12-21_

## Problem

Tracking calories means searching a food database by hand, and calories burned in workouts are not part of the day's budget.

## Users

- The owner (single user) — manage eating and weight · in the browser on their computer, wears a Garmin watch

## Value

Photo or one sentence instead of a database search; the day's budget follows real Garmin activity. FatSecret cut down to the minimum.

## MVP success metrics

- Food logged on ≥ 5 of 7 days, 4 weeks in a row after launch
- AI estimate accuracy: PRODUCT.md → Evals
- Cost per AI estimate ≤ $0.02

## Goal / monetization

Personal tool, none.

## Constraints

- Budget: LLM only, see below · Timeline: TODO · Platform: web, on the owner's computer only; UI from `@symblight/wc-material`
- ToS / legal: Garmin Personal API = own data, non-commercial only (https://developer.garmin.com/gc-developer-program/personal/personal-faq/)
- Data: body data, meals and Garmin calories of the owner only
- LLM spend limit: $5 / month · Latency p95/task: 15 s · Inputs to model provider: yes · Model access during build: yes

## Assumptions

- Riskiest: the Garmin Personal API returns daily active kcal and kcal per activity; Garmin's FAQ does not say
  · Test (≤ 1 day): create a key in Garmin Connect, request one day with a workout
  · Pass: both values match the Garmin Connect app · Kill: daily active kcal is not available
