# Addendum: Explainer

Supporting material from the brief run (2026-11-19). Not part of the brief's
argument; reference for the PRD/architecture step.

## The concrete case: `llm-models`

- Path: `/home/figo/code/apps/python/llm-models`
- What: a ~124M-parameter decoder-only transformer (RoPE/RMSNorm/SwiGLU,
  GQA 8:4) trained from raw CommonCrawl to a served, streaming endpoint.
  Status 2026-11-10: capstone complete — 2.03B tokens, final eval loss
  3.773387 (ppl 43.5272) on a pinned 10M-token frozen set, 51.03 h GPU wall,
  2.44 USD on one RTX 4060 Ti 16 GB.
- Built end-to-end by a local LLM. Agent-authored docs exist and are
  thorough (`docs/how-i-built-it.md`, runbook, data provenance, run records
  in `runs/*/run.md`) — the docs are a self-narrative, not an answerable
  author.
- Scale relevant to Explainer: ~188 Python files excluding venvs/.git, of
  which ~89 are `.agents/` infrastructure; ~100 core project files across
  `data`, `tokenizer`, `train`, `posttrain`, `eval`, `infer`, `serve`,
  `instruments`, `scripts`, `tests`; ~43k LOC. This is the reference-sized
  repo for the UX promise.
- Note: the repo also contains its own spec 002 "instrumented visual
  explainer" (a step-through instrument of the *model's* internals — layer
  taps, sampling nucleus, BPE history). That is a feature of llm-models,
  distinct from Explainer (which explains the *codebase*). Do not conflate
  in downstream documents.

## Landscape digest (researched 2026-11-19; web verification was partially
blocked in that session — statuses best-effort)

Dependency/graph visualizers:
- pydeps (Python): static import graph to SVG/dot, CLI — dormant.
- dependency-cruiser / madge (JS): dep + circular-dep graphs, CLI, graphviz —
  active.
- npm ls / yarn why / pipdeptree: text trees only, no canvas — active.
- CodeScene: enterprise SaaS code maps + risk heatmaps — active, commercial.
- Sourcegraph code graph: SCIP-based call/impact navigation — active,
  SaaS/self-hosted.
- Dependency-Track: SBOM vulnerability graph — active, OpenSSF.
- Shared limit: static output, no interactivity, no explanations.

LLM code explanation / navigation:
- Cursor, GitHub Copilot, Sourcegraph Cody, Devin: in-editor or web AI with
  codebase context — active, SaaS, dominant.
- CodeSee (live dep graph + AI codebase explainer): wound down ~2023–24.
- Greptile / CodeRabbit (AI PR review); Aider / Continue (local-capable
  OSS coding tools) — active.
- DeepWiki (Cognition): per-repo onboarding wiki + AI Q&A for public GitHub —
  active, cloud.

Strongest live comparable: **DeepWiki** — free, actively built per-repo
onboarding wiki + Q&A. Weak where Explainer wins: cloud-only, no graph
canvas, no role adaptation, no favorites/history, no local-only mode.

Gap (nothing existing does all of): role-adaptive per-file LLM explanations
on a dual-mode visual canvas; local-only (parser + LLM + cache on the
user's machine); favorites + unlimited back-history; per-repo cached
explanations with zero SaaS cost/telemetry.

## Options considered (and their disposition)

- **LLM default provider** (open question 3, still open at design time):
  candidates in Figo's environment — llama-server (GPU, shares the GPU with
  the agent's own server; quality prose), ollama CPU-only with qwen3.5:4b on
  port 11534 (zero GPU conflict, slower), cloud API (fast, best prose,
  breaks local-only purity for that provider). Brief keeps it pluggable with
  the default open. Cloud use is explicitly acceptable for explanation
  generation (stated by Figo, 2026-11-19).
- **Public path** (how a local tool serves "everybody"): A — teaching
  material from generated explanations (now), B — export mode per
  (item, role, level) (later; data model must support it from day one),
  C — the tool itself open-sourced (vision). Figo chose **A + B + C** as a
  sequence, not alternatives.
- **First-run generation strategy** (was open question 6, resolved
  2026-11-19): users target specific code items, so generation is on demand
  per selected item; no bulk pre-generation. Rejected alternative: upfront
  batch queue (~600 generations for llm-models; hours on CPU-only models).
- **Canvas scaling** (was open question 7, resolved 2026-11-19): the tree/
  diagram is always available as a navigable whole, with a maximum number of
  visible items bounding rendering. Rejected alternative: a dedicated
  1,000+ file layout strategy (auto-collapse, region summaries) — deferred,
  not needed for the promise.
