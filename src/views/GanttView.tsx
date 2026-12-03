import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent } from 'react';

import { FIELD_IDS } from '../domain/schema';
import { isTaskOverdue } from '../domain/completion';
import { taskColorOf } from '../domain/taskColor';
import type { FieldDef, Task, TaskId } from '../domain/types';
import type { SelectOption } from '../fieldTypes/choice';
import { stepStats } from '../fieldTypes/steps';
import { parseDateTime, shortDate, toDateTimeInput } from '../utils/format';
import { scheduleTask } from './ganttSchedule';
import { MobileGanttView } from './MobileGanttView';
import { colorForStatus, statusOptionsOf } from './status';

export type GanttScale = 'day' | 'week' | 'month';

interface GanttViewProps {
  tasks: Task[];
  fields: FieldDef[];
  labelOf(id: TaskId): string;
  onOpenTask(id: TaskId): void;
  onUpdateTask(taskId: TaskId, fieldId: string, value: unknown): void;
  onNotify(message: string): void;
  onReorderTasks(sourceId: TaskId, targetId: TaskId, position: 'before' | 'after'): void;
}

interface TimelineUnit {
  key: string;
  date: Date;
  label: string;
  startIndex: number;
  spanDays: number;
}

const DAY_MS = 86_400_000;
const ROW_HEIGHT = 52;
const BAR_HEIGHT = 26;
const LABEL_WIDTH = 200;
const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
const ORDER_MIME = 'application/x-tsklist-order';
const FADE_DAYS = 6;

type SpanUnit = 'day' | 'week' | 'month';

const SPAN_UNITS: Record<SpanUnit, { label: string; days: number }> = {
  day: { label: '天', days: 1 },
  week: { label: '周', days: 7 },
  month: { label: '月', days: 30 },
};

/** 时间颗粒度：每天占多少像素 */
const SCALES: Record<GanttScale, { pxPerDay: number; label: string }> = {
  day: { pxPerDay: 30, label: '天' },
  week: { pxPerDay: 10, label: '周' },
  month: { pxPerDay: 3.4, label: '月' },
};

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - day);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function diffDays(later: Date, earlier: Date): number {
  return Math.round((startOfDay(later).getTime() - startOfDay(earlier).getTime()) / DAY_MS);
}

/** 按颗粒度生成时间轴列；月视图会把最后一个月补满 */
function buildUnits(
  start: Date,
  minDays: number,
  scale: GanttScale,
): { units: TimelineUnit[]; totalDays: number } {
  if (scale === 'day') {
    const units = Array.from({ length: minDays }, (_, index) => {
      const date = addDays(start, index);
      return {
        key: `d${index}`,
        date,
        label: String(date.getDate()),
        startIndex: index,
        spanDays: 1,
      };
    });
    return { units, totalDays: minDays };
  }

  if (scale === 'week') {
    const count = Math.ceil(minDays / 7);
    const units = Array.from({ length: count }, (_, index) => {
      const date = addDays(start, index * 7);
      return {
        key: `w${index}`,
        date,
        label: shortDate(date),
        startIndex: index * 7,
        spanDays: 7,
      };
    });
    return { units, totalDays: count * 7 };
  }

  const units: TimelineUnit[] = [];
  let cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  let totalDays = 0;
  while (totalDays < minDays) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const spanDays = Math.round((next.getTime() - cursor.getTime()) / DAY_MS);
    units.push({
      key: `${cursor.getFullYear()}-${cursor.getMonth()}`,
      date: new Date(cursor),
      label: `${cursor.getFullYear()}年${cursor.getMonth() + 1}月`,
      startIndex: totalDays,
      spanDays,
    });
    totalDays += spanDays;
    cursor = next;
  }
  return { units, totalDays };
}

/**
 * 甘特图视图：只读 start / due 两个字段。
 * - 时间颗粒度：天 / 周 / 月
 * - 点时间条打开属性面板，拖条身移动整个任务，拖两端改开始/截止
 * - 未排期任务可拖进时间轴，默认 5 天，尊重已有的开始/截止时间
 */
