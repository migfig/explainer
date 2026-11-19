an uv based python project for reviewing/analyzing any source code repo and presenting the results in a user friendly way. The main goal for this project is to let a user (whose role may be a non-technical person, a junior developer or a senior engineer) to fully understand the entire project or partial parts of it (specified in some args, default to entire project), by using some visual paradign that lets the user navigate thru each project artifact/code item.
In a single shot the user should see what's the hierarchy of items in the choosen project, what is the entry point, may be a single one or multiple. Each item in that code hierarchy can be selected, when selected the item may have the necessary visual cues that indicate is the selected one, its size should also be bigger than the non selected items, this code items hierarchy should be hosted in the app canvas widget.
Docked to the right an inspector widget should allow the user to view the summary explanation of the selected code item, along with the fully detailed explanation of it. This explanations should be filtered by the user role. Additional information should be displayed indicating what code items use the current item and what code items it uses itself. Those referenced code items should be accessed by a click/tap on it's link, then the clicked/tap item becomes the selected one, with the unlimited capability to go back to the previous selected item. Any code item should also be capable of being flagged as favorite, allowing the user to view/review only the favorite items, this may help when restarting the app and the user is focused on a specific code item, flagged as favorite due to that reason. The canvas hosting the hierarchy widget should provide smooth pan & zoom capabilities. The UI design may conform to the /home/figo/.agents/skills/modern-web-guidance skill. The analysis of the source repo, should be cacheable, so, subsequent calls to this repo from this explainer app may not require doing the analysis again.

The following questions and maybe others more may arise from above's text (they contain its answers):
1. What is a "code item," and is the hierarchy a tree or a graph? You describe both a "hierarchy of items" and "what uses it / what it uses" with click-to-navigate. Are items organized primarily as a tree (repo → package → module → class → function) with dependency relations shown only in the inspector, or as a node/edge graph where every "uses" relationship is a visible, navigable edge? And where does granularity sit — files only, or down to functions/methods/classes? That decides whether the canvas is a zoomable indented tree, a force-directed dependency graph, or a hybrid.
  - Answer: code item is any source code in any language: main.py, widget.dart, etc. Whatever makes sense (graph or tree) and provides a better way to interact with and provide the means for better source code explanation.
2. Where do the role-filtered explanations come from? "Summary + full detailed explanation, filtered by user role (non-technical / junior / senior)" — is that LLM-generated (a model writes each item's explanation at the 3 audience levels), derived from existing code text (docstrings, type hints, comments, git history), or a hybrid? This is the single biggest fork: LLM means per-item × per-role calls (cost, latency, model choice, offline behavior, cache), while docstring-derived is instant and free   but only as good as the docs. If LLM — which model/provider, local or API?
  - Answer: yes, llm-generated for each role on this specific code item from its docstrings and code functionality.
3. App form factor and stack. "uv-based Python" + "app canvas" + modern-web-guidance point to a local Python backend serving a browser web UI (auto-opened on localhost). Is that right, or do you want a desktop shell (Tauri / PyWebView / Electron) wrapping it? And is this a single-user, local-only tool?
  - Answer: The best fit for this need should be choosen which provides the better user experience. Is for single user and local-only tool.
4. Which languages must it understand out of the box? "Any source code repo" — do you want a real multi-language static-analysis engine up front (Tree-sitter across languages, or per-language LSPs), or is it acceptable to start with Python (robust ast parsing) and extend languages behind the same item model later?
  - Answer: Yes for now only Python, but necessary infrastructure should be provided so we can quicly/cleanly can implement other languages.
5. Caching + persistence model. You want per-repo analysis cached so revisits skip re-analysis. Key it by repo path + git HEAD + analyzer version in a local cache dir? Should LLM explanations have their own separate cache layer? And should favorites persist to disk per-repo so they survive restarts (you mentioned "when restarting the
  app")?
  - Answer: yes, per-repo all: cache, llm explanations, favs.

Locked in from the Question's answers: file-granularity items, LLM-generated
  role-filtered explanations (from docstrings + code), single-user local-only,
  Python-first with a clean language-adapter seam, and per-repo caching of
  structure + explanations + favorites.

  Three decisions you delegated to me — here's the call I'd make, so you can
  veto any of them at the gate:

  - Tree vs graph → dual-mode canvas. Primary view is a smooth pan/zoom
    hierarchical tree of source files grouped by directory (scannable, and
    "selected item gets bigger" reads naturally on tree nodes). A toggle
    switches to a dependency-graph view (nodes + directed edges = imports/calls)
    so "what uses it / what it uses" is visible, not just listed. Entry points
    get a distinct marker and are surfaced up front.
  - Form factor → localhost web app. uv-managed FastAPI backend + vanilla web 
    front-end (built per modern-web-guidance patterns), auto-opened in the
    browser. Smooth pan/zoom canvas is a natural fit for web (SVG/Canvas). A
    desktop shell (Tauri/PyWebView) is a later optional wrapper, not day-one
    complexity.
  - LLM → pluggable provider. Local model via llama.cpp by default (fits
    local-only/privacy), with an optional API provider for higher-quality prose.
    Explanations are generated per (item, role) and cached, so a given
    item/role is only generated once.

  Also baking in: a LanguageBackend interface (parse → items, entry points,
  in/out deps, docstring/text extraction) with a Python adapter now (via ast)
  and Tree-sitter adapters later; and a per-repo cache dir keyed by (repo path,
  git HEAD, analyzer version) for structure, (model, prompt version) for
  explanations, plus a favorites store that restores your last selection on
  relaunch.

Bottom line: Explainer is a single-user, local-only, uv-managed Python tool that analyzes a Python source repo into a cached, file-level graph of code items (entry points + import/call dependencies), renders them on a smooth pan/zoom canvas in tree and dependency-graph modes, and shows per-item, LLM-generated explanations filtered by the user's role (non-technical / junior / senior) with clickable in/out dependencies, unlimited back-history, and persisted favorites — all cached per repo.
