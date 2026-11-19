# Explainer — canonical idea brief

> Feed this whole file to any LLM, as-is. It is the single source of truth for
> the Explainer product idea: vision, users, requirements, locked decisions,
> provisional defaults, and open questions. Treat **Locked decisions** as fixed,
> **Provisional decisions** as defaults the user may veto, and **Open questions**
> as work the model must resolve.

## One-line summary

Explainer is a single-user, local-only, uv-managed Python tool that analyzes a
Python source repository into a cached, file-level graph of code items (entry
points + import/call dependencies), renders them on a smooth pan/zoom canvas in
tree mode and dependency-graph mode, and shows per-item, LLM-generated
explanations filtered by the user's role (non-technical / junior / senior),
with clickable in/out dependencies, unlimited back-history, and persisted
favorites — all cached per repo.

## Real goal

Let any user — non-technical person, junior developer, or senior engineer —
fully understand an entire codebase, or a specified part of it, by navigating
it visually. The user should move from "what is this repo?" to "what does this
file do, and how does it connect to the rest" without reading code line by
line. Understanding is the product; the visualization is the interface.

## Users and roles

The user selects one of three roles. The role changes *how explanations are
written*, not what the app shows:

- **Non-technical** — plain language, no jargon, purpose over mechanism.
- **Junior developer** — what the code does, how it is organized, what each
  part is for; assumes basic programming literacy.
- **Senior engineer** — design intent, dependencies, assumptions, trade-offs;
  skip the basics.

For every code item the app shows two levels of explanation: a **summary**
(short, for quick orientation) and a **full detailed** version. Both are
written at the selected role's level.

## Core UX

**First impression (single shot).** On opening a repo, the user immediately
sees the hierarchy of all code items (default: entire project; a subset can be
specified via CLI args) and the entry point(s) — one or several — visually
distinct and surfaced up front.

**Canvas (main area).**
- Hosts the hierarchy; smooth pan and zoom are required.
- Any item is selectable; the selected item has a clear visual cue and is
  rendered larger than non-selected items.
- Two modes, toggleable: **tree mode** (primary) — a hierarchical tree of
  source files grouped by directory; **graph mode** — nodes + directed edges
  (imports/calls), so "what uses this / what it uses" is visible as structure,
  not just a list.

**Inspector (docked right).**
- Summary + full explanation of the selected item, at the user's role.
- Two dependency lists: **used by** (items that use the current item) and
  **uses** (items the current item uses).
- Every referenced item is a link; clicking/tapping it selects that item.
- Unlimited back-history: the user can always return to the previous
  selection, repeatedly.

**Favorites.**
- Any item can be flagged as a favorite; the user can filter the view to
  favorites only.
- Favorites persist per repo across restarts, so the user can resume the
  specific items they were focused on.

## Locked decisions (fixed — do not revisit unless the user reopens them)

1. **Code item = a source file** (e.g. `main.py`, `widget.dart`), i.e.
   file-level granularity, not function/class level. The structure may be a
   tree, a graph, or both — whichever serves navigation and explanation best
   (resolved provisionally as dual-mode, see below).
2. **Explanations are LLM-generated**, per (item, role), from the item's
   docstrings plus its actual code functionality — not copied from existing
   docs, and not static text.
3. **Form factor: localhost web app** — a uv-managed Python backend serving a
   browser UI on localhost, auto-opened. Single-user, local-only; no
   accounts, no telemetry, no network calls other than an optional LLM API
   provider.
4. **Python first.** Only Python repos are supported for now, via robust `ast`
   parsing. The architecture must make adding other languages clean and quick
   (a language-adapter seam), but no other language is implemented now.
5. **Per-repo caching and persistence** — everything derived from a repo is
   cached per repo: parsed structure, LLM explanations, favorites, last
   selection. Revisiting a repo must not re-analyze or regenerate what is
   already cached and unchanged.

## Provisional decisions (current defaults — the user may veto any of them)

1. **Dual-mode canvas** (tree primary, graph toggle). Rationale: a directory
   tree is scannable and "selected item gets bigger" reads naturally on tree
   nodes; graph mode makes dependencies visible as first-class edges rather
   than a list.
2. **Stack: FastAPI backend + vanilla web front end** (no heavy framework),
   canvas built with SVG/Canvas, following the `modern-web-guidance` skill at
   `/home/figo/.agents/skills/modern-web-guidance`. A desktop shell
   (Tauri/PyWebView) is an optional later wrapper, not day-one complexity.
3. **LLM: pluggable provider** — default is a local model via llama.cpp
   (fits local-only and privacy); an optional API provider is available for
   higher-quality prose. Each (item, role) explanation is generated once and
   cached, so a given item/role is never generated twice.

## Architecture constraints (follow from the decisions above)

- **`LanguageBackend` interface**: parse a repo into code items, entry
  points, in/out dependencies, and docstring/text extraction. Python adapter
  now (via `ast`); Tree-sitter adapters planned for other languages.
- **Cache keys**: parsed structure keyed by (repo path, git HEAD, analyzer
  version); explanations keyed by (model, prompt version); favorites and last
  selection stored on disk per repo and restored on relaunch.
- **CLI**: the target repo path is the primary argument; a subset of the
  project can be specified via args; the default is the entire project.

## Open questions (resolve each: recommendation + one-line rationale + the
alternative you rejected)

1. **CLI surface** — what exactly do the subset args look like (paths?
   packages? globs?), and what does the app show when a subset is given —
   just the subset, or the whole tree with the rest dimmed?
2. **Entry-point detection** — which heuristics identify entry points in a
   Python repo (`if __name__ == "__main__"` guards, `main()` calls, framework
   app objects such as FastAPI's `app`, script files)? What happens when
   several are found?
3. **Default local model** — which llama.cpp model is the default for
   explanations, and how does the user configure the provider (env var? config
   file?)?
4. **Subset boundaries** — when a subset is analyzed, how are dependencies
   that cross the boundary treated: shown as stubs, hidden, or flagged?
5. **Non-Python repos** — fail with a clear error, or analyze partially and
   mark unsupported files as such?

## Your job

You are the design partner for this project. Work from this brief only:

1. **Pressure-test the brief.** Flag contradictions, ambiguities, or
   requirements underspecified enough to block implementation. Do not
   re-litigate locked decisions — if one is wrong, say so once, with the
   reason, and proceed under it.
2. **Resolve every open question** above with a recommendation, a one-line
   rationale, and the alternative you rejected.
3. **Produce the next design artifact**, covering: architecture (modules and
   responsibilities), the data model for code items and dependencies, the
   canvas UX (tree layout, graph layout, selection, pan/zoom), inspector
   behavior, the cache/persistence layout, and the LLM prompt templates for
   three roles × two explanation levels.
4. **Quality bar:** every locked decision and every core-UX item above must be
   visibly satisfied by the design — map each to the design element that
   implements it. A design that silently drops a requirement is a failure, not
   a simplification.