function DesktopGanttView({
  tasks,
  fields,
  labelOf,
  onOpenTask,
  onUpdateTask,
  onNotify,
  onReorderTasks,
}: GanttViewProps) {
  const theme = useTheme();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [scale, setScale] = useState<GanttScale>('day');
  const [spanAmount, setSpanAmount] = useState('');
  const [spanUnit, setSpanUnit] = useState<SpanUnit>('day');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ rowId: string; dayIndex: number } | null>(null);
  const [orderHint, setOrderHint] = useState<{ targetId: string; after: boolean } | null>(null);
  const today = useMemo(() => startOfDay(new Date()), []);
  const basePxPerDay = SCALES[scale].pxPerDay;

  const statusOptions = useMemo(() => statusOptionsOf(fields), [fields]);
  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);

  const { scheduled, unscheduled } = useMemo(() => {
    const entries = tasks.map((task) => {
      const start = parseDateTime(task.values[FIELD_IDS.start]);
      const due = parseDateTime(task.values[FIELD_IDS.due]);
      return { task, start, due: due && start && due < start ? start : due };
    });
    return {
      // 只要有一端日期就画在时间轴上；缺失的一端用渐隐的开放端表示
      scheduled: entries.filter((entry) => entry.start || entry.due),
      unscheduled: entries.filter((entry) => !entry.start && !entry.due),
    };
  }, [tasks]);

  const spanDays = useMemo(() => {
    const amount = Number(spanAmount);
    if (!spanAmount || !Number.isFinite(amount) || amount < 1) return null;
    return Math.min(3650, Math.round(amount * SPAN_UNITS[spanUnit].days));
  }, [spanAmount, spanUnit]);

  const range = useMemo(() => {
    const dates = scheduled.flatMap((entry) =>
      [entry.start, entry.due].filter((date): date is Date => Boolean(date)),
    );
    const earliest = dates.length
      ? new Date(Math.min(...dates.map((date) => date.getTime())))
      : today;
    const latest = dates.length
      ? new Date(Math.max(...dates.map((date) => date.getTime())))
      : addDays(today, 13);
    if (spanDays) {
      const base = startOfDay(today);
      const start =
        scale === 'week'
          ? startOfWeek(base)
          : scale === 'month'
            ? new Date(base.getFullYear(), base.getMonth(), 1)
            : base;
      return { start, days: spanDays };
    }
    const paddedStart = startOfDay(
      addDays(new Date(Math.min(earliest.getTime(), today.getTime())), -7),
    );
    const paddedEnd = startOfDay(
      addDays(new Date(Math.max(latest.getTime(), addDays(today, 7).getTime())), 7),
    );
    const start =
      scale === 'week'
        ? startOfWeek(paddedStart)
        : scale === 'month'
          ? new Date(paddedStart.getFullYear(), paddedStart.getMonth(), 1)
          : paddedStart;
    return { start, days: Math.max(14, diffDays(paddedEnd, start) + 1) };
  }, [scheduled, today, scale, spanDays]);

  const availableWidth = Math.max(0, viewportWidth - LABEL_WIDTH);
  // 自动模式补足天数填满可视宽度；固定跨度则把整个跨度缩放到可视宽度
  const minDays =
    !spanDays && viewportWidth > 0 ? Math.ceil(availableWidth / basePxPerDay) : 0;
  const { units, totalDays } = useMemo(
    () => buildUnits(range.start, spanDays ? range.days : Math.max(range.days, minDays), scale),
    [range.start, range.days, minDays, scale, spanDays],
  );
  const pxPerDay =
    spanDays && availableWidth > 0
      ? Math.max(2, availableWidth / totalDays)
      : basePxPerDay;
  const timelineWidth = totalDays * pxPerDay;

  const months = useMemo(() => {
    const result: { key: string; label: string; days: number }[] = [];
    for (let index = 0; index < totalDays; index += 1) {
      const date = addDays(range.start, index);
      const key = `${date.getFullYear()}-${date.getMonth()}`;
      const last = result[result.length - 1];
      if (last?.key === key) last.days += 1;
      else result.push({ key, label: `${date.getFullYear()}年${date.getMonth() + 1}月`, days: 1 });
    }
    return result;
  }, [range.start, totalDays]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const todayIndex = diffDays(today, range.start);
    element.scrollLeft = Math.max(0, todayIndex * pxPerDay - element.clientWidth / 2);
  }, [range.start, today, pxPerDay]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const sync = () => setViewportWidth(element.clientWidth);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scheduled.length]);

  const todayIndex = diffDays(today, range.start);

  const scheduleFromDrop = (taskId: string, dropDay: Date) => {
    const task = taskById.get(taskId);
    if (!task) return;
    const result = scheduleTask(
      String(task.values[FIELD_IDS.start] ?? ''),
      String(task.values[FIELD_IDS.due] ?? ''),
      dropDay,
    );
    if (result.start) onUpdateTask(task.id, FIELD_IDS.start, toDateTimeInput(result.start));
    if (result.due) onUpdateTask(task.id, FIELD_IDS.due, toDateTimeInput(result.due));
    const rangeLabel = `${result.start ? shortDate(result.start) : '未设置开始'} – ${
      result.due ? shortDate(result.due) : '未设置截止'
    }`;
    onNotify(`已排期：${labelOf(task.id)} · ${rangeLabel}`);
  };

  const dropDayFromEvent = (event: ReactDragEvent<HTMLElement>): Date => {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.max(
      0,
      Math.min(totalDays - 1, Math.floor((event.clientX - rect.left) / pxPerDay)),
    );
    return startOfDay(addDays(range.start, index));
  };

  const handleDragOver = (event: ReactDragEvent<HTMLElement>, rowId: string) => {
    const isTaskDrag = Boolean(draggingId) || event.dataTransfer.types.includes('text/plain');
    if (!isTaskDrag) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    const dayIndex = Math.max(
      0,
      Math.min(totalDays - 1, Math.floor((event.clientX - rect.left) / pxPerDay)),
    );
    if (dropHint?.rowId !== rowId || dropHint?.dayIndex !== dayIndex) {
      setDropHint({ rowId, dayIndex });
    }
  };

  const handleDrop = (event: ReactDragEvent<HTMLElement>, rowId: string) => {
    event.preventDefault();
    const taskId = event.dataTransfer.getData('text/plain') || draggingId;
    const dropDay = dropDayFromEvent(event);
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientY > rect.top + rect.height / 2;
    setDropHint(null);
    setDraggingId(null);
    if (!taskId) return;
    if (dropDay) scheduleFromDrop(taskId, dropDay);
    // 任务落在哪一行，就把它插到那一行的上/下方
    if (rowId !== 'empty' && taskId !== rowId) {
      onReorderTasks(taskId, rowId, after ? 'after' : 'before');
    }
  };

  const dropHandlers = (rowId: string) => ({
    onDragOver: (event: ReactDragEvent<HTMLElement>) => handleDragOver(event, rowId),
    onDragLeave: () => {
      setDropHint((previous) => (previous?.rowId === rowId ? null : previous));
    },
    onDrop: (event: ReactDragEvent<HTMLElement>) => handleDrop(event, rowId),
  });

  const orderHandlers = (targetId: string) => ({
    onDragOver: (event: ReactDragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes(ORDER_MIME)) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height / 2;
      if (orderHint?.targetId !== targetId || orderHint.after !== after) {
        setOrderHint({ targetId, after });
      }
    },
    onDragLeave: () => setOrderHint((previous) => (previous?.targetId === targetId ? null : previous)),
    onDrop: (event: ReactDragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes(ORDER_MIME)) return;
      event.preventDefault();
      event.stopPropagation();
      const sourceId = event.dataTransfer.getData(ORDER_MIME);
      const after = orderHint?.targetId === targetId ? orderHint.after : false;
      setOrderHint(null);
      if (sourceId && sourceId !== targetId) {
        onReorderTasks(sourceId, targetId, after ? 'after' : 'before');
      }
    },
  });

  const grip = (taskId: string) => (
    <Box
      data-order-handle
      draggable
      title="拖动调整顺序"
      onDragStart={(event) => {
        event.stopPropagation();
        event.dataTransfer.setData(ORDER_MIME, taskId);
        event.dataTransfer.effectAllowed = 'move';
      }}
      onDragEnd={() => setOrderHint(null)}
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        color: 'text.disabled',
        cursor: 'grab',
        '&:hover': { color: 'text.secondary' },
        '@media (hover: none)': { color: 'text.secondary' },
      }}
    >
      <DragIndicatorIcon sx={{ fontSize: 16 }} />
    </Box>
  );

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
        direction="row"
        spacing={1}
        useFlexGap
        sx={{
          px: { xs: 2, sm: 3 },
          py: 1.5,
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
        }}
      >
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
          <Typography variant="h6">甘特图</Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={scale}
            aria-label="时间颗粒度"
            onChange={(_, value: GanttScale | null) => {
              if (value) setScale(value);
            }}
          >
            {(Object.keys(SCALES) as GanttScale[]).map((key) => (
              <ToggleButton
                key={key}
                value={key}
                sx={{ px: 1.25, py: 0.25, fontSize: 12, lineHeight: 1.6 }}
              >
                {SCALES[key].label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField
            size="small"
            label="跨度"
            placeholder="自动"
            value={spanAmount}
            onChange={(event) => setSpanAmount(event.target.value.replace(/[^\d]/g, '').slice(0, 4))}
            onBlur={() => {
              if (spanAmount && Number(spanAmount) < 1) setSpanAmount('');
            }}
            slotProps={{ htmlInput: { inputMode: 'numeric', 'aria-label': '显示跨度' } }}
            sx={{ width: 92 }}
          />
          <TextField
            select
            size="small"
            label="单位"
            value={spanUnit}
            onChange={(event) => setSpanUnit(event.target.value as SpanUnit)}
            sx={{ width: 82 }}
          >
            {(Object.keys(SPAN_UNITS) as SpanUnit[]).map((unit) => (
              <MenuItem key={unit} value={unit}>
                {SPAN_UNITS[unit].label}
              </MenuItem>
            ))}
          </TextField>
          {spanAmount && (
            <Button size="small" onClick={() => setSpanAmount('')}>
              自动
            </Button>
          )}
        </Stack>
      </Stack>
      <Divider />

      <Box
        ref={scrollRef}
        sx={{
          overflowX: 'auto',
          overflowY: 'hidden',
          maxWidth: '100%',
          overscrollBehaviorX: 'contain',
        }}
      >
        <Box sx={{ minWidth: LABEL_WIDTH + timelineWidth }}>
          {/* 表头 */}
          <Box
            sx={{
              display: 'flex',
              position: 'sticky',
              top: 0,
              zIndex: 3,
              bgcolor: 'md.surfaceContainerLow',
              borderBottom: 1,
              borderColor: 'divider',
            }}
          >
            <Box
              sx={{
                width: LABEL_WIDTH,
                flexShrink: 0,
                position: 'sticky',
                left: 0,
                zIndex: 4,
                bgcolor: 'md.surfaceContainerLow',
                borderRight: 1,
                borderColor: 'divider',
                display: 'flex',
                alignItems: 'flex-end',
                px: 2,
                py: 1,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                任务
              </Typography>
            </Box>
            <Box>
              {scale !== 'month' && (
                <Box sx={{ display: 'flex', height: 24 }}>
                  {months.map((month) => (
                    <Box
                      key={month.key}
                      sx={{
                        width: month.days * pxPerDay,
                        flexShrink: 0,
                        px: 1,
                        borderRight: 1,
                        borderColor: 'divider',
                        display: 'flex',
                        alignItems: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: 600 }} noWrap>
                        {month.days * pxPerDay >= 72
                          ? month.label
                          : month.label.replace(/^\d{4}年/, '')}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              )}
              <Box sx={{ display: 'flex', height: 30 }}>
                {units.map((unit) => {
                  const isToday =
                    todayIndex >= unit.startIndex && todayIndex < unit.startIndex + unit.spanDays;
                  const isWeekend =
                    scale === 'day' && (unit.date.getDay() === 0 || unit.date.getDay() === 6);
                  return (
                    <Box
                      key={unit.key}
                      sx={{
                        width: unit.spanDays * pxPerDay,
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRight: 1,
                        borderColor: 'divider',
                        overflow: 'hidden',
                        bgcolor: isToday
                          ? alpha(theme.palette.primary.main, 0.16)
                          : isWeekend
                            ? alpha(theme.palette.text.primary, 0.04)
                            : 'transparent',
                      }}
                    >
                      {scale === 'day' ? (
                        <Box sx={{ textAlign: 'center' }}>
                          <Typography
                            variant="caption"
                            component="p"
                            sx={{
                              fontSize: 11,
                              lineHeight: '16px',
                              fontWeight: isToday ? 700 : 400,
                              color: isToday ? 'primary.main' : 'text.secondary',
                            }}
                          >
                            {unit.label}
                          </Typography>
                          <Typography
                            variant="caption"
                            component="p"
                            sx={{ fontSize: 9, lineHeight: '12px', color: 'text.disabled' }}
                          >
                            {WEEKDAY[unit.date.getDay()]}
                          </Typography>
                        </Box>
                      ) : (
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{
                            fontSize: 11,
                            px: 0.5,
                            fontWeight: isToday ? 700 : 400,
                            color: isToday ? 'primary.main' : 'text.secondary',
                          }}
                        >
                          {unit.label}
                        </Typography>
                      )}
                    </Box>
                  );
                })}
              </Box>
            </Box>
          </Box>

          {/* 已排期任务 */}
          {scheduled.map(({ task, start, due }) => {
            const progress = stepStats(task.values[FIELD_IDS.steps]).percent;
            const label = labelOf(task.id);
            const option = statusOptions.find((item) => item.id === task.values[FIELD_IDS.status]);
            const labelColor = taskColorOf(task, fields);
            const overdue = isTaskOverdue(task, fields);
            const dateLabel =
              start && due
                ? `${shortDate(start)} – ${shortDate(due)}`
                : start
                  ? `${shortDate(start)} – 未设置截止`
                  : `未设置开始 – ${shortDate(due!)}`;

            return (
              <Box
                key={task.id}
                {...orderHandlers(task.id)}
                sx={{
                  display: 'flex',
                  borderBottom: 1,
                  borderBottomColor:
                    orderHint?.targetId === task.id && orderHint.after ? 'primary.main' : 'divider',
                  borderTop: orderHint?.targetId === task.id && !orderHint.after ? 1 : 0,
                  borderTopColor:
                    orderHint?.targetId === task.id && !orderHint.after ? 'primary.main' : 'divider',
                  '&:last-of-type': { borderBottom: 0 },
                }}
              >
                <Box
                  sx={{
                    width: LABEL_WIDTH,
                    flexShrink: 0,
                    position: 'sticky',
                    left: 0,
                    zIndex: 2,
                    bgcolor: 'md.surfaceContainerLow',
                    borderRight: 1,
                    borderColor: 'divider',
                    px: 1.5,
                    py: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    minWidth: 0,
                  }}
                >
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', minWidth: 0 }}>
                    {grip(task.id)}
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" noWrap sx={{ fontWeight: 500, color: labelColor }}>
                        {label}
                      </Typography>
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{ color: overdue ? 'error.main' : 'text.secondary' }}
                      >
                        {dateLabel}
                      </Typography>
                    </Box>
                  </Stack>
                </Box>

                <Box
                  {...dropHandlers(task.id)}
                  sx={{
                    position: 'relative',
                    width: timelineWidth,
                    height: ROW_HEIGHT,
                    flexShrink: 0,
                  }}
                >
                  {units.map((unit) => {
                    const weekend =
                      scale === 'day' && (unit.date.getDay() === 0 || unit.date.getDay() === 6);
                    const todayCell =
                      todayIndex >= unit.startIndex && todayIndex < unit.startIndex + unit.spanDays;
                    return (
                      <Box
                        key={unit.key}
                        sx={{
                          position: 'absolute',
                          left: unit.startIndex * pxPerDay,
                          top: 0,
                          bottom: 0,
                          width: unit.spanDays * pxPerDay,
                          borderRight: 1,
                          borderColor: 'divider',
                          bgcolor: todayCell
                            ? alpha(theme.palette.primary.main, 0.06)
                            : weekend
                              ? alpha(theme.palette.text.primary, 0.04)
                              : 'transparent',
                        }}
                      />
                    );
                  })}
                  <Box
                    sx={{
                      position: 'absolute',
                      left: (todayIndex + 0.5) * pxPerDay,
                      top: 0,
                      bottom: 0,
                      borderLeft: '2px dashed',
                      borderColor: 'error.main',
                      opacity: 0.7,
                    }}
                  />
                  {dropHint?.rowId === task.id && (
                    <Box
                      sx={{
                        position: 'absolute',
                        left: dropHint.dayIndex * pxPerDay,
                        top: 0,
                        bottom: 0,
                        width: 2,
                        bgcolor: 'primary.main',
                        borderRadius: 1,
                      }}
                    />
                  )}
                  <GanttBar
                    task={task}
                    start={start}
                    due={due}
                    rangeStart={range.start}
                    totalDays={totalDays}
                    pxPerDay={pxPerDay}
                    label={label}
                    option={option}
                    progress={progress}
                    onOpenTask={onOpenTask}
                    onUpdateTask={onUpdateTask}
                  />
                </Box>
              </Box>
            );
          })}

          {scheduled.length === 0 && (
            <Box sx={{ display: 'flex', borderBottom: 1, borderColor: 'divider' }}>
              <Box
                sx={{
                  width: LABEL_WIDTH,
                  flexShrink: 0,
                  px: 2,
                  py: 3,
                  borderRight: 1,
                  borderColor: 'divider',
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  暂无排期任务
                </Typography>
              </Box>
              <Box {...dropHandlers('empty')} sx={{ flex: 1, minWidth: 240, p: 2 }}>
                <Box
                  sx={{
                    border: '1px dashed',
                    borderColor: 'divider',
                    borderRadius: '12px',
                    py: 3,
                    textAlign: 'center',
                  }}
                >
                  <Typography variant="caption" color="text.secondary">
                    把未排期任务拖到这里
                  </Typography>
                </Box>
              </Box>
            </Box>
          )}
        </Box>
      </Box>

      {unscheduled.length > 0 && (
        <Box>
          <Box sx={{ px: { xs: 2, sm: 3 }, py: 1.25, bgcolor: 'md.surfaceContainer' }}>
            <Typography variant="caption" color="text.secondary">
              未排期 · 拖到上方时间轴：只记录落点一侧的日期，缺失的一侧会淡出提示
            </Typography>
          </Box>
          {unscheduled.map(({ task }) => {
            const label = labelOf(task.id);
            const dragging = draggingId === task.id;
            const labelColor = taskColorOf(task, fields);
            return (
              <ButtonBase
                key={task.id}
                draggable
                {...orderHandlers(task.id)}
                aria-label={`打开任务 ${label}`}
                onClick={() => onOpenTask(task.id)}
                onDragStart={(event) => {
                  if ((event.target as HTMLElement).closest('[data-order-handle]')) return;
                  event.dataTransfer.setData('text/plain', task.id);
                  event.dataTransfer.effectAllowed = 'move';
                  setDraggingId(task.id);
                }}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDropHint(null);
                }}
                sx={{
                  display: 'flex',
                  width: '100%',
                  gap: 2,
                  px: { xs: 2, sm: 3 },
                  py: 1.5,
                  textAlign: 'left',
                  cursor: 'grab',
                  borderTop: orderHint?.targetId === task.id && !orderHint.after ? 2 : 1,
                  borderTopColor:
                    orderHint?.targetId === task.id && !orderHint.after ? 'primary.main' : 'divider',
                  borderBottom:
                    orderHint?.targetId === task.id && orderHint.after ? 2 : 0,
                  borderBottomColor:
                    orderHint?.targetId === task.id && orderHint.after ? 'primary.main' : 'divider',
                  opacity: dragging ? 0.5 : 1,
                  '&:hover': { bgcolor: 'action.hover' },
                }}
              >
                {grip(task.id)}
                <Typography
                  variant="body2"
                  noWrap
                  sx={{
                    width: { xs: 120, sm: 170 },
                    flexShrink: 0,
                    fontWeight: 500,
                    color: labelColor,
                  }}
                >
                  {label}
                </Typography>
                <Box
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    border: '1px dashed',
                    borderColor: dragging ? 'primary.main' : 'divider',
                    borderRadius: '999px',
                    px: 2,
                  }}
                >
                  <Typography
                    variant="caption"
                    color={dragging ? 'primary' : 'text.secondary'}
                    noWrap
                  >
                    {dragging ? '拖到时间轴…' : '未设置时间范围 · 可拖入时间轴'}
                  </Typography>
                </Box>
              </ButtonBase>
            );
          })}
        </Box>
      )}

      {tasks.length === 0 && (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            还没有任务。
          </Typography>
        </Box>
      )}
    </Paper>
  );
}

interface GanttBarProps {
  task: Task;
  start: Date | null;
  due: Date | null;
  rangeStart: Date;
  totalDays: number;
  pxPerDay: number;
  label: string;
  option?: SelectOption;
  progress: number;
  onOpenTask(id: TaskId): void;
  onUpdateTask(taskId: TaskId, fieldId: string, value: unknown): void;
}

/**
 * 时间条：
 * - 两端都有日期：拖动条身整体移动，拖两端改开始/截止
 * - 只有一端：拖动条身移动这一端，缺失的一端用渐变淡出，表示日期未设置
 * - 点击打开属性面板
 */
function GanttBar({
  task,
  start,
  due,
  rangeStart,
  totalDays,
  pxPerDay,
  label,
  option,
  progress,
  onOpenTask,
  onUpdateTask,
}: GanttBarProps) {
  const theme = useTheme();
  const colors = colorForStatus(theme, option?.color);
  const [resize, setResize] = useState<{
    edge: 'start' | 'end';
    originX: number;
    delta: number;
  } | null>(null);
  const [move, setMove] = useState<{ originX: number; delta: number } | null>(null);
  const movedRef = useRef(false);

  const hasStart = Boolean(start);
  const hasDue = Boolean(due);
  const baseSpan = hasStart && hasDue ? Math.max(1, diffDays(due!, start!)) : 1;

  const resizeStart =
    resize?.edge === 'start' && hasStart && hasDue
      ? addDays(start!, Math.min(resize.delta, baseSpan))
      : start;
  const resizeDue =
    resize?.edge === 'end' && hasStart && hasDue
      ? addDays(due!, Math.max(resize.delta, -baseSpan))
      : due;

  const shift = move?.delta ?? 0;
  const previewStart = resizeStart ? addDays(resizeStart, shift) : null;
  const previewDue = resizeDue ? addDays(resizeDue, shift) : null;

  let leftDays = 0;
  let widthDays = 1;
  let fade: 'left' | 'right' | null = null;
  if (previewStart && previewDue) {
    leftDays = diffDays(previewStart, rangeStart);
    widthDays = Math.max(1, diffDays(previewDue, previewStart) + 1);
    if (leftDays < 0) {
      widthDays = Math.max(1, widthDays + leftDays);
      leftDays = 0;
    }
    if (leftDays + widthDays > totalDays) {
      widthDays = Math.max(1, totalDays - leftDays);
    }
  } else if (previewStart) {
    leftDays = Math.max(0, diffDays(previewStart, rangeStart));
    const room = Math.max(1, totalDays - leftDays);
    widthDays = Math.max(1, Math.min(FADE_DAYS, room));
    fade = 'right';
  } else if (previewDue) {
    const dueIndex = diffDays(previewDue, rangeStart);
    widthDays = Math.max(1, Math.min(FADE_DAYS, Math.max(1, dueIndex + 1)));
    leftDays = Math.max(0, dueIndex - widthDays + 1);
    fade = 'left';
  } else {
    return null;
  }

  const rawWidth = widthDays * pxPerDay;
  const width = Math.max(8, fade ? rawWidth : rawWidth - 4);
  const maxLeft = Math.max(0, totalDays * pxPerDay - width);
  const left = Math.min(Math.max(0, leftDays * pxPerDay + 2), maxLeft);
  const showHandles = Boolean(previewStart && previewDue) && width >= 40;
  const solid = colors.bg;
  const background =
    fade === 'left'
      ? `linear-gradient(90deg, ${alpha(solid, 0)} 0%, ${alpha(solid, 0.35)} 45%, ${solid} 100%)`
      : fade === 'right'
        ? `linear-gradient(90deg, ${solid} 0%, ${alpha(solid, 0.35)} 55%, ${alpha(solid, 0)} 100%)`
        : solid;
  const rangeLabel = `${previewStart ? shortDate(previewStart) : '未设置开始'} – ${
    previewDue ? shortDate(previewDue) : '未设置截止'
  }`;

  const beginResize = (edge: 'start' | 'end') => (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / 老浏览器没有 pointer capture
    }
    setResize({ edge, originX: event.clientX, delta: 0 });
  };

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resize) return;
    event.stopPropagation();
    setResize({ ...resize, delta: Math.round((event.clientX - resize.originX) / pxPerDay) });
  };

  const finishResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!resize) return;
    event.stopPropagation();
    if (resize.delta !== 0) {
      if (resize.edge === 'start' && previewStart) {
        onUpdateTask(task.id, FIELD_IDS.start, toDateTimeInput(previewStart));
      }
      if (resize.edge === 'end' && previewDue) {
        onUpdateTask(task.id, FIELD_IDS.due, toDateTimeInput(previewDue));
      }
    }
    setResize(null);
  };

  const beginMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    movedRef.current = false;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // jsdom / 老浏览器没有 pointer capture
    }
    setMove({ originX: event.clientX, delta: 0 });
  };

  const moveMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (!move) return;
    const delta = Math.round((event.clientX - move.originX) / pxPerDay);
    if (delta !== 0) movedRef.current = true;
    setMove({ ...move, delta });
  };

  const finishMove = () => {
    if (move && move.delta !== 0) {
      if (previewStart) onUpdateTask(task.id, FIELD_IDS.start, toDateTimeInput(previewStart));
      if (previewDue) onUpdateTask(task.id, FIELD_IDS.due, toDateTimeInput(previewDue));
    }
    setMove(null);
  };

  const handle = (edge: 'start' | 'end') => (
    <Box
      className="gantt-handle"
      title={`拖动调整${edge === 'start' ? '开始' : '结束'}时间`}
      onPointerDown={beginResize(edge)}
      onPointerMove={moveResize}
      onPointerUp={finishResize}
      onPointerCancel={() => setResize(null)}
      sx={{
        position: 'absolute',
        top: -4,
        bottom: -4,
        width: 12,
        zIndex: 2,
        [edge === 'start' ? 'left' : 'right']: -5,
        display: showHandles ? 'flex' : 'none',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'ew-resize',
        touchAction: 'none',
        opacity: resize ? 1 : 0,
        transition: 'opacity .12s ease',
        '&:hover': { opacity: 1 },
        '@media (hover: none)': { opacity: showHandles ? 0.65 : 0 },
        '&::after': {
          content: '""',
          width: 3,
          height: 16,
          borderRadius: 2,
          bgcolor: alpha(colors.fg, 0.6),
        },
      }}
    />
  );

  return (
    <Box
      sx={{
        position: 'absolute',
        left,
        top: (ROW_HEIGHT - BAR_HEIGHT) / 2,
        width,
        height: BAR_HEIGHT,
        '&:hover .gantt-handle': { opacity: 1 },
      }}
    >
      <Tooltip title={`${label} · ${rangeLabel}`}>
        <ButtonBase
          aria-label={`打开任务 ${label}`}
          onPointerDown={beginMove}
          onPointerMove={moveMove}
          onPointerUp={finishMove}
          onPointerCancel={() => setMove(null)}
          onClick={() => {
            if (!movedRef.current) onOpenTask(task.id);
          }}
          sx={{
            width: '100%',
            height: '100%',
            borderRadius: '8px',
            bgcolor: fade ? 'transparent' : colors.bg,
            background,
            color: colors.fg,
            overflow: 'hidden',
            justifyContent: fade === 'left' ? 'flex-end' : 'flex-start',
            cursor: move ? 'grabbing' : 'grab',
            touchAction: 'none',
            '&:hover': { filter: 'brightness(1.06)' },
            '&.Mui-focusVisible': {
              outline: `2px solid ${theme.palette.primary.main}`,
              outlineOffset: 2,
            },
          }}
        >
          <Typography
            variant="caption"
            noWrap
            sx={{ position: 'relative', px: 1, fontSize: 11, fontWeight: 600, color: 'inherit' }}
          >
            {progress > 0 ? `${progress}%` : ''}
          </Typography>
        </ButtonBase>
      </Tooltip>
      {previewStart && previewDue && (
        <>
          {handle('start')}
          {handle('end')}
        </>
      )}
    </Box>
  );
}

/** 移动端改用月历 / 周时间轴 / 日时间轴，避免横向滚动时间线 */
export function GanttView(props: GanttViewProps) {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  if (isMobile) {
    return (
      <MobileGanttView
        tasks={props.tasks}
        fields={props.fields}
        labelOf={props.labelOf}
        onOpenTask={props.onOpenTask}
      />
    );
  }
  return <DesktopGanttView {...props} />;
}
