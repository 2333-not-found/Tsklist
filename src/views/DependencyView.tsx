import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { SelectOption } from '../fieldTypes/choice';
import { stepStats } from '../fieldTypes/steps';
import type { FieldDef, Task, TaskId } from '../domain/types';
import { FIELD_IDS } from '../domain/schema';
import { taskGroupKey, type SortDirection } from '../domain/taskQuery';
import { parseDateTime, shortDate } from '../utils/format';
import { isTaskCompleted, isTaskOverdue } from '../domain/completion';
import { taskColorOf } from '../domain/taskColor';
import {
  DEFAULT_METRICS,
  collectAncestors,
  createsCycle,
  layoutGroupedDependencies,
  type DependencyEdge,
  type NodeMetrics,
} from './dependencyLayout';
import { colorForStatus, statusOptionsOf } from './status';

interface DependencyViewProps {
  tasks: Task[];
  fields: FieldDef[];
  labelOf(id: TaskId): string;
  onOpenTask(id: TaskId): void;
  onUpdateTask(taskId: TaskId, fieldId: string, value: unknown): void;
  onNotify(message: string): void;
  nodePositions: Record<string, { x: number; y: number }>;
  onNodePositionsChange(positions: Record<string, { x: number; y: number }>): void;
  /** AppBar 排序后的任务顺序，用于层内分组 */
  taskOrder: string[];
  sortField?: FieldDef | null;
  sortDirection: SortDirection;
}

interface NodePosition {
  id: string;
  x: number;
  y: number;
}

interface DragState {
  id: string;
  originX: number;
  originY: number;
  startX: number;
  startY: number;
  moved: boolean;
}

interface LinkState {
  from: string;
  x: number;
  y: number;
}

function toIdList(value: unknown): string[] {
  if (typeof value === 'string') return value ? [value] : [];
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string');
}

/** S 型三次贝塞尔：每段两端切线水平，长边经过虚拟节点时也是连续 S 弯 */
function pathThrough(points: { x: number; y: number }[]): string {
  if (points.length < 2) return '';
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const middleX = (previous.x + current.x) / 2;
    path += ` C ${middleX} ${previous.y}, ${middleX} ${current.y}, ${current.x} ${current.y}`;
  }
  return path;
}

/**
 * 依赖图视图：把 blocked_by 字段画成箭头（前置 -> 后置）。
 * - 拖节点：自由移动位置（不改变数据），右上角按钮恢复自动排布
 * - 从节点右侧圆点拖到另一个任务：建立依赖（直接写 blocked_by 字段）
 * - 默认布局用重心法减少交叉；用户拖动之后才允许线交叉
 * - 点击节点打开右侧属性面板
 */
