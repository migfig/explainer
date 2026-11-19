---
title: "Explainer — Product Brief"
status: draft
created: 2026-11-19
updated: 2026-11-19
---

# Product Brief: Explainer

## Executive Summary

Explainer is a local, single-user tool for understanding code you did not
write — above all, code written by an LLM. Point it at a Python repo and it
parses the repo into a file-level map — every file, its entry points, its
imports and calls — and renders it on a smooth pan/zoom canvas in two modes:
directory tree and dependency graph. Select any file and an LLM-written
explanation appears at the level you choose — non-technical, junior, or
senior — in a short summary and a full detail, with clickable used-by/uses
links, unlimited back-history, and favorites that survive restarts.

The problem it solves is the new default: machine-built codebases with no
human author to ask. Figo's own 100-file, 43k-line LLM-from-scratch project
was built entirely by a local LLM; he read all of it by hand and still only
*mostly* understands it. Explainer closes that gap — and because
explanations adapt to the reader, the same repo can be explained to a fellow
developer or to a non-technical person, which is the point: LLMs matter in
everyday life enough that the basics should be understandable by everyone,
and the open-sourced project is the first proof.

Everything runs locally and caches per repo: parsed structure, explanations,
favorites, last selection. Generation is on demand, per selected item, via a
pluggable local-or-cloud model. The roadmap — teaching content, then an
export mode, then the tool itself open-sourced — ends with explanations
becoming a medium: the documentation of the agent-written era, written for
the reader, not the code.

## The Problem

**The code you need to understand may have no human author.** Figo's working
example is the repo `llm-models`: a complete LLM-from-scratch project — a
124M-parameter decoder-only transformer taken from raw CommonCrawl data to a
served, streaming endpoint, built end-to-end by a local LLM on a single
RTX 4060 Ti. Roughly 100 core Python files, ~43k LOC, spanning data,
tokenizer, training, post-training, eval, inference, and serving. It runs, it
is organized, it even has docs — but the docs were written by the same
model, so they are a narrative, not an author you can ask. No human can
point to the intent behind any design decision; there is no "why this and not
that" to ask. If you need to understand, fix, extend or explain any part of
it, the only path is to read the code and reconstruct the intent yourself.

For a reader who is *also* learning the domain (here: PyTorch and
deep-learning training), it is worse. The code is Python you can parse, but
it is written in the idioms of a field you have not internalized. Line-by-line
reading gives syntax, not understanding — and no shape of the whole.

And the understanding has to be shareable. The goal is not merely for Figo to
get from "what is this repo?" to "I can own this code." `llm-models` has been
open-sourced, and LLMs play a more important role in everyday life every year
— so the understanding is meant for anyone who pulls the repo, and ultimately
for the non-technical public, who deserve at least the basics of how an LLM
works. The payoff is walking a junior developer or a non-technical person
through the repo at their level, and letting that shared understanding be the
raw material for the next, more interesting project. The coping options today
— opening files one by one, grep-chasing imports, maintaining a mental map
that evaporates on every context switch — are slow, incomplete, and not
shareable.

## Who This Serves

**Primary user: Figo** — a developer juggling three jobs at once: maintaining
code he did not write (a local LLM did), learning the very domain that code
is written in (PyTorch, deep learning), and teaching what he has understood to
others. Explainer is a single-user, local workspace for that triple job.

**The role picker exists because the audience changes.** Explanations are
written for whoever Figo is talking to at the moment:

- **Non-technical** — the public, who deserve the basics of how an LLM works.
  Plain language, purpose over mechanism.
- **Junior developer** — a fellow developer who pulled the open-sourced repo
  and needs what each part does and how the parts are organized.
- **Senior engineer** — working-level: design intent, dependencies,
  assumptions, trade-offs; the basics are skipped.

The role changes how explanations are *written*, never what the app shows.
Every item gets two levels — a short **summary** for orientation and a **full
detailed** explanation — both at the selected role's level.

**Future user (vision, not v1).** Once the tool itself is open-sourced,
"Figo" becomes anyone who needs to understand an agent-built Python repo.

## The Solution

Open a repo and the structure is immediately visible: every source file as a
hierarchy grouped by directory (tree mode), or as nodes with directed
import/call edges (graph mode) — with entry points visually distinct and
surfaced up front. The canvas pans and zooms smoothly; any file is selectable;
the selected file is visibly emphasized and enlarged. The full tree or
diagram is always available as a navigable whole; rendering is bounded by a
maximum number of visible items so that large repos stay smooth.

