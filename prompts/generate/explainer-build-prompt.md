# Build Explainer

**Product.** Explainer is a local, single-user tool for understanding a
codebase — especially code you did not write, such as code an LLM generated.
Point it at a repository and it becomes a navigable map of the code plus
explanations of what each file does, written for whoever you are talking to.

**Why it exists.** The code may have no human author: increasingly, projects
are built end-to-end by LLMs, and there is no author to ask what a part is
for or why it is organized that way. The tool closes that gap: it reconstructs
intent from the code itself. The primary goal is to take a user from "what
is this repo?" to "I can explain what any file does and how it connects to
the rest" — and to make the same repo explainable at three depths: to a
non-technical person, to a junior developer, or to a senior engineer.
Understanding is the product; the visualization is the interface.

**What it does.**

1. **Analyze.** Given a repository path (with optional selection of a
   subset), produce a file-level model: every source file as an item, the
   entry point(s) — one or several — and the dependencies between items
   (imports, module/crate use, calls). The first version targets a single
   language — which one is your choice; the design must make adding other
   languages a clean, small change.
2. **Canvas.** A smooth pan/zoom canvas with two toggleable modes: a
   directory tree of all files (the default) and a dependency graph (items as
   nodes, imports/calls as directed edges), so "what uses this / what it
   uses" is visible as structure, not just a list. Entry points are visually
   distinct and surfaced up front. Any item is selectable; the selected item
   is clearly emphasized and rendered larger than the others. The full
   structure is always navigable, but rendering is bounded by a maximum
   number of visible items so large repositories stay smooth.
3. **Inspector.** For the selected item: a short summary and a full detailed
   explanation of what the file does, written at the selected role's level;
   plus two lists — *used by* and *uses* — in which every referenced item is
   a link that, when clicked, selects that item. Unlimited back-history: the
   user can always return to the previous selection, repeatedly.
4. **Roles and levels.** Three roles: *non-technical* (plain language, no
   jargon, purpose over mechanism), *junior developer* (what each part does
   and how the parts are organized, assuming basic programming literacy),
   *senior engineer* (design intent, dependencies, assumptions, trade-offs;
   skip the basics). Two levels per item: a short summary for orientation
   and a full detailed explanation. The role changes how text is written,
   never what the app shows.
5. **Explanations.** LLM-generated per (item, role, level) from the file's
   doc comments plus its actual functionality — never copied from existing
   docs, never static. Generated once per (item, role, level) and cached
   forever, so nothing is ever generated twice. Generation is on demand —
   when an item is first selected — not bulk pre-generated. The model
   provider is pluggable (local model or cloud API) and user-configurable;
   the choice affects only latency and prose quality.
6. **Favorites and persistence.** Any item can be flagged as a favorite; the
   view can be filtered to favorites only. Everything derived from a repo is
   cached and persisted per repo — parsed structure, explanations,
   favorites, last selection — and restored on reopen. Revisiting a repo
   never re-analyzes or regenerates what is already cached and unchanged.

**Hard constraints.** Single-user, local-only: no accounts, no telemetry, no
network calls other than to the user's chosen LLM provider. The form factor
is your call — localhost web app, native desktop app, or something else —
whatever gets the user from launch to the canvas with the least friction.
One language in the first version — which one is your call; the design must
keep adding languages a small change. File-level granularity — items are
source files, not functions or classes.

**Your call.** Choose, with your best judgment, everything the constraints
above do not fix: the first language to support; the concrete stack and
layout; the default LLM provider and how the user configures it; how the
user points the tool at a repository and an optional subset — a CLI is one
option, not a requirement; the entry-point detection heuristics and what
happens when several entry points are found; how dependencies crossing the
subset boundary are treated (stubs, hidden, or flagged); and whether a
non-supported-language repository fails with a clear error or is partially
analyzed with unsupported files marked.

**Quality bar.** Every numbered behavior above must be visibly satisfied by
the result — a silently dropped requirement is a failure, not a
simplification. Success is measured by: a user can, using only the app,
explain the training loop of a ~100-file machine-learning repository to a
junior developer without opening a source file; an unseen repository can be
oriented — the role of every top-level module — in under 30 minutes; the
explanations survive a ~20-file factual audit across all three roles; and
reopening a repository after days lands the user exactly where they left
off.
