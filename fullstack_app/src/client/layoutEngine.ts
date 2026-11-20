import type { CanvasMode, RepoFileItem, RepoModel } from '../shared/types';

export const MAX_VISIBLE_ITEMS = 72;

export interface LayoutNode {
  id: string;
  kind: 'dir' | 'file';
  path: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  isSelected: boolean;
  isEntryPoint: boolean;
  isFavorite: boolean;
  isCollapsed?: boolean;
  hiddenChildCount?: number;
  item?: RepoFileItem;
}

export interface LayoutEdge {
  id: string;
  fromId: string;
  toId: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  kind: 'tree' | 'dep-out' | 'dep-in' | 'dep-neutral';
}

export interface CanvasLayoutResult {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
  totalMatchingFiles: number;
  visibleFileCount: number;
  isBounded: boolean;
}

interface TreeDir {
  path: string;
  name: string;
  subdirs: Map<string, TreeDir>;
  files: RepoFileItem[];
}

function getAllMatchingFiles(
  repo: RepoModel,
  favorites: Set<string>,
  favoritesOnly: boolean,
  searchQuery: string,
): RepoFileItem[] {
  const q = searchQuery.trim().toLowerCase();
  const items = Object.values(repo.items);

  return items
    .filter((item) => {
      if (favoritesOnly && !favorites.has(item.path)) return false;
      if (q && !item.path.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.isEntryPoint !== b.isEntryPoint) return a.isEntryPoint ? -1 : 1;
      return a.path.localeCompare(b.path);
    });
}

function selectBoundedFiles(
  matching: RepoFileItem[],
  selectedPath: string | null,
  favorites: Set<string>,
  repo: RepoModel,
): { visibleFiles: RepoFileItem[]; isBounded: boolean } {
  if (matching.length <= MAX_VISIBLE_ITEMS) {
    return { visibleFiles: matching, isBounded: false };
  }

  const matchingMap = new Map(matching.map((f) => [f.path, f]));
  const chosen = new Set<string>();

  // 1. Always keep selected item + its 1-hop neighborhood
  if (selectedPath && matchingMap.has(selectedPath)) {
    chosen.add(selectedPath);
    const sel = repo.items[selectedPath];
    if (sel) {
      for (const u of sel.uses) {
        if (matchingMap.has(u) && chosen.size < MAX_VISIBLE_ITEMS) chosen.add(u);
      }
      for (const ub of sel.usedBy) {
        if (matchingMap.has(ub) && chosen.size < MAX_VISIBLE_ITEMS) chosen.add(ub);
      }
    }
  }

  // 2. Always keep entry points
  for (const item of matching) {
    if (chosen.size >= MAX_VISIBLE_ITEMS) break;
    if (item.isEntryPoint) chosen.add(item.path);
  }

  // 3. Keep favorites
  for (const item of matching) {
    if (chosen.size >= MAX_VISIBLE_ITEMS) break;
    if (favorites.has(item.path)) chosen.add(item.path);
  }

  // 4. Fill remaining budget in shallowest-directory-first order
  const byDepth = [...matching].sort((a, b) => {
    const da = a.path.split('/').length;
    const db = b.path.split('/').length;
    return da !== db ? da - db : a.path.localeCompare(b.path);
  });

  for (const item of byDepth) {
    if (chosen.size >= MAX_VISIBLE_ITEMS) break;
    chosen.add(item.path);
  }

  return {
    visibleFiles: matching.filter((f) => chosen.has(f.path)),
    isBounded: true,
  };
}

