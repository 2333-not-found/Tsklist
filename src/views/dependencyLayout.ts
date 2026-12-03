/** 依赖图节点尺寸与间距（布局与渲染共用） */
export interface NodeMetrics {
  width: number;
  height: number;
  gapX: number;
  gapY: number;
}

export const DEFAULT_METRICS: NodeMetrics = { width: 208, height: 96, gapX: 60, gapY: 24 };

/** 兼容旧引用：桌面端默认尺寸 */
export const NODE_WIDTH = DEFAULT_METRICS.width;
export const NODE_HEIGHT = DEFAULT_METRICS.height;
export const GAP_X = DEFAULT_METRICS.gapX;
export const GAP_Y = DEFAULT_METRICS.gapY;

export interface DependencyEdge {
  /** 前置任务 */
  from: string;
  /** 后置任务 */
  to: string;
}

export interface DependencyNodePosition {
  id: string;
  /** 第几列，0 是最左（没有前置的任务） */
  level: number;
  row: number;
  x: number;
  y: number;
}

export interface DependencyLayout {
  nodes: DependencyNodePosition[];
  edges: DependencyEdge[];
  levels: string[][];
  /** 每条边的折线路径（长边会经过虚拟节点，避免跨层乱穿） */
  routes: Record<string, { x: number; y: number }[]>;
  width: number;
  height: number;
  /** 处在循环依赖里的任务 id */
  cycles: string[];
}

/** 统计相邻两层之间连线的交叉数（用于验证/收敛排序） */
export function countCrossings(levels: string[][], edges: DependencyEdge[]): number {
  const layerOf = new Map<string, number>();
  const indexOf = new Map<string, number>();
  levels.forEach((group, layerIndex) => {
    group.forEach((id, index) => {
      layerOf.set(id, layerIndex);
      indexOf.set(id, index);
    });
  });

  let crossings = 0;
  for (let layerIndex = 0; layerIndex < levels.length - 1; layerIndex += 1) {
    const pair = edges.filter(
      (edge) => layerOf.get(edge.from) === layerIndex && layerOf.get(edge.to) === layerIndex + 1,
    );
    for (let i = 0; i < pair.length; i += 1) {
      for (let j = i + 1; j < pair.length; j += 1) {
        const leftDelta = (indexOf.get(pair[i].from) ?? 0) - (indexOf.get(pair[j].from) ?? 0);
        const rightDelta = (indexOf.get(pair[i].to) ?? 0) - (indexOf.get(pair[j].to) ?? 0);
        if (leftDelta * rightDelta < 0) crossings += 1;
      }
    }
  }
  return crossings;
}

/** 加入 from -> to 会不会形成环（即 to 已经能走到 from） */
export function createsCycle(edges: DependencyEdge[], from: string, to: string): boolean {
  if (from === to) return true;
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge.to);
    outgoing.set(edge.from, list);
  }
  const stack = [to];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === from) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(outgoing.get(current) ?? []));
  }
  return false;
}

/**
 * 从某个节点往回收集所有祖先；遇到 stop(node) 为真的节点就收下它但不再往上走。
 * 依赖图悬停时用它来画“到已完成任务为止”的前置链。
 */
export function collectAncestors(
  edges: DependencyEdge[],
  id: string,
  stop: (id: string) => boolean,
): Set<string> {
  const result = new Set<string>([id]);
  const stack = [id];
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const edge of edges) {
      if (edge.to !== current) continue;
      if (result.has(edge.from)) continue;
      result.add(edge.from);
      if (!stop(edge.from)) stack.push(edge.from);
    }
  }
  return result;
}

function sortLayer(
  layer: string[],
  reference: string[],
  edges: DependencyEdge[],
  direction: 'in' | 'out',
): string[] {
  const referenceIndex = new Map(reference.map((id, index) => [id, index]));
  return layer
    .map((id, index) => {
      const neighbors = edges
        .filter((edge) =>
          direction === 'in'
            ? edge.to === id && referenceIndex.has(edge.from)
            : edge.from === id && referenceIndex.has(edge.to),
        )
        .map((edge) => referenceIndex.get(direction === 'in' ? edge.from : edge.to)!);
      const barycenter = neighbors.length
        ? neighbors.reduce((sum, value) => sum + value, 0) / neighbors.length
        : index;
      return { id, barycenter, index };
    })
    .sort((a, b) => a.barycenter - b.barycenter || a.index - b.index)
    .map((item) => item.id);
}

/**
 * 分层内的排序：重心法（barycenter）上下扫描，再用相邻交换做局部收敛，
 * 让默认布局尽量没有交叉线。
 */
