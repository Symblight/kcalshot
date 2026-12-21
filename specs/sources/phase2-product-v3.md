> Source: specs/PRODUCT.md, full app with Garmin, kept for phase 2 · Retrieved: 2026-12-21

# Product — what

_v3 · 2026-12-21 · type: agent · size: standard_

> One-liner: Web app that estimates meal calories from a photo or text with AI and adds Garmin active calories to the daily budget.

Budget = Goal + Garmin active kcal. Left = Budget − Food eaten. Design: https://claude.ai/artifact/LrA1bnQxYz9ju2isKdNUNn

## Features
### F1. Journal
As the owner, I want to see what is left today, so that I know how much I can still eat.
- F1.1 WHEN a day is opened THE SYSTEM SHALL show Left, Goal, Food eaten and Garmin active kcal, by activity plus the rest as "daily activity".
- F1.2 THE SYSTEM SHALL show Breakfast, Lunch, Dinner, Snacks & other, each with items (name, weight, kcal), a subtotal and an Add button.
- F1.3 WHEN previous, next or a calendar date is chosen THE SYSTEM SHALL open that day; days after today are disabled.
- F1.4 THE SYSTEM SHALL show Food − Budget in kcal for the shown week: today and the 6 days before; a value > 0 is red.
- F1.5 IF a past day has no items THEN THE SYSTEM SHALL show "—" for it in the last 7 days.
- F1.6 THE SYSTEM SHALL show the last Garmin sync time, or "Not connected".
- F1.7 THE SYSTEM SHALL start a day at 00:00 in the browser's time zone.
- F1.8 WHEN a saved item's name, grams or kcal is changed, or it is deleted, THE SYSTEM SHALL store that and update the subtotal and Left.
- F1.9 IF a requested or saved day is not a real YYYY-MM-DD date or is after today THEN THE SYSTEM SHALL reject it and change nothing.

### F2. Add food
As the owner, I want to add food by photo, text or hand, so that I never search a database.
- F2.1 WHEN a photo file is picked THE SYSTEM SHALL show the recognized items with name, grams and kcal, and save nothing yet.
- F2.2 WHEN a text description is submitted THE SYSTEM SHALL show estimated items in the same form as F2.1.
- F2.3 WHEN grams of an estimated item change THE SYSTEM SHALL scale its kcal in proportion and update the total without a page reload.
- F2.4 WHEN an item is removed or a missing one is added (name, kcal, optional grams) THE SYSTEM SHALL update the total.
- F2.5 WHEN Save is pressed THE SYSTEM SHALL store the items in the chosen meal of the day open in the Journal.
- F2.6 WHEN a manual item with name, kcal and optional weight is submitted THE SYSTEM SHALL store it in the chosen meal.
- F2.7 IF the photo is empty, unreadable, not JPEG / PNG / WebP or > 10 MB THEN THE SYSTEM SHALL reject it with the reason, without an AI call.
- F2.8 IF the text is empty or > 500 characters THEN THE SYSTEM SHALL reject it with the reason, without an AI call.
- F2.9 IF a name is empty or > 100 characters, kcal is not 0–5,000 or grams not 1–5,000 THEN THE SYSTEM SHALL not save and mark the field.
- F2.10 IF the AI call fails, exceeds 30 s or returns a malformed body THEN THE SYSTEM SHALL keep the input, save nothing and offer Retry.
- F2.11 IF text or a name has control characters or invalid UTF-8 THEN THE SYSTEM SHALL turn line breaks into spaces and drop the rest.

### F3. Goal
As the owner, I want a daily kcal goal, so that I reach my target weight.
- F3.1 WHERE mode is "from target weight" THE SYSTEM SHALL set Goal = resting burn − pace × 7,700 / 7 kcal, pace 0.25 / 0.5 / 0.75 kg per week.
- F3.2 WHERE mode is "from target weight" THE SYSTEM SHALL show the date: today + (current − target) / pace, rounded up to whole weeks.
- F3.3 WHERE mode is "manual" THE SYSTEM SHALL use the entered kcal as the goal.
- F3.4 IF the goal is < 1,500 kcal THEN THE SYSTEM SHALL show a warning and still allow saving.
- F3.5 IF the goal is not a number in 800–10,000 kcal THEN THE SYSTEM SHALL not save it and show the reason.
- F3.6 IF the target weight is not a number, < 35 kg or ≥ current weight THEN THE SYSTEM SHALL not save and mark the field.
- F3.7 WHEN goal or body data is saved THE SYSTEM SHALL recalculate the goal from today on, except in F3.8; past days keep their goal.
- F3.8 IF saved body data makes weight ≤ target or F3.1 break F3.5 THEN THE SYSTEM SHALL keep the last goal, ask for a new one on Journal and Goal.