Clicking a file opens the inspector: its summary and full explanation at the
selected role's level, plus two dependency lists — **used by** and **uses** —
where every referenced file is a link. Clicking a link selects that file; an
unlimited back-history always returns you to the previous selection. Any file
can be starred as a favorite; the view can be filtered to favorites only.
Everything — parsed structure, explanations, favorites, last selection — is
cached and persisted per repo, so revisiting a repo never re-analyzes or
regenerates what is already known.

Explanations are LLM-generated per (item, role, level) from the file's
docstrings plus its actual functionality — never copied from docs, never
static — and generated once, then cached forever for that item/role/level.
Generation is **on demand**: an item's explanations are produced when the
user selects it, because users target specific items rather than reading a
repo top to bottom — there is no bulk pre-generation. The provider choice
(local model or cloud LLM) therefore only affects per-item latency.

## Scope

**In for v1:** Python repos only, via `ast`; file-level granularity;
localhost web app (uv-managed Python backend, browser UI, auto-opened);
tree + graph dual-mode canvas with smooth pan/zoom; inspector with
role-adapted summary + full explanations and linked used-by/uses;
unlimited back-history; favorites with filter; per-repo caching and
persistence; pluggable LLM provider with local-first default (concrete
default decided in design); CLI with repo path as primary argument and
optional subset selection.

**Explicitly out for v1:** other languages (the architecture carries a
language-adapter seam, but no other adapter is built); export/share mode
(later — but the data model stores explanations as standalone exportable
artifacts from day one); multi-user, accounts, telemetry, any cloud service;
desktop shell (Tauri/PyWebView — an optional later wrapper);
function/class-level granularity.

## What Makes This Different

No existing tool combines what Explainer does, and the closest players each
miss several parts:

- **Dependency graph tools** (pydeps, dependency-cruiser, CodeScene,
  Sourcegraph code graph) show structure as static images or in-editor
  navigation — no interactivity on a canvas, and no explanations at all.
- **AI code understanding** (Cursor, Copilot, Sourcegraph Cody, DeepWiki)
  explains in chat or wiki form — no navigable structure, no role
  adaptation, and all of it requires your code in the cloud.
- **The closest predecessor, CodeSee** (live dep graph + AI codebase
  explainer), wound down around 2023–24, leaving the exact combination
  unowned.

Explainer's combination: role-adaptive per-file LLM explanations **on** a
dual-mode visual canvas, entirely **local** (parser, LLM, cache on the user's
machine — no code ever leaves it), with favorites and unlimited
back-history so understanding resumes where it left off. Honest framing: the
moat is not technical — it is execution, plus owning the
"understand machine-written code locally" niche while it is still empty.

## Success Criteria

All measured on `llm-models` unless stated otherwise:

1. **The teach-back test.** Using only the app, Figo can walk a junior
   developer through the training loop end-to-end without opening a source
   file. This is "fully understand," made falsifiable.
2. **Cold start.** A repo never seen before: able to explain the role of
   every top-level module in under 30 minutes.
3. **Trust.** An audit of ~20 files across all three roles finds zero
   factual errors in the generated explanations. (The local model is the
   weak link; this is the criterion that can sink the product.)
4. **Resume.** Close the app, come back days later, land exactly where you
   left off — last selection and favorites restored.
5. **Teaching conversion.** One blog post aimed at non-technical readers is
   written from the app's generated artifacts.
6. **OSS traction.** After the tool itself is open-sourced: GitHub stars are
   tracked from release day. No numeric target until it is public.

## Open Questions (carried to the design step)

Unresolved by design; each needs a recommendation + rationale + rejected
alternative at design time.

1. **CLI surface** — what exactly do the subset args look like (paths?
   packages? globs?), and what does the app show when a subset is given —
   just the subset, or the whole tree with the rest dimmed?
2. **Entry-point detection** — which heuristics identify entry points in a
   Python repo, and what happens when several are found?
3. **Default local model** — which local model is the default, and how does
   the user configure the provider? (Candidates in Figo's environment:
   llama-server on GPU, ollama CPU-only with qwen3.5:4b on port 11534.)
4. **Subset boundaries** — when a subset is analyzed, how are dependencies
   crossing the boundary treated: shown as stubs, hidden, or flagged?
5. **Non-Python repos** — fail with a clear error, or analyze partially and
   mark unsupported files?

## Vision

In two to three years, Explainer is the standard local companion for
understanding agent-built code — the step you run the way you run a linter,
the moment an agent finishes writing a project. The path is the A→B→C
ladder: **(A)** Figo's teaching content — blog posts, walkthroughs — grows
out of the generated artifacts; **(B)** an export mode turns any repo into a
shareable, role-adapted explainer page, so understanding becomes something
you can hand to a person; **(C)** the tool itself is open-sourced, so every
agent-built repo gets a way for a human to understand it. End state:
explanations become a medium — the documentation of the agent-written era,
written for the reader, not the code.