function orderLayers(levels: string[][], edges: DependencyEdge[]): string[][] {
  const result = levels.map((group) => [...group]);
  for (let iteration = 0; iteration < 4; iteration += 1) {
    for (let layer = 1; layer < result.length; layer += 1) {
      result[layer] = sortLayer(result[layer], result[layer - 1], edges, 'in');
    }
    for (let layer = result.length - 2; layer >= 0; layer -= 1) {
      result[layer] = sortLayer(result[layer], result[layer + 1], edges, 'out');
    }
  }

  let best = countCrossings(result, edges);
  for (let pass = 0; pass < 4 && best > 0; pass += 1) {
    let improved = false;
    for (let layer = 0; layer < result.length; layer += 1) {
      for (let i = 0; i < result[layer].length; i += 1) {
        for (let j = i + 1; j < result[layer].length; j += 1) {
          const candidate = result.map((group) => [...group]);
          [candidate[layer][i], candidate[layer][j]] = [candidate[layer][j], candidate[layer][i]];
          const crossings = countCrossings(candidate, edges);
          if (crossings < best) {
            for (let k = 0; k < result.length; k += 1) result[k] = candidate[k];
            best = crossings;
            improved = true;
          }
        }
      }
    }
    if (!improved) break;
  }

  return result;
}

/**
 * 把「前置 -> 后置」关系排成分层图：
 * 用最长路径分层，同一层的节点纵向居中排开；环只标记出来，不会死循环。
 */
export function layoutDependencies(
  ids: string[],
  edges: DependencyEdge[],
  metrics: NodeMetrics = DEFAULT_METRICS,
  rank?: Map<string, number>,
  levelFloor?: Map<string, number>,
): DependencyLayout {
  const nodeWidth = metrics.width;
  const nodeHeight = metrics.height;
  const gapX = metrics.gapX;
  const gapY = metrics.gapY;
  const known = new Set(ids);
  const seen = new Set<string>();
  const validEdges: DependencyEdge[] = [];
  for (const edge of edges) {
    if (!known.has(edge.from) || !known.has(edge.to) || edge.from === edge.to) continue;
    const key = `${edge.from}->${edge.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    validEdges.push(edge);
  }

  const outgoing = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const edge of validEdges) {
    outgoing.get(edge.from)?.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }

  // Kahn 拓扑排序：排完的节点才参与分层，剩下的就是环及环的下游
  const queue = ids.filter((id) => (indegree.get(id) ?? 0) === 0);
  const remaining = new Map(indegree);
  const order: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of outgoing.get(id) ?? []) {
      const left = (remaining.get(next) ?? 0) - 1;
      remaining.set(next, left);
      if (left === 0) queue.push(next);
    }
  }

  const level = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const id of order) {
    for (const next of outgoing.get(id) ?? []) {
      level.set(next, Math.max(level.get(next) ?? 0, (level.get(id) ?? 0) + 1));
    }
  }

  // 环上的节点：从它出发能否走回自己
  const cycles = ids.filter((id) => {
    const stack = [...(outgoing.get(id) ?? [])];
    const visited = new Set<string>();
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (current === id) return true;
      if (visited.has(current)) continue;
      visited.add(current);
      stack.push(...(outgoing.get(current) ?? []));
    }
    return false;
  });

  if (levelFloor) {
    // 默认把开始时间也投影到横轴：独立任务不会全部挤在最左列。
    for (const id of ids) {
      level.set(id, Math.max(level.get(id) ?? 0, levelFloor.get(id) ?? 0));
    }
    // 抬高某列之后，后置任务至少要比前置再右一列。
    for (const id of order) {
      for (const next of outgoing.get(id) ?? []) {
        level.set(next, Math.max(level.get(next) ?? 0, (level.get(id) ?? 0) + 1));
      }
    }
  }

  // 跨多层的边插入虚拟节点：排序时和真实节点一起参与，避免长线穿过别的节点/连线
  const dummyLevel = new Map<string, number>();
  const augmented: DependencyEdge[] = [];
  for (const edge of validEdges) {
    const fromLevel = level.get(edge.from) ?? 0;
    const toLevel = level.get(edge.to) ?? 0;
    if (toLevel <= fromLevel) {
      augmented.push(edge);
      continue;
    }
    let previous = edge.from;
    for (let column = fromLevel + 1; column < toLevel; column += 1) {
      const dummy = `~${edge.from}->${edge.to}#${column}`;
      dummyLevel.set(dummy, column);
      augmented.push({ from: previous, to: dummy });
      previous = dummy;
    }
    augmented.push({ from: previous, to: edge.to });
  }

  const grouped = new Map<number, string[]>();
  for (const id of ids) {
    const column = level.get(id) ?? 0;
    const group = grouped.get(column) ?? [];
    group.push(id);
    grouped.set(column, group);
  }
  for (const [dummy, column] of dummyLevel) {
    const group = grouped.get(column) ?? [];
    group.push(dummy);
    grouped.set(column, group);
  }

  const ordered = orderLayers(
    [...grouped.entries()].sort((a, b) => a[0] - b[0]).map(([, group]) => group),
    augmented,
  );

  if (rank) {
    // 排序只调整“真实节点”在层内的上下位置，虚拟节点保留占位。
    ordered.forEach((group) => {
      const slots = group
        .map((id, index) => (dummyLevel.has(id) ? -1 : index))
        .filter((index) => index >= 0);
      const sorted = slots
        .map((index) => group[index])
        .sort((a, b) => (rank.get(a) ?? Number.POSITIVE_INFINITY) - (rank.get(b) ?? Number.POSITIVE_INFINITY));
      slots.forEach((slot, index) => {
        group[slot] = sorted[index];
      });
    });
  }

  const maxRows = ordered.reduce((max, group) => Math.max(max, group.length), 0);
  const height =
    maxRows === 0 ? 0 : maxRows * nodeHeight + (maxRows - 1) * gapY;
  const width =
    ordered.length === 0 ? 0 : ordered.length * nodeWidth + (ordered.length - 1) * gapX;

  const nodes: DependencyNodePosition[] = [];
  const dummyPoints = new Map<string, { x: number; y: number }>();
  ordered.forEach((group, column) => {
    const groupHeight = group.length * nodeHeight + Math.max(0, group.length - 1) * gapY;
    let y = (height - groupHeight) / 2;
    group.forEach((id, row) => {
      const x = column * (nodeWidth + gapX);
      if (dummyLevel.has(id)) {
        dummyPoints.set(id, { x: x + nodeWidth / 2, y: y + nodeHeight / 2 });
      } else {
        nodes.push({ id, level: column, row, x, y });
      }
      y += nodeHeight + gapY;
    });
  });

  const positionById = new Map(nodes.map((node) => [node.id, node]));
  const routes: Record<string, { x: number; y: number }[]> = {};
  for (const edge of validEdges) {
    const from = positionById.get(edge.from);
    const to = positionById.get(edge.to);
    if (!from || !to) continue;
    const points = [{ x: from.x + nodeWidth, y: from.y + nodeHeight / 2 }];
    const fromLevel = level.get(edge.from) ?? 0;
    const toLevel = level.get(edge.to) ?? 0;
    for (let column = fromLevel + 1; column < toLevel; column += 1) {
      const point = dummyPoints.get(`~${edge.from}->${edge.to}#${column}`);
      if (point) points.push(point);
    }
    points.push({ x: to.x - 2, y: to.y + nodeHeight / 2 });
    routes[`${edge.from}->${edge.to}`] = points;
  }

  const levels = ordered
    .map((group) => group.filter((id) => !dummyLevel.has(id)))
    .filter((group) => group.length > 0);

  return { nodes, edges: validEdges, levels, routes, width, height, cycles };
}