export function DependencyView({
  tasks,
  fields,
  labelOf,
  onOpenTask,
  onUpdateTask,
  onNotify,
  nodePositions,
  onNodePositionsChange,
  taskOrder,
  sortField,
  sortDirection,
}: DependencyViewProps) {
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('sm'));
  const metrics = useMemo<NodeMetrics>(
    () => (compact ? { width: 136, height: 56, gapX: 30, gapY: 14 } : DEFAULT_METRICS),
    [compact],
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [link, setLink] = useState<LinkState | null>(null);
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const dragRef = useRef<DragState | null>(null);
  const movedRef = useRef(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState<{
    startX: number;
    startY: number;
    left: number;
    top: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);
  const statusOptions = useMemo(() => statusOptionsOf(fields), [fields]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const clamp = (value: number) => Math.min(2.5, Math.max(0.3, value));
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setZoom((previous) => clamp(previous * (event.deltaY < 0 ? 1.1 : 0.9)));
    };
    const distance = (touches: TouchList) => {
      const [a, b] = [touches[0], touches[1]];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      setPan(null);
      pinchRef.current = { distance: distance(event.touches), zoom: zoomRef.current };
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length < 2 || !pinchRef.current) return;
      event.preventDefault();
      const ratio = distance(event.touches) / Math.max(1, pinchRef.current.distance);
      setZoom(clamp(pinchRef.current.zoom * ratio));
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinchRef.current = null;
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('touchstart', onTouchStart, { passive: true });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd);
    element.addEventListener('touchcancel', onTouchEnd);
    return () => {
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  const edges = useMemo<DependencyEdge[]>(
    () =>
      tasks.flatMap((task) =>
        toIdList(task.values[FIELD_IDS.blockedBy]).map((from) => ({ from, to: task.id })),
      ),
    [tasks],
  );

  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  const rank = useMemo(
    () => new Map(taskOrder.map((id, index) => [id, index])),
    [taskOrder],
  );
  const levelFloor = useMemo(() => {
    const starts = tasks
      .map((task) => ({
        id: task.id,
        time: parseDateTime(task.values[FIELD_IDS.start])?.getTime() ?? null,
      }))
      .filter((item) => item.time !== null) as { id: string; time: number }[];
    if (starts.length === 0) return undefined;
    const min = Math.min(...starts.map((item) => item.time));
    const max = Math.max(...starts.map((item) => item.time));
    const bucketDays = Math.max(1, Math.ceil((max - min) / 86_400_000 / 8));
    const floor = new Map<string, number>();
    for (const task of tasks) {
      const time = parseDateTime(task.values[FIELD_IDS.start])?.getTime();
      floor.set(
        task.id,
        time === undefined ? 0 : Math.max(0, Math.floor((time - min) / 86_400_000 / bucketDays)),
      );
    }
    return floor;
  }, [tasks]);
  const groups = useMemo(() => {
    if (!sortField) {
      const buckets = new Map<number, string[]>();
      for (const id of taskOrder) {
        const bucket = levelFloor?.get(id) ?? 0;
        const list = buckets.get(bucket) ?? [];
        list.push(id);
        buckets.set(bucket, list);
      }
      return [...buckets.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, ids]) => ids);
    }
    const grouped = new Map<string, string[]>();
    for (const id of taskOrder) {
      const task = taskById.get(id);
      if (!task) continue;
      const key = taskGroupKey(task, sortField);
      const list = grouped.get(key) ?? [];
      list.push(id);
      grouped.set(key, list);
    }
    if (grouped.size > 8) {
      return [[...grouped.values()].flat()];
    }
    const earliest = (ids: string[]) => {
      let result = Number.POSITIVE_INFINITY;
      for (const id of ids) {
        const start = parseDateTime(taskById.get(id)?.values[FIELD_IDS.start])?.getTime();
        if (start !== undefined) result = Math.min(result, start);
      }
      return result;
    };
    const list = [...grouped.entries()].map(([key, ids]) => ({
      key,
      ids,
      start: earliest(ids),
    }));
    list.sort((a, b) => a.start - b.start || a.key.localeCompare(b.key, 'zh-CN'));
    if (sortDirection === 'desc') list.reverse();
    return list.map((group) => group.ids);
  }, [sortField, sortDirection, taskOrder, taskById, levelFloor]);
  const layout = useMemo(
    () => {
      const ids = tasks.map((task) => task.id);
      return layoutGroupedDependencies(ids, edges, metrics, groups, rank);
    },
    [tasks, edges, metrics, rank, groups],
  );

  const positions = useMemo<NodePosition[]>(
    () =>
      layout.nodes.map((node) => ({
        id: node.id,
        x: nodePositions[node.id]?.x ?? node.x,
        y: nodePositions[node.id]?.y ?? node.y,
      })),
    [layout.nodes, nodePositions],
  );

  const positionsById = useMemo(
    () => new Map(positions.map((position) => [position.id, position])),
    [positions],
  );

  const canvasWidth = Math.max(
    layout.width,
    ...positions.map((position) => position.x + metrics.width),
    0,
  );
  const canvasHeight = Math.max(
    layout.height,
    ...positions.map((position) => position.y + metrics.height),
    0,
  );

  const highlighted = useMemo(() => {
    if (!hoveredId) return new Set<string>();
    return collectAncestors(layout.edges, hoveredId, (id) => {
      const task = taskById.get(id);
      return task ? isTaskCompleted(task, fields) : false;
    });
  }, [hoveredId, layout.edges, taskById, fields]);

  const toCanvas = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return {
      x: (clientX - (rect?.left ?? 0)) / zoom,
      y: (clientY - (rect?.top ?? 0)) / zoom,
    };
  };

  const beginNodeDrag = (id: string) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const base = positionsById.get(id);
    if (!base) return;
    movedRef.current = false;
    dragRef.current = {
      id,
      originX: event.clientX,
      originY: event.clientY,
      startX: base.x,
      startY: base.y,
      moved: false,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / 老浏览器没有 pointer capture
    }
  };

  const moveNodeDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = (event.clientX - drag.originX) / zoom;
    const dy = (event.clientY - drag.originY) / zoom;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 4 / zoom) return;
    drag.moved = true;
    movedRef.current = true;
    const snapped = {
      x: Math.max(0, drag.startX + dx),
      y: Math.max(0, drag.startY + dy),
    };
    const nextGuides: { x?: number; y?: number } = {};
    const SNAP = 10 / zoom;
    for (const other of positions) {
      if (other.id === drag.id) continue;
      if (Math.abs(snapped.x - other.x) <= SNAP) {
        snapped.x = other.x;
        nextGuides.x = other.x;
      }
      if (Math.abs(snapped.y - other.y) <= SNAP) {
        snapped.y = other.y;
        nextGuides.y = other.y;
      }
    }
    setGuides(nextGuides);
    onNodePositionsChange({ ...nodePositions, [drag.id]: snapped });
  };

  const endNodeDrag = () => {
    dragRef.current = null;
    setGuides({});
  };

  const beginLink = (from: string) => (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / 老浏览器没有 pointer capture
    }
    const point = toCanvas(event.clientX, event.clientY);
    setLink({ from, x: point.x, y: point.y });
  };

  const moveLink = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!link) return;
    const point = toCanvas(event.clientX, event.clientY);
    setLink({ ...link, x: point.x, y: point.y });
  };

  const endLink = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!link) return;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const target = element?.closest<HTMLElement>('[data-node-id]');
    const targetId = target?.dataset.nodeId ?? null;
    setLink(null);

    if (!targetId || targetId === link.from) return;
    if (edges.some((edge) => edge.from === link.from && edge.to === targetId)) {
      onNotify('这条依赖已经存在');
      return;
    }
    if (createsCycle(edges, link.from, targetId)) {
      onNotify('会形成循环依赖，已取消');
      return;
    }
    const targetTask = taskById.get(targetId);
    if (!targetTask) return;
    const current = toIdList(targetTask.values[FIELD_IDS.blockedBy]);
    onUpdateTask(targetId, FIELD_IDS.blockedBy, [...current, link.from]);
    onNotify(`已建立依赖：${labelOf(targetId)} 依赖 ${labelOf(link.from)}`);
  };

  const beginPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('[data-node-id]')) return;
    const container = containerRef.current;
    if (!container) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / 老浏览器没有 pointer capture
    }
    setPan({
      startX: event.clientX,
      startY: event.clientY,
      left: container.scrollLeft,
      top: container.scrollTop,
    });
  };

  const movePan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!pan || !container) return;
    container.scrollLeft = pan.left - (event.clientX - pan.startX);
    container.scrollTop = pan.top - (event.clientY - pan.startY);
  };

  const endPan = () => setPan(null);

  const statusOf = (task: Task): SelectOption | undefined =>
    statusOptions.find((item) => item.id === task.values[FIELD_IDS.status]);

  if (tasks.length === 0) {
    return (
      <Paper
        sx={{
          bgcolor: 'md.surfaceContainerLow',
          border: 1,
          borderColor: 'md.outlineVariant',
          borderRadius: '18px',
        }}
      >
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            还没有任务。
          </Typography>
        </Box>
      </Paper>
    );
  }

  return (
    <Paper
      sx={{
        bgcolor: 'md.surfaceContainerLow',
        border: 1,
        borderColor: 'md.outlineVariant',
        borderRadius: '18px',
        overflow: 'hidden',
      }}
    >
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={{ xs: 0.5, sm: 1 }}
        sx={{
          px: { xs: 2, sm: 3 },
          py: 2,
          alignItems: { xs: 'flex-start', sm: 'baseline' },
          justifyContent: 'space-between',
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'baseline', minWidth: 0 }}>
          <Typography variant="h6" sx={{ whiteSpace: 'nowrap' }}>
            依赖图
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {tasks.length} 个任务 · {layout.edges.length} 条依赖
          </Typography>
          <Tooltip title="恢复自动排布">
            <IconButton
              size="small"
              aria-label="恢复自动排布"
              onClick={() => onNodePositionsChange({})}
              sx={{ alignSelf: 'center' }}
            >
              <RestartAltIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
          <Stack direction="row" spacing={0.25} sx={{ alignItems: 'center', alignSelf: 'center' }}>
            <IconButton
              size="small"
              aria-label="缩小画布"
              onClick={() => setZoom((previous) => Math.max(0.3, previous / 1.15))}
            >
              <RemoveIcon sx={{ fontSize: 18 }} />
            </IconButton>
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ minWidth: 34, textAlign: 'center' }}
            >
              {Math.round(zoom * 100)}%
            </Typography>
            <IconButton
              size="small"
              aria-label="放大画布"
              onClick={() => setZoom((previous) => Math.min(2.5, previous * 1.15))}
            >
              <AddIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Stack>
        </Stack>
      </Stack>
      <Divider />

      {layout.edges.length === 0 && (
        <Box sx={{ px: { xs: 2, sm: 3 }, py: 1.5, bgcolor: 'md.surfaceContainer' }}>
          <Typography variant="caption" color="text.secondary">
            还没有前置关系：从节点右侧的圆点拖到另一个任务即可建立依赖。
          </Typography>
        </Box>
      )}
      {layout.cycles.length > 0 && (
        <Box sx={{ px: { xs: 2, sm: 3 }, py: 1.5, bgcolor: alpha(theme.palette.warning.main, 0.12) }}>
          <Typography variant="caption" color="warning.main">
            存在循环依赖：{layout.cycles.map((id) => labelOf(id)).join('、')}
          </Typography>
        </Box>
      )}

      <Box
        ref={containerRef}
        sx={{
          overflow: 'auto',
          maxWidth: '100%',
          maxHeight: { xs: '62vh', sm: '72vh' },
          overscrollBehavior: 'contain',
          px: { xs: 2, sm: 3 },
          py: { xs: 2.5, sm: 3.5 },
        }}
      >
        <Box
          sx={{
            width: canvasWidth * zoom,
            height: canvasHeight * zoom,
            mx: 'auto',
            position: 'relative',
          }}
        >
          <Box
            ref={canvasRef}
            data-dep-canvas
            onPointerDown={beginPan}
            onPointerMove={movePan}
            onPointerUp={endPan}
            onPointerCancel={endPan}
            sx={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: canvasWidth,
              height: canvasHeight,
              transform: `scale(${zoom})`,
              transformOrigin: '0 0',
              cursor: pan ? 'grabbing' : 'grab',
              touchAction: 'none',
              userSelect: pan ? 'none' : 'auto',
            }}
          >
          {guides.x !== undefined && (
            <Box
              sx={{
                position: 'absolute',
                left: guides.x,
                top: 0,
                bottom: 0,
                borderLeft: '1px dashed',
                borderColor: 'primary.main',
                opacity: 0.55,
                pointerEvents: 'none',
              }}
            />
          )}
          {guides.y !== undefined && (
            <Box
              sx={{
                position: 'absolute',
                top: guides.y,
                left: 0,
                right: 0,
                borderTop: '1px dashed',
                borderColor: 'primary.main',
                opacity: 0.55,
                pointerEvents: 'none',
              }}
            />
          )}
          <svg
            width={canvasWidth}
            height={canvasHeight}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
            aria-hidden
          >
            <defs>
              <marker
                id="dep-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill={alpha(theme.palette.text.primary, 0.45)} />
              </marker>
              <marker
                id="dep-arrow-active"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 0 L 10 5 L 0 10 z" fill={theme.palette.primary.main} />
              </marker>
            </defs>

            {layout.edges.map((edge) => {
              const from = positionsById.get(edge.from);
              const to = positionsById.get(edge.to);
              if (!from || !to) return null;
              const points = [
                { x: from.x + metrics.width, y: from.y + metrics.height / 2 },
                { x: to.x - 2, y: to.y + metrics.height / 2 },
              ];
              const active = highlighted.has(edge.from) && highlighted.has(edge.to);
              return (
                <path
                  key={`${edge.from}->${edge.to}`}
                  d={pathThrough(points)}
                  fill="none"
                  stroke={active ? theme.palette.primary.main : alpha(theme.palette.text.primary, 0.45)}
                  strokeWidth={active ? 2 : 1.5}
                  strokeLinecap="round"
                  markerEnd={`url(#${active ? 'dep-arrow-active' : 'dep-arrow'})`}
                  opacity={hoveredId && !active ? 0.16 : 0.9}
                  style={{ transition: 'opacity .15s ease' }}
                />
              );
            })}

            {link &&
              (() => {
                const from = positionsById.get(link.from);
                if (!from) return null;
                const x1 = from.x + metrics.width;
                const y1 = from.y + metrics.height / 2;
                const curve = Math.max(36, (link.x - x1) / 2);
                return (
                  <path
                    d={`M ${x1} ${y1} C ${x1 + curve} ${y1}, ${link.x - curve} ${link.y}, ${link.x} ${link.y}`}
                    fill="none"
                    stroke={theme.palette.primary.main}
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    markerEnd="url(#dep-arrow-active)"
                  />
                );
              })()}
          </svg>

          {positions.map((node) => {
            const task = taskById.get(node.id);
            if (!task) return null;
            const option = statusOf(task);
            const colors = colorForStatus(theme, option?.color);
            const due = parseDateTime(task.values[FIELD_IDS.due]);
            const progress = stepStats(task.values[FIELD_IDS.steps]).percent;
            const dimmed = Boolean(hoveredId) && !highlighted.has(node.id);
            const label = labelOf(node.id);
            const labelColor = taskColorOf(task, fields);
            const overdue = isTaskOverdue(task, fields);

            return (
              <Box
                key={node.id}
                sx={{
                  position: 'absolute',
                  left: node.x,
                  top: node.y,
                  width: metrics.width,
                  height: metrics.height,
                  '&:hover .dep-connector': { opacity: 1, transform: 'translateY(-50%) scale(1)' },
                }}
              >
                <ButtonBase
                  data-node-id={node.id}
                  aria-label={`打开任务 ${label}`}
                  onPointerDown={beginNodeDrag(node.id)}
                  onPointerMove={moveNodeDrag}
                  onPointerUp={endNodeDrag}
                  onPointerCancel={endNodeDrag}
                  onClick={() => {
                    if (!movedRef.current) onOpenTask(task.id);
                  }}
                  onMouseEnter={() => setHoveredId(node.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onFocus={() => setHoveredId(node.id)}
                  onBlur={() => setHoveredId(null)}
                  sx={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    justifyContent: 'space-between',
                    gap: compact ? 0 : 0.75,
                    p: compact ? 1 : 1.5,
                    pr: compact ? 1.25 : 1.75,
                    borderRadius: '12px',
                    border: 1,
                    borderLeft: `4px solid ${colors.accent}`,
                    borderColor: alpha(colors.accent, 0.45),
                    bgcolor: labelColor ? alpha(labelColor, 0.16) : 'md.surfaceContainer',
                    textAlign: 'left',
                    overflow: 'hidden',
                    cursor: 'grab',
                    touchAction: 'none',
                    opacity: dimmed ? 0.32 : 1,
                    boxShadow: dimmed
                      ? 'none'
                      : `0 1px 2px ${alpha(theme.palette.common.black, 0.12)}`,
                    transition:
                      'opacity .15s ease, border-color .15s ease, box-shadow .15s ease',
                    '&:hover': {
                      borderColor: colors.accent,
                      boxShadow: `0 6px 18px ${alpha(colors.accent, 0.28)}`,
                    },
                    '&.Mui-focusVisible': {
                      outline: `2px solid ${theme.palette.primary.main}`,
                      outlineOffset: 2,
                    },
                  }}
                >
                  {compact ? (
                    <Typography
                      sx={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        lineHeight: 1.3,
                        color: labelColor,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {label}
                    </Typography>
                  ) : (
                    <>
                      <Typography
                        sx={{
                          fontSize: 13,
                          fontWeight: 600,
                          lineHeight: 1.35,
                          color: labelColor,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {label}
                      </Typography>

                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{ alignItems: 'center', justifyContent: 'space-between' }}
                      >
                        {option ? (
                          <Chip
                            size="small"
                            label={option.label}
                            color={option.color ?? 'default'}
                            variant={
                              option.color && option.color !== 'default' ? 'filled' : 'outlined'
                            }
                            sx={{ height: 20, fontSize: 11 }}
                          />
                        ) : (
                          <Box />
                        )}
                        <Typography
                          variant="caption"
                          sx={{ fontSize: 11, color: overdue ? 'error.main' : 'text.secondary' }}
                          noWrap
                        >
                          {due ? shortDate(due) : ''}
                          {progress > 0 ? ` · ${progress}%` : ''}
                        </Typography>
                      </Stack>
                    </>
                  )}
                </ButtonBase>

                <Box
                  className="dep-connector"
                  title="拖到另一个任务，建立依赖"
                  onPointerDown={beginLink(node.id)}
                  onPointerMove={moveLink}
                  onPointerUp={endLink}
                  onPointerCancel={() => setLink(null)}
                  sx={{
                    position: 'absolute',
                    right: -8,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    border: `2px solid ${theme.palette.primary.main}`,
                    bgcolor: 'background.paper',
                    cursor: 'crosshair',
                    opacity: link?.from === node.id ? 1 : 0,
                    transition: 'opacity .15s ease, transform .15s ease',
                    touchAction: 'none',
                    zIndex: 3,
                    '@media (hover: none)': { opacity: 0.55 },
                  }}
                />
              </Box>
            );
          })}
        </Box>
        </Box>
      </Box>

      <Divider />
      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ px: { xs: 2, sm: 3 }, py: 1.25, flexWrap: 'wrap', alignItems: 'center' }}
      >
        <Typography variant="caption" color="text.secondary">
          状态：
        </Typography>
        {statusOptions.map((option) => (
          <Chip
            key={option.id}
            size="small"
            label={option.label}
            color={option.color ?? 'default'}
            variant={option.color && option.color !== 'default' ? 'filled' : 'outlined'}
            sx={{ height: 20, fontSize: 11 }}
          />
        ))}
      </Stack>
    </Paper>
  );
}
