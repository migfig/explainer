import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Folder,
  Maximize2,
  Minus,
  Plus,
  Star,
  Target,
} from 'lucide-react';
import type {
  CanvasMode,
  ExplanationRecord,
  RepoModel,
  Role,
  ThemeMode,
} from '../../shared/types';
import { computeCanvasLayout, type LayoutEdge, type LayoutNode } from '../layoutEngine';

interface CanvasViewportProps {
  repo: RepoModel;
  mode: CanvasMode;
  theme: ThemeMode;
  selectedPath: string | null;
  role: Role;
  favorites: string[];
  favoritesOnly: boolean;
  collapsedDirs: string[];
  searchQuery: string;
  cachedExplanations: Record<string, ExplanationRecord>;
  onSelectFile: (filePath: string) => void;
  onToggleFavorite: (filePath: string) => void;
  onToggleDir: (dirPath: string) => void;
  onClearFilters: () => void;
}

function buildEdgePath(edge: LayoutEdge): string {
  if (edge.kind === 'tree') {
    const cornerX = edge.fromX;
    return `M ${edge.fromX} ${edge.fromY} L ${cornerX} ${edge.toY} L ${edge.toX} ${edge.toY}`;
  }

  const dx = edge.toX - edge.fromX;
  const dy = edge.toY - edge.fromY;

  if (Math.abs(dx) < 80 && edge.fromX === edge.toX) {
    const bulge = Math.max(90, Math.min(220, Math.abs(dy) * 0.35));
    return `M ${edge.fromX} ${edge.fromY} C ${edge.fromX + bulge} ${edge.fromY}, ${edge.toX + bulge} ${edge.toY}, ${edge.toX} ${edge.toY}`;
  }

  const ctrlOffset = Math.max(60, Math.abs(dx) * 0.45);
  const c1x = dx >= 0 ? edge.fromX + ctrlOffset : edge.fromX - ctrlOffset;
  const c2x = dx >= 0 ? edge.toX - ctrlOffset : edge.toX + ctrlOffset;
  return `M ${edge.fromX} ${edge.fromY} C ${c1x} ${edge.fromY}, ${c2x} ${edge.toY}, ${edge.toX} ${edge.toY}`;
}

