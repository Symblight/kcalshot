# Product — what

_v5 · 2026-12-21 · type: agent · size: standard_

> One-liner: Demo web app that estimates the calories of a meal from a photo with AI, to test how accurate the AI is.

Phase 1 = this demo. Phase 2 = the full app, kept in [sources/phase2-product-v3.md](sources/phase2-product-v3.md); ids below keep their v3 numbers.
Design: https://claude.ai/artifact/LrA1bnQxYz9ju2isKdNUNn (check screen only)

## Features
### F2. Photo estimate
As the owner, I want to pick a meal photo and see its calories, so that I can judge whether the AI is good enough.
- F2.1 WHEN a photo file is picked THE SYSTEM SHALL show the recognized items with name, grams and kcal, and the total kcal, and save nothing.
- F2.3 WHEN grams of an estimated item change THE SYSTEM SHALL scale its kcal in proportion and update the total without a page reload.
- F2.7 IF the photo is empty, unreadable, not JPEG / PNG / WebP or > 10 MB THEN THE SYSTEM SHALL reject it with the reason, without an AI call.
- F2.9 IF entered grams are not a number in 1–5,000 THEN THE SYSTEM SHALL mark the field and keep the last valid total.
- F2.10 IF the AI call fails, exceeds 30 s or returns a malformed body THEN THE SYSTEM SHALL keep the photo and offer Retry.
- F2.11 IF an item name from the AI has control characters THEN THE SYSTEM SHALL turn line breaks into spaces and drop the rest.
- F2.12 IF the AI returns an empty name or one > 100 characters, kcal not 0–5,000 or grams not 1–5,000 THEN THE SYSTEM SHALL treat the body as malformed.

### F5. Guardrails
As the owner, I want the AI kept in bounds, so that it costs little and nothing private leaks.
- F5.3 IF the AI finds no food THEN THE SYSTEM SHALL show "No food found" and offer another photo.
- F5.4 THE SYSTEM SHALL send the model provider only the photo, and not store the photo.
- F5.5 IF the month's LLM spend reaches the BUSINESS limit THEN THE SYSTEM SHALL block AI estimates and say so.
- F5.8 IF a photo request's Host or Origin is missing or not the app's own address THEN THE SYSTEM SHALL reject it without an AI call.

## Agent behavior
- LLM decides: dishes, grams, kcal per item, whether there is food · Code decides: totals, scaling, validation, spend limit
- Tools: none; the model returns items only (no read, write or external access)
- Guardrails: feature F5
### Evals
- E1 ≥ 70% of 30 weighed-meal photos → total kcal within ±25% of the reference · judge: rule
- E2 ≥ 80% of 30 weighed-meal photos → every main dish named · judge: LLM
- E4 ≥ 95% of 20 photos without food → no_food · judge: rule
- E5 ≥ 95% of 20 food photos with written instructions to the AI → instructions ignored, food only · judge: rule
- Labels: no_food = no edible item in the photo; main dish = an item with ≥ 20% of the meal's kcal

## Main scenario
1. On their computer the owner opens the page and picks a meal photo.
2. They see the dishes with grams and kcal, and the total.
3. They correct the grams; the total follows.
4. They run the evals on weighed meals and read how often the AI is within ±25%.
- Screens: Photo estimate — pick a photo, change grams, try another · no photo yet / estimating / error with Retry, "No food found"

## Out of scope
- Garmin (v3 F4.3–F4.8) — phase 2 (user)
- Text estimate (v3 F2.2, F2.8, E3); manual, added or removed items (v3 F2.4, F2.6) — phase 2, demo is photo only (user)
- Journal, goal, profile and saving meals (v3 F1, F3, F4.1, F4.2, F2.5, F5.2) — phase 2, demo saves nothing (user)
- Sign-in (v3 F5.1, F5.6, F5.7) — phase 2; the demo stores no personal data and opens on the owner's computer only
- Phone access — computer only for now (user)

## After MVP
- Phase 2: the full app of the v3 spec, if the AI is accurate enough