/**
 * 分组布局：每个组内部仍按依赖分层排，但组与组之间是互不重叠的横向块。
 * 调用方负责把组按“组内最早开始时间”排好序。
 */
export function layoutGroupedDependencies(
  ids: string[],
  edges: DependencyEdge[],
  metrics: NodeMetrics,
  groups: string[][],
  rank?: Map<string, number>,
): DependencyLayout {
  const known = new Set(ids);
  const seen = new Set<string>();
  const validEdges: DependencyEdge[] = [];
  for (const edge of edges) {
    if (!known.has(edge.from) || !known.has(edge.to) || edge.from === edge.to) continue;
    const key = `${edge.from}->${edge.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    validEdges.push(edge);
  }

  const nodes: DependencyNodePosition[] = [];
  const levels: string[][] = [];
  const cycles = new Set<string>();
  let offsetX = 0;
  let height = 0;
  const groupGap = metrics.gapX * 1.5;

  for (const group of groups) {
    const groupIds = group.filter((id) => known.has(id));
    if (groupIds.length === 0) continue;
    const groupSet = new Set(groupIds);
    const internal = validEdges.filter(
      (edge) => groupSet.has(edge.from) && groupSet.has(edge.to),
    );
    const sub = layoutDependencies(groupIds, internal, metrics, rank);
    for (const node of sub.nodes) {
      nodes.push({ ...node, x: node.x + offsetX });
    }
    height = Math.max(height, sub.height || metrics.height);
    sub.cycles.forEach((id) => cycles.add(id));
    levels.push(groupIds);
    offsetX += (sub.width || metrics.width) + groupGap;
  }

  return {
    nodes,
    edges: validEdges,
    levels,
    routes: {},
    width: offsetX > 0 ? offsetX - groupGap : 0,
    height,
    cycles: [...cycles],
  };
}