export function CanvasViewport({
  repo,
  mode,
  theme,
  selectedPath,
  role,
  favorites,
  favoritesOnly,
  collapsedDirs,
  searchQuery,
  cachedExplanations,
  onSelectFile,
  onToggleFavorite,
  onToggleDir,
  onClearFilters,
}: CanvasViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 24, y: 24 });
  const [zoom, setZoom] = useState(1);
  const [isPanning, setIsPanning] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const lastRepoIdRef = useRef<string | null>(null);

  const isDark = theme === 'dark';

  const layout = useMemo(
    () =>
      computeCanvasLayout({
        repo,
        mode,
        selectedPath,
        favorites,
        favoritesOnly,
        collapsedDirs,
        searchQuery,
      }),
    [repo, mode, selectedPath, favorites, favoritesOnly, collapsedDirs, searchQuery],
  );

  const fitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el || layout.nodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    const pad = 48;
    const scaleX = (rect.width - pad * 2) / Math.max(400, layout.width);
    const scaleY = (rect.height - pad * 2) / Math.max(400, layout.height);
    const nextZoom = Math.min(1, Math.max(0.45, Math.min(scaleX, scaleY)));
    setZoom(nextZoom);
    setPan({ x: 28, y: 24 });
  }, [layout.width, layout.height, layout.nodes.length]);

  const centerOnSelected = useCallback(() => {
    const el = containerRef.current;
    if (!el || !selectedPath) return;
    const target = layout.nodes.find(
      (n) => n.kind === 'file' && n.path === selectedPath,
    );
    if (!target) return;
    const rect = el.getBoundingClientRect();
    const targetZoom = Math.max(zoom, 0.95);
    const centerX = target.x + target.width / 2;
    const centerY = target.y + target.height / 2;
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - centerX * targetZoom,
      y: rect.height / 2 - centerY * targetZoom,
    });
  }, [layout.nodes, selectedPath, zoom]);

  useEffect(() => {
    if (lastRepoIdRef.current !== repo.repoId) {
      lastRepoIdRef.current = repo.repoId;
      const timer = requestAnimationFrame(() => {
        fitToView();
      });
      return () => cancelAnimationFrame(timer);
    }
  }, [repo.repoId, fitToView]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-canvas-node="true"]') || target.closest('[data-canvas-hud="true"]')) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsPanning(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cursorX = e.clientX - rect.left;
    const cursorY = e.clientY - rect.top;

    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      const factor = e.deltaY < 0 ? 1.09 : 0.92;
      const nextZoom = Math.min(1.85, Math.max(0.3, zoom * factor));
      const worldX = (cursorX - pan.x) / zoom;
      const worldY = (cursorY - pan.y) / zoom;
      setZoom(nextZoom);
      setPan({
        x: cursorX - worldX * nextZoom,
        y: cursorY - worldY * nextZoom,
      });
    }
  };

  const renderNode = (node: LayoutNode) => {
    if (node.kind === 'dir') {
      return (
        <button
          key={node.id}
          type="button"
          data-canvas-node="true"
          onClick={() => node.path && onToggleDir(node.path)}
          style={{
            transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
            width: node.width,
            height: node.height,
          }}
          className="absolute top-0 left-0 flex items-center justify-between px-3 rounded-lg border border-slate-200 dark:border-slate-700/90 bg-slate-100/90 dark:bg-slate-800/90 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-blue-500"
        >
          <div className="flex items-center gap-2 min-w-0">
            {node.path ? (
              node.isCollapsed ? (
                <ChevronRight className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              )
            ) : (
              <Folder className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
            )}
            <span className="font-mono text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate">
              {node.label}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0 ml-2">
            {node.sublabel}
          </span>
        </button>
      );
    }

    const item = node.item!;
    const cachedSummary = cachedExplanations[`${item.path}::${role}::summary`];

    return (
      <div
        key={node.id}
        data-canvas-node="true"
        role="button"
        tabIndex={0}
        onClick={() => onSelectFile(item.path)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectFile(item.path);
          }
        }}
        style={{
          transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
          width: node.width,
          height: node.height,
        }}
        className={`absolute top-0 left-0 rounded-lg border text-left cursor-pointer transition-[border-color,box-shadow,background-color] duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:focus-visible:ring-blue-500 flex flex-col justify-between p-2.5 ${
          node.isSelected
            ? 'bg-white dark:bg-slate-900 border-blue-600 dark:border-blue-500 shadow-lg ring-4 ring-blue-600/12 dark:ring-blue-500/20 z-20'
            : node.isEntryPoint
              ? 'bg-amber-50/70 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/80 hover:border-amber-500 dark:hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/55 z-10'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/90 hover:border-slate-400 dark:hover:border-slate-500 hover:shadow-sm z-10'
        }`}
      >
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {node.isEntryPoint && (
                <Compass
                  className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0"
                  aria-label="Entry point"
                />
              )}
              <span
                className={`font-mono truncate ${
                  node.isSelected
                    ? 'text-[14px] font-semibold text-slate-950 dark:text-white'
                    : 'text-[13px] font-medium text-slate-900 dark:text-slate-100'
                }`}
              >
                {node.isSelected ? item.path : node.label}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums truncate">
              {node.isEntryPoint && (
                <>
                  <span className="font-medium text-amber-800 dark:text-amber-300">
                    Entry
                  </span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{item.lineCount}L</span>
              <span aria-hidden="true">·</span>
              <span>{item.uses.length} uses</span>
              <span aria-hidden="true">·</span>
              <span>{item.usedBy.length} callers</span>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(item.path);
            }}
            title={node.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-label={
              node.isFavorite
                ? `Remove ${item.path} from favorites`
                : `Add ${item.path} to favorites`
            }
            className={`p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 ${
              node.isFavorite
                ? 'text-amber-500 dark:text-amber-400'
                : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
            }`}
          >
            <Star
              className="w-3.5 h-3.5"
              fill={node.isFavorite ? 'currentColor' : 'none'}
            />
          </button>
        </div>

        {node.isSelected && (
          <p className="text-[11.5px] leading-snug text-slate-600 dark:text-slate-300 line-clamp-2 mt-1">
            {cachedSummary
              ? cachedSummary.text
              : item.symbols.docstringPreview || 'Generating explanation in inspector…'}
          </p>
        )}
      </div>
    );
  };

  const treeStroke = isDark ? '#334155' : '#CBD5E1';
  const outStroke = isDark ? '#3B82F6' : '#2563EB';
  const inStroke = isDark ? '#14B8A6' : '#0D9488';
  const neutralStroke = isDark ? '#475569' : '#CBD5E1';
  const neutralArrowFill = isDark ? '#64748B' : '#94A3B8';

  return (
    <div className="relative flex-1 h-full overflow-hidden flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120]">
      {/* Entry Points Front-Surfaced Strip */}
      {repo.entryPoints.length > 0 && (
        <div
          data-canvas-hud="true"
          className="px-4 py-2 bg-white/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 overflow-x-auto thin-scrollbar shrink-0"
        >
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
            Entry points
          </span>
          <div className="flex items-center gap-1.5">
            {repo.entryPoints.map((ep) => {
              const active = ep === selectedPath;
              return (
                <button
                  key={ep}
                  type="button"
                  onClick={() => onSelectFile(ep)}
                  className={`px-2.5 py-1 rounded text-xs font-mono whitespace-nowrap shrink-0 transition-colors border ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-amber-50/70 dark:bg-amber-950/40 text-slate-800 dark:text-amber-200 border-amber-200 dark:border-amber-800/80 hover:border-amber-400 dark:hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/60'
                  }`}
                >
                  {ep}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Pan/Zoom Canvas Area */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        className={`relative flex-1 overflow-hidden canvas-grid-bg ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        {layout.visibleFileCount === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                No matching files in view
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {favoritesOnly
                  ? 'No files are flagged as favorites yet, or none match your search filter.'
                  : 'No Python files match the current search filter.'}
              </p>
              <button
                type="button"
                onClick={onClearFilters}
                className="mt-4 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white transition-colors"
              >
                Reset view filters
              </button>
            </div>
          </div>
        ) : (
          <div
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: '0 0',
              width: layout.width,
              height: layout.height,
            }}
            className="relative will-change-transform"
          >
            {/* Edges SVG Layer */}
            <svg
              width={layout.width}
              height={layout.height}
              className="absolute inset-0 pointer-events-none overflow-visible"
            >
              <defs>
                <marker
                  id="arrow-out"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={outStroke} />
                </marker>
                <marker
                  id="arrow-in"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={inStroke} />
                </marker>
                <marker
                  id="arrow-neutral"
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 2 L 8 5 L 0 8 z" fill={neutralArrowFill} />
                </marker>
              </defs>

              {layout.edges.map((edge) => {
                const d = buildEdgePath(edge);
                if (edge.kind === 'tree') {
                  return (
                    <path
                      key={edge.id}
                      d={d}
                      fill="none"
                      stroke={treeStroke}
                      strokeWidth={1.25}
                    />
                  );
                }
                if (edge.kind === 'dep-out') {
                  return (
                    <path
                      key={edge.id}
                      d={d}
                      fill="none"
                      stroke={outStroke}
                      strokeWidth={2}
                      strokeDasharray={mode === 'tree' ? '5 4' : undefined}
                      markerEnd="url(#arrow-out)"
                    />
                  );
                }
                if (edge.kind === 'dep-in') {
                  return (
                    <path
                      key={edge.id}
                      d={d}
                      fill="none"
                      stroke={inStroke}
                      strokeWidth={2}
                      strokeDasharray={mode === 'tree' ? '5 4' : undefined}
                      markerEnd="url(#arrow-in)"
                    />
                  );
                }
                return (
                  <path
                    key={edge.id}
                    d={d}
                    fill="none"
                    stroke={neutralStroke}
                    strokeWidth={1.15}
                    opacity={selectedPath ? 0.38 : 0.75}
                    markerEnd="url(#arrow-neutral)"
                  />
                );
              })}
            </svg>

            {/* Nodes Layer */}
            {layout.nodes.map(renderNode)}
          </div>
        )}

        {/* Bounded Render & Edge Legend HUD */}
        <div
          data-canvas-hud="true"
          className="absolute bottom-4 left-4 flex flex-wrap items-center gap-3 pointer-events-none"
        >
          <div className="pointer-events-auto flex items-center gap-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/90 rounded-lg p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.3, z * 0.85))}
              title="Zoom out"
              aria-label="Zoom out"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(1.85, z * 1.15))}
              title="Zoom in"
              aria-label="Zoom in"
              className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
            <button
              type="button"
              onClick={fitToView}
              title="Fit canvas to view"
              className="px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit</span>
            </button>
            {selectedPath && (
              <button
                type="button"
                onClick={centerOnSelected}
                title="Center selected file"
                className="px-2 py-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1"
              >
                <Target className="w-3.5 h-3.5" />
                <span>Focus</span>
              </button>
            )}
          </div>

          <div className="pointer-events-auto bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/90 rounded-lg px-3 py-1.5 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-3 shadow-sm">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-600 dark:bg-blue-500 inline-block" />
              <span>Uses</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-teal-600 dark:bg-teal-400 inline-block" />
              <span>Used by</span>
            </span>
            {layout.isBounded && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  |
                </span>
                <span className="tabular-nums text-slate-700 dark:text-slate-200 font-medium">
                  Showing {layout.visibleFileCount} of {layout.totalMatchingFiles} files (use search to jump anywhere)
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