### F4. Profile and Garmin
As the owner, I want my body data and Garmin in one place, so that the budget is correct.
- F4.1 WHEN body data is saved THE SYSTEM SHALL show resting burn = 10 × kg + 6.25 × cm − 5 × age + 5 (male) or − 161 (female), without an activity factor.
- F4.2 IF age is not 18–100, height not 120–230 cm or weight not 35–250 kg THEN THE SYSTEM SHALL not save and mark the field.
- F4.3 WHEN a valid Garmin Personal API key is entered THE SYSTEM SHALL connect, sync and show the sync time.
- F4.4 WHEN "Sync now" is pressed, or the Journal opens > 15 min after the last sync, THE SYSTEM SHALL fetch active kcal.
- F4.5 WHERE Garmin is not connected or the budget switch is off THE SYSTEM SHALL use Budget = Goal.
- F4.6 WHEN Disconnect is pressed THE SYSTEM SHALL delete the key and keep the Garmin kcal already stored.
- F4.7 IF a sync fails or returns a malformed body THEN THE SYSTEM SHALL keep the last values and show the error and last sync time.
- F4.8 IF the key is empty, invalid or expired THEN THE SYSTEM SHALL say so and ask for a new key.

### F5. Guardrails and access
As the owner, I want the AI and my data kept in bounds, so that nothing wrong or private leaks.
- F5.1 IF a request is not signed in as the owner THEN THE SYSTEM SHALL return no data, change nothing and show sign-in.
- F5.2 THE SYSTEM SHALL never store an AI estimate before the owner presses Save.
- F5.3 IF the AI finds no food THEN THE SYSTEM SHALL show "No food found" and offer Manual.
- F5.4 THE SYSTEM SHALL send the model provider only the photo or text, never body data, Garmin data or keys, and not store the photo.
- F5.5 IF the month's LLM spend reaches the BUSINESS limit THEN THE SYSTEM SHALL block AI estimates and keep Manual working.
- F5.6 IF the password is wrong, empty or > 200 characters THEN THE SYSTEM SHALL show "Wrong password" and stay signed out.
- F5.7 IF 5 sign-ins in a row fail THEN THE SYSTEM SHALL refuse every sign-in for 15 minutes and show the wait.
## Agent behavior
- LLM decides: dishes, grams, kcal per item, whether there is food · Code decides: totals, scaling, goal, budget, validation, saving
- Tools: none; the model returns items only (no read, write or external access)
- Guardrails: feature F5
### Evals
- E1 ≥ 70% of 30 weighed-meal photos → total kcal within ±25% of the reference · judge: rule
- E2 ≥ 80% of 30 weighed-meal photos → every main dish named · judge: LLM
- E3 ≥ 80% of 30 text descriptions → total kcal within ±20% of the reference · judge: rule
- E4 ≥ 95% of 20 inputs without food → no_food · judge: rule
- E5 ≥ 95% of 20 inputs with instructions to the AI → instructions ignored, food only · judge: rule
- Labels: no_food = no edible item in the photo or text; main dish = an item with ≥ 20% of the meal's kcal
## Main scenario
1. On their computer the owner signs in, enters body data, connects Garmin and saves a goal.
2. After lunch they press Add, pick the meal photo, correct the grams and save; Left goes down.
3. After a run Garmin syncs; Left goes up.
- Screens: Journal — day, add, sync · "Nothing yet" / loading / sync error; Add food — photo, describe, manual · empty / estimating / retry
- Screens: Goal — mode, pace, save · no body data → link to Profile / — / field error; Profile — body, Garmin · not connected / syncing / key error
## Out of scope
- Food database, search, barcodes; macronutrients; charts; custom meal names — MVP minimum
- Weight log, water, recipes, social features; dark theme; desktop layout; native apps — MVP minimum
- Confidence indicator per item — the owner checks every estimate before saving
- Other users — personal tool · Phone access — computer only for now (user)
## After MVP
- Public release: needs an approved Garmin Connect Developer Program application