function buildTreeLayout(
  repo: RepoModel,
  matching: RepoFileItem[],
  selectedPath: string | null,
  favorites: Set<string>,
  collapsedDirs: Set<string>,
): CanvasLayoutResult {
  const { visibleFiles, isBounded } = selectBoundedFiles(
    matching,
    selectedPath,
    favorites,
    repo,
  );

  const root: TreeDir = {
    path: '',
    name: repo.name,
    subdirs: new Map(),
    files: [],
  };

  for (const file of visibleFiles) {
    const parts = file.directory ? file.directory.split('/').filter(Boolean) : [];
    let cursor = root;
    let accum = '';
    for (const part of parts) {
      accum = accum ? `${accum}/${part}` : part;
      let next = cursor.subdirs.get(part);
      if (!next) {
        next = {
          path: accum,
          name: part,
          subdirs: new Map(),
          files: [],
        };
        cursor.subdirs.set(part, next);
      }
      cursor = next;
    }
    cursor.files.push(file);
  }

  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  const nodeMap = new Map<string, LayoutNode>();

  const ROW_GAP = 14;
  const INDENT_X = 48;
  const START_X = 40;
  let currentY = 40;
  let maxRight = 500;

  function countDirFiles(dir: TreeDir): number {
    let total = dir.files.length;
    for (const sub of dir.subdirs.values()) {
      total += countDirFiles(sub);
    }
    return total;
  }

  function visitDir(dir: TreeDir, depth: number, parentNodeId: string | null): void {
    const isRoot = dir.path === '';
    const dirId = `dir:${dir.path || 'root'}`;
    const isCollapsed = !isRoot && collapsedDirs.has(dir.path);

    const dirWidth = isRoot ? 260 : 224;
    const dirHeight = 42;
    const x = START_X + depth * INDENT_X;
    const y = currentY;
    const totalCount = countDirFiles(dir);

    const dirNode: LayoutNode = {
      id: dirId,
      kind: 'dir',
      path: dir.path,
      label: isRoot ? `${repo.name}/` : `${dir.name}/`,
      sublabel: isCollapsed ? `${totalCount} files (collapsed)` : `${totalCount} files`,
      x,
      y,
      width: dirWidth,
      height: dirHeight,
      depth,
      isSelected: false,
      isEntryPoint: false,
      isFavorite: false,
      isCollapsed,
      hiddenChildCount: isCollapsed ? totalCount : 0,
    };

    nodes.push(dirNode);
    nodeMap.set(dirId, dirNode);
    maxRight = Math.max(maxRight, x + dirWidth + 80);
    currentY += dirHeight + ROW_GAP;

    if (parentNodeId) {
      const parent = nodeMap.get(parentNodeId);
      if (parent) {
        edges.push({
          id: `tree:${parentNodeId}->${dirId}`,
          fromId: parentNodeId,
          toId: dirId,
          fromX: parent.x + 18,
          fromY: parent.y + parent.height,
          toX: x,
          toY: y + dirHeight / 2,
          kind: 'tree',
        });
      }
    }

    if (isCollapsed) return;

    // Sort files: entry points first, then alphabetical
    const sortedFiles = [...dir.files].sort((a, b) => {
      if (a.isEntryPoint !== b.isEntryPoint) return a.isEntryPoint ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    for (const file of sortedFiles) {
      const isSelected = file.path === selectedPath;
      // Selected item is explicitly emphasized and rendered larger than others
      const width = isSelected ? 336 : file.isEntryPoint ? 268 : 244;
      const height = isSelected ? 84 : file.isEntryPoint ? 60 : 52;
      const fx = START_X + (depth + 1) * INDENT_X;
      const fy = currentY;
      const fileId = `file:${file.path}`;

      const fileNode: LayoutNode = {
        id: fileId,
        kind: 'file',
        path: file.path,
        label: file.name,
        sublabel: `${file.lineCount}L · ${file.uses.length} uses · ${file.usedBy.length} callers`,
        x: fx,
        y: fy,
        width,
        height,
        depth: depth + 1,
        isSelected,
        isEntryPoint: file.isEntryPoint,
        isFavorite: favorites.has(file.path),
        item: file,
      };

      nodes.push(fileNode);
      nodeMap.set(fileId, fileNode);
      maxRight = Math.max(maxRight, fx + width + 100);
      currentY += height + ROW_GAP;

      edges.push({
        id: `tree:${dirId}->${fileId}`,
        fromId: dirId,
        toId: fileId,
        fromX: dirNode.x + 18,
        fromY: dirNode.y + dirNode.height,
        toX: fx,
        toY: fy + height / 2,
        kind: 'tree',
      });
    }

    const sortedSubdirs = Array.from(dir.subdirs.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const sub of sortedSubdirs) {
      visitDir(sub, depth + 1, dirId);
    }
  }

  visitDir(root, 0, null);

  // Add highlighted dependency arcs for the selected item so connections are visible right on the Tree too
  if (selectedPath) {
    const selNode = nodeMap.get(`file:${selectedPath}`);
    if (selNode && selNode.item) {
      for (const targetPath of selNode.item.uses) {
        const targetNode = nodeMap.get(`file:${targetPath}`);
        if (targetNode) {
          edges.push({
            id: `dep-out:${selNode.id}->${targetNode.id}`,
            fromId: selNode.id,
            toId: targetNode.id,
            fromX: selNode.x + selNode.width,
            fromY: selNode.y + selNode.height / 2,
            toX: targetNode.x + targetNode.width,
            toY: targetNode.y + targetNode.height / 2,
            kind: 'dep-out',
          });
        }
      }
      for (const callerPath of selNode.item.usedBy) {
        const callerNode = nodeMap.get(`file:${callerPath}`);
        if (callerNode) {
          edges.push({
            id: `dep-in:${callerNode.id}->${selNode.id}`,
            fromId: callerNode.id,
            toId: selNode.id,
            fromX: callerNode.x + callerNode.width,
            fromY: callerNode.y + callerNode.height / 2,
            toX: selNode.x + selNode.width,
            toY: selNode.y + selNode.height / 2,
            kind: 'dep-in',
          });
        }
      }
    }
  }

  return {
    nodes,
    edges,
    width: Math.max(800, maxRight + 60),
    height: Math.max(600, currentY + 60),
    totalMatchingFiles: matching.length,
    visibleFileCount: visibleFiles.length,
    isBounded,
  };
}

function buildDependencyGraphLayout(
  repo: RepoModel,
  matching: RepoFileItem[],
  selectedPath: string | null,
  favorites: Set<string>,
): CanvasLayoutResult {
  const { visibleFiles, isBounded } = selectBoundedFiles(
    matching,
    selectedPath,
    favorites,
    repo,
  );

  const visibleSet = new Set(visibleFiles.map((f) => f.path));

  // Assign topological layers via BFS starting from entry points (or 0-in-degree roots)
  const layerMap = new Map<string, number>();
  const queue: string[] = [];

  for (const f of visibleFiles) {
    if (f.isEntryPoint) {
      layerMap.set(f.path, 0);
      queue.push(f.path);
    }
  }

  // Fallback roots if no entry point is in visible slice
  for (const f of visibleFiles) {
    const visibleCallers = f.usedBy.filter((u) => visibleSet.has(u));
    if (visibleCallers.length === 0 && !layerMap.has(f.path)) {
      layerMap.set(f.path, 0);
      queue.push(f.path);
    }
  }

  let head = 0;
  const maxLayerCap = 8;
  while (head < queue.length) {
    const curPath = queue[head++];
    const curLayer = layerMap.get(curPath) ?? 0;
    const cur = repo.items[curPath];
    if (!cur) continue;

    for (const dep of cur.uses) {
      if (!visibleSet.has(dep)) continue;
      const nextLayer = Math.min(maxLayerCap, curLayer + 1);
      const prevLayer = layerMap.get(dep);
      if (prevLayer === undefined || (nextLayer > prevLayer && nextLayer <= 6)) {
        layerMap.set(dep, nextLayer);
        queue.push(dep);
      }
    }
  }

  // Any remaining disconnected nodes
  for (const f of visibleFiles) {
    if (!layerMap.has(f.path)) {
      layerMap.set(f.path, 1);
    }
  }

  const columns = new Map<number, RepoFileItem[]>();
  for (const f of visibleFiles) {
    const layer = layerMap.get(f.path) ?? 0;
    const list = columns.get(layer) ?? [];
    list.push(f);
    columns.set(layer, list);
  }

  const sortedLayers = Array.from(columns.keys()).sort((a, b) => a - b);
  const COL_WIDTH = 340;
  const START_X = 60;
  const START_Y = 56;
  const NODE_GAP_Y = 26;

  const nodes: LayoutNode[] = [];
  const nodeMap = new Map<string, LayoutNode>();
  let maxHeight = 600;

  sortedLayers.forEach((layer, colIdx) => {
    const colItems = (columns.get(layer) ?? []).sort((a, b) => {
      if (a.path === selectedPath) return -1;
      if (b.path === selectedPath) return 1;
      if (a.isEntryPoint !== b.isEntryPoint) return a.isEntryPoint ? -1 : 1;
      return a.path.localeCompare(b.path);
    });

    let curY = START_Y;
    const xBase = START_X + colIdx * COL_WIDTH;

    for (const file of colItems) {
      const isSelected = file.path === selectedPath;
      const width = isSelected ? 300 : file.isEntryPoint ? 248 : 228;
      const height = isSelected ? 88 : file.isEntryPoint ? 64 : 56;
      const id = `file:${file.path}`;

      const node: LayoutNode = {
        id,
        kind: 'file',
        path: file.path,
        label: file.name,
        sublabel: file.directory ? `${file.directory}/` : 'root',
        x: isSelected ? xBase - 16 : xBase,
        y: curY,
        width,
        height,
        depth: layer,
        isSelected,
        isEntryPoint: file.isEntryPoint,
        isFavorite: favorites.has(file.path),
        item: file,
      };

      nodes.push(node);
      nodeMap.set(id, node);
      curY += height + NODE_GAP_Y;
    }

    maxHeight = Math.max(maxHeight, curY + 60);
  });

  const edges: LayoutEdge[] = [];
  for (const file of visibleFiles) {
    const fromNode = nodeMap.get(`file:${file.path}`);
    if (!fromNode) continue;

    for (const depPath of file.uses) {
      const toNode = nodeMap.get(`file:${depPath}`);
      if (!toNode) continue;

      let kind: LayoutEdge['kind'] = 'dep-neutral';
      if (selectedPath === file.path) {
        kind = 'dep-out';
      } else if (selectedPath === depPath) {
        kind = 'dep-in';
      }

      const goesRight = toNode.x >= fromNode.x;
      edges.push({
        id: `graph:${fromNode.id}->${toNode.id}`,
        fromId: fromNode.id,
        toId: toNode.id,
        fromX: goesRight ? fromNode.x + fromNode.width : fromNode.x,
        fromY: fromNode.y + fromNode.height / 2,
        toX: goesRight ? toNode.x : toNode.x + toNode.width,
        toY: toNode.y + toNode.height / 2,
        kind,
      });
    }
  }

  return {
    nodes,
    edges,
    width: Math.max(960, START_X + sortedLayers.length * COL_WIDTH + 140),
    height: maxHeight,
    totalMatchingFiles: matching.length,
    visibleFileCount: visibleFiles.length,
    isBounded,
  };
}

export function computeCanvasLayout(params: {
  repo: RepoModel;
  mode: CanvasMode;
  selectedPath: string | null;
  favorites: string[];
  favoritesOnly: boolean;
  collapsedDirs: string[];
  searchQuery: string;
}): CanvasLayoutResult {
  const favSet = new Set(params.favorites);
  const collapsedSet = new Set(params.collapsedDirs);
  const matching = getAllMatchingFiles(
    params.repo,
    favSet,
    params.favoritesOnly,
    params.searchQuery,
  );

  if (params.mode === 'graph') {
    return buildDependencyGraphLayout(
      params.repo,
      matching,
      params.selectedPath,
      favSet,
    );
  }

  return buildTreeLayout(
    params.repo,
    matching,
    params.selectedPath,
    favSet,
    collapsedSet,
  );
}
