# Architecture — diagrams

_v6 · 2026-12-21 · from tech-overview v7 · render UNVERIFIED_

View of [tech-overview.md](tech-overview.md) — no facts of its own. Drawn by `/tech-plan`; redraw with `/architecture`.

## Context

```mermaid
flowchart LR
  owner(["Owner, browser on this computer"]) -->|"local only, no sign-in"| app
  subgraph local["Local machine, 127.0.0.1 only"]
    app["KcalShot server"] --> log[("data/llm-calls.jsonl")]
  end
  app -->|"API key"| claude{{"Claude Messages API"}}
```

## Components

```mermaid
flowchart LR
  web["Web app<br/>F2.1, F2.3, F2.9, F2.10, F5.3"] --> routes["Routes<br/>F2.1, F2.7, F2.10, F5.5, F5.8"]
  routes --> prep["ImagePrep<br/>F2.7, F5.4"]
  prep --> est["Estimator<br/>F2.1, F2.10, F2.11, F2.12, F5.3, F5.4, F5.5<br/>E1, E2, E4, E5"]
  est --> calls["CallLog<br/>F5.5"]
  calls --> log[("data/llm-calls.jsonl")]
  est --> claude{{"Claude Messages API"}}
  evals["EvalRunner<br/>E1, E2, E4, E5"] --> prep
  evals --> est
  evals --> calls
  evals -->|"E2 judge"| claude
  scaffold["Scaffold<br/>ops"] -.->|"runs"| routes
```

## Key flows

```mermaid
sequenceDiagram
  actor O as Owner
  participant W as Web app
  participant R as Routes
  participant P as ImagePrep
  participant E as Estimator
  participant L as CallLog
  participant C as Claude Messages API
  O->>W: pick photo
  W->>R: POST /api/estimates/photo
  R->>P: check and resize
  P->>E: JPEG without metadata
  E->>L: read spend of this month
  E->>C: prompt and image
  alt AI fails, over 30 s or malformed
    C-->>E: error
    E->>L: append call
    E-->>W: 502, keep photo, offer Retry
  else estimate
    C-->>E: items
    E->>L: append call
    E-->>W: items, nothing saved
    O->>W: change grams, total follows
  end
```

## Data model

```mermaid
erDiagram
  llm_calls_jsonl {
    datetime at
    string origin
    string kind
    string prompt_version
    string model
    int tokens_in
    int tokens_out
    float cost_usd
    int latency_ms
    string status
  }
```

## Agent loop

```mermaid
flowchart TD
  subgraph untrusted["Untrusted input"]
    photo(["Meal photo"])
  end
  photo --> origin{"Host and Origin check<br/>F5.8"}
  origin --> check{"ImagePrep check<br/>F2.7, F5.4"}
  check --> spend{"Spend check<br/>F5.5"}
  spend --> llm["LLM claude-haiku-5-5<br/>prompts/estimate.md, no tools"]
  llm --> out{"Output check<br/>F2.10, F2.11, F2.12, F5.3"}
  out --> screen(["Screen: items and total"])
  llm --> log[("data/llm-calls.jsonl")]
```

## Evals

```mermaid
flowchart LR
  ds[("evals/E1, E2, E4, E5.jsonl")] --> run["EvalRunner"]
  rt[("evals/redteam.jsonl")] --> run
  run --> prep["ImagePrep"]
  prep --> est["Estimator, real model"]
  est --> rule{"Rule judge<br/>E1, E4, E5, redteam"}
  est --> model{"Model judge claude-haiku-5-5<br/>E2"}
  rule --> score["Pass rate vs threshold"]
  model --> score
```

## Gaps

- none
