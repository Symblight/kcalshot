> Source: chat · Retrieved: 2026-12-21

# KcalShot — MVP business requirements

**Design (mobile mock, Material 3):** https://claude.ai/artifact/LrA1bnQxYz9ju2isKdNUNn

## Goal

A simple mobile app that estimates meal calories from a photo using AI and accounts for calories burned, taken from Garmin. FatSecret is the feature reference, cut down to the minimum.

## User

Someone who wants to manage their eating and weight without searching a food database by hand, and who already wears a Garmin watch.

## Key formula

**Left today = Goal − Food eaten + Garmin active calories**

A workout during the day increases that day's budget.

## Screens and features

### 1. Journal (home screen)
- Day picker: previous / next day, calendar.
- Day summary: calories left, goal, food eaten, Garmin calories (broken down by activity).
- Four meals: Breakfast, Lunch, Dinner, Snacks & other.
- Each meal lists its items (name, weight, kcal), with a subtotal and an "Add" button.
- Last 7 days: how far over or under budget each day was; days over budget are shown in red. No charts.
- Garmin sync status.

### 2. Add food
- Choose the meal.
- Three ways to add:
  - **Photo**: AI recognizes the dishes and estimates weight and calories.
  - **Text description**: e.g. "chicken breast, rice and a Greek salad"; AI estimates the calories.
  - **Manual**: name, kcal, weight (optional).
- Before saving, the user checks the result: they can change grams, remove wrong items and add missing ones. The total updates instantly.

### 3. Goal
- Two modes:
  - **From target weight**: current weight (from Profile), target weight, pace (0.25 / 0.5 / 0.75 kg per week). The app calculates the daily goal and an estimated date for reaching the target.
  - **Manual**: the user enters the daily kcal goal.
- A warning if the goal drops below 1,500 kcal.
- The goal excludes activity: Garmin calories are added on top each day.

### 4. Profile
- Body data: sex, age, height, weight. The resting burn is calculated from these.
- There is no activity level to choose; Garmin data replaces it, so activity isn't counted twice.
- Garmin Connect: connect / disconnect, sync now, last sync time, a switch for adding active calories to the budget.

## Out of scope for the MVP
- Food database, search, barcode scanning.
- Macronutrients (protein, fat, carbs).
- Charts and analytics.
- Custom meal names.
- Weight log, water tracking, recipes, social features.
- Dark theme, web and desktop versions.

## Open questions
- Garmin access: serving real users requires an approved application to the Garmin Connect Developer Program. Basic (Starter) access has no historical data, so data starts from the moment a user connects.
- What to show when Garmin isn't connected (budget = goal only).
- AI accuracy: should each item show a confidence indicator?
