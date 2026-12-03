import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { alpha, useTheme } from '@mui/material/styles';
import { useMemo, useState } from 'react';

import { FIELD_IDS } from '../domain/schema';
import { taskColorOf } from '../domain/taskColor';
import type { FieldDef, Task, TaskId } from '../domain/types';
import { parseDateTime, shortDate } from '../utils/format';
import { colorForStatus, statusOptionsOf } from './status';

type MobileScale = 'day' | 'week' | 'month';

interface MobileGanttViewProps {
  tasks: Task[];
  fields: FieldDef[];
  labelOf(id: TaskId): string;
  onOpenTask(id: TaskId): void;
}

interface TaskEntry {
  task: Task;
  start: Date | null;
  due: Date | null;
}

interface Segment {
  entry: TaskEntry;
  startMin: number;
  endMin: number;
  openStart: boolean;
  openEnd: boolean;
}

const WEEKDAY = ['一', '二', '三', '四', '五', '六', '日'];
const MONTH_WEEKS = 6;
const WEEK_HOUR_HEIGHT = 30;
const DAY_HOUR_HEIGHT = 42;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function startOfWeek(date: Date): Date {
  const day = (date.getDay() + 6) % 7;
  return addDays(startOfDay(date), -day);
}

function sameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime();
}

function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

function diffDays(later: Date, earlier: Date): number {
  return Math.round((startOfDay(later).getTime() - startOfDay(earlier).getTime()) / 86_400_000);
}

function entriesOf(tasks: Task[]): TaskEntry[] {
  return tasks.map((task) => {
    const start = parseDateTime(task.values[FIELD_IDS.start]);
    const due = parseDateTime(task.values[FIELD_IDS.due]);
    return {
      task,
      start,
      due: start && due && due < start ? start : due,
    };
  });
}

/** 周/日视图：任务在当天占用的时间段（缺失一侧为开放端） */
function segmentOnDay(entry: TaskEntry, day: Date): Segment | null {
  const dayStart = startOfDay(day);
  const nextDay = addDays(dayStart, 1);
  if (!entry.start && !entry.due) return null;

  if (entry.start && entry.due) {
    if (entry.due < dayStart || entry.start >= nextDay) return null;
  } else if (entry.start) {
    if (!sameDay(entry.start, day)) return null;
  } else if (entry.due) {
    if (!sameDay(entry.due, day)) return null;
  }

  const startMin =
    entry.start && sameDay(entry.start, day) ? minutesOfDay(entry.start) : 0;
  let endMin = entry.due && sameDay(entry.due, day) ? minutesOfDay(entry.due) : 1440;
  if (endMin <= startMin) endMin = Math.min(1440, startMin + 30);
  return {
    entry,
    startMin,
    endMin,
    openStart: !entry.start,
    openEnd: !entry.due,
  };
}

/** 同一列里重叠的事件分到不同 lane，避免完全盖住 */
function withLanes(segments: Segment[]): { segment: Segment; lane: number; lanes: number }[] {
  const laneEnds: number[] = [];
  const placed = segments.map((segment) => {
    let lane = laneEnds.findIndex((end) => end <= segment.startMin);
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(segment.endMin);
    } else {
      laneEnds[lane] = segment.endMin;
    }
    return { segment, lane };
  });
  return placed.map((item) => ({ ...item, lanes: laneEnds.length }));
}

function monthLabel(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

function weekLabel(start: Date): string {
  const end = addDays(start, 6);
  return `${shortDate(start)} – ${shortDate(end)}`;
}

function dayLabel(date: Date): string {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 周${
    WEEKDAY[(date.getDay() + 6) % 7]
  }`;
}

/**
 * 移动端甘特图：用月历 / 周时间轴 / 日时间轴替代横向滚动的时间线。
 * 点击任意任务块打开属性面板；没有日期的任务放在最下面的"未排期"列表。
 */
export function MobileGanttView({ tasks, fields, labelOf, onOpenTask }: MobileGanttViewProps) {
  const theme = useTheme();
  const today = useMemo(() => startOfDay(new Date()), []);
  const [scale, setScale] = useState<MobileScale>('month');
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));

  const entries = useMemo(() => entriesOf(tasks), [tasks]);
  const statusOptions = useMemo(() => statusOptionsOf(fields), [fields]);
  const dated = useMemo(() => entries.filter((entry) => entry.start || entry.due), [entries]);
  const undated = useMemo(() => entries.filter((entry) => !entry.start && !entry.due), [entries]);

  const colorOf = (entry: TaskEntry) => {
    const option = statusOptions.find((item) => item.id === entry.task.values[FIELD_IDS.status]);
    const colors = colorForStatus(theme, option?.color);
    return { ...colors, label: taskColorOf(entry.task, fields) };
  };

  const shift = (direction: number) => {
    setCursor((previous) => {
      if (scale === 'month') {
        return new Date(previous.getFullYear(), previous.getMonth() + direction, 1);
      }
      return addDays(previous, direction * (scale === 'week' ? 7 : 1));
    });
  };

  const title =
    scale === 'month'
      ? monthLabel(cursor)
      : scale === 'week'
        ? weekLabel(startOfWeek(cursor))
        : dayLabel(cursor);

  const renderMonth = () => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const gridStart = startOfWeek(first);
    const weeks = Array.from({ length: MONTH_WEEKS }, (_, weekIndex) =>
      Array.from({ length: 7 }, (_, dayIndex) => addDays(gridStart, weekIndex * 7 + dayIndex)),
    );

    return (
      <Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
          {WEEKDAY.map((label) => (
            <Box key={label} sx={{ py: 0.75, textAlign: 'center' }}>
              <Typography variant="caption" color="text.secondary">
                {label}
              </Typography>
            </Box>
          ))}
        </Box>
        {weeks.map((week, weekIndex) => {
          const weekStart = week[0];
          const weekEnd = addDays(weekStart, 6);
          const candidates: { entry: TaskEntry; startIndex: number; endIndex: number }[] = [];

          for (const entry of dated) {
            if (entry.start && entry.due) {
              const start = startOfDay(entry.start);
              const due = startOfDay(entry.due);
              if (due < weekStart || start > weekEnd) continue;
              const startIndex = Math.max(0, diffDays(start, weekStart));
              const endIndex = Math.min(6, diffDays(due, weekStart));
              if (endIndex >= startIndex) candidates.push({ entry, startIndex, endIndex });
            } else if (entry.start) {
              const start = startOfDay(entry.start);
              if (start < weekStart || start > weekEnd) continue;
              const index = diffDays(start, weekStart);
              candidates.push({ entry, startIndex: index, endIndex: index });
            } else if (entry.due) {
              const due = startOfDay(entry.due);
              if (due < weekStart || due > weekEnd) continue;
              const index = diffDays(due, weekStart);
              candidates.push({ entry, startIndex: index, endIndex: index });
            }
          }

          candidates.sort((a, b) => a.startIndex - b.startIndex || a.endIndex - b.endIndex);
          const laneEnds: number[] = [];
          const bars = candidates.map((candidate) => {
            let lane = laneEnds.findIndex((end) => end < candidate.startIndex);
            if (lane < 0) {
              lane = laneEnds.length;
              laneEnds.push(candidate.endIndex);
            } else {
              laneEnds[lane] = candidate.endIndex;
            }
            return { ...candidate, lane };
          });
          const laneCount = laneEnds.length;
          const rowHeight = Math.max(94, 30 + laneCount * 20 + 6);

          return (
            <Box
              key={`week-${weekIndex}`}
              sx={{ position: 'relative', borderTop: 1, borderColor: 'divider' }}
            >
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)' }}>
                {week.map((day, dayIndex) => {
                  const inMonth = day.getMonth() === cursor.getMonth();
                  const isToday = sameDay(day, today);
                  return (
                    <Box
                      key={day.toISOString()}
                      sx={{
                        minHeight: rowHeight,
                        minWidth: 0,
                        overflow: 'hidden',
                        borderRight: dayIndex < 6 ? 1 : 0,
                        borderColor: 'divider',
                        p: 0.5,
                        bgcolor: isToday
                          ? alpha(theme.palette.primary.main, 0.1)
                          : inMonth
                            ? 'transparent'
                            : alpha(theme.palette.text.primary, 0.03),
                      }}
                    >
                      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <Box
                          sx={{
                            minWidth: 20,
                            height: 20,
                            px: 0.5,
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            bgcolor: isToday ? 'primary.main' : 'transparent',
                            color: isToday
                              ? 'primary.contrastText'
                              : inMonth
                                ? 'text.primary'
                                : 'text.disabled',
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{ fontSize: 11, fontWeight: isToday ? 700 : 400 }}
                          >
                            {day.getDate()}
                          </Typography>
                        </Box>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
              <Box
                sx={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: 30,
                  pointerEvents: 'none',
                }}
              >
                {bars.map((bar) => {
                  const colors = colorOf(bar.entry);
                  return (
                    <Box
                      key={`${bar.entry.task.id}-${bar.startIndex}-${bar.endIndex}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`打开任务 ${labelOf(bar.entry.task.id)}`}
                      onClick={() => onOpenTask(bar.entry.task.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          onOpenTask(bar.entry.task.id);
                        }
                      }}
                      sx={{
                        position: 'absolute',
                        left: `calc(${(bar.startIndex / 7) * 100}% + 1px)`,
                        width: `calc(${((bar.endIndex - bar.startIndex + 1) / 7) * 100}% - 2px)`,
                        top: bar.lane * 20,
                        height: 18,
                        px: 0.5,
                        borderRadius: '4px',
                        bgcolor: alpha(colors.bg, 0.9),
                        color: colors.fg,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        pointerEvents: 'auto',
                      }}
                    >
                      <Typography
                        variant="caption"
                        noWrap
                        sx={{ display: 'block', fontSize: 10, lineHeight: '18px', fontWeight: 600 }}
                      >
                        {bar.entry.start ? '' : '← '}
                        {labelOf(bar.entry.task.id)}
                        {bar.entry.due ? '' : ' →'}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          );
        })}
      </Box>
    );
  };

  const renderTimeAxis = (days: Date[], hourHeight: number, compact: boolean) => {
    const gridHeight = 24 * hourHeight;
    const gutter = compact ? 30 : 42;
    return (
      <Box>
        <Box sx={{ display: 'flex', borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ width: gutter, flexShrink: 0 }} />
          {days.map((day) => {
            const isToday = sameDay(day, today);
            return (
              <Box
                key={day.toISOString()}
                sx={{
                  flex: 1,
                  minWidth: 0,
                  textAlign: 'center',
                  py: 0.5,
                  bgcolor: isToday ? alpha(theme.palette.primary.main, 0.12) : 'transparent',
                }}
              >
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: 10 }}>
                  周{WEEKDAY[(day.getDay() + 6) % 7]}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: isToday ? 700 : 500, color: isToday ? 'primary.main' : 'text.primary' }}
                >
                  {day.getDate()}
                </Typography>
              </Box>
            );
          })}
        </Box>
        <Box sx={{ display: 'flex', position: 'relative', height: gridHeight }}>
          <Box sx={{ width: gutter, flexShrink: 0, position: 'relative' }}>
            {Array.from({ length: 24 }, (_, hour) => hour).map((hour) =>
              hour % (compact ? 3 : 2) === 0 ? (
                <Typography
                  key={hour}
                  variant="caption"
                  sx={{
                    position: 'absolute',
                    top: hour === 0 ? 0 : hour * hourHeight - 7,
                    right: 4,
                    fontSize: 9,
                    color: 'text.disabled',
                  }}
                >
                  {String(hour).padStart(2, '0')}:00
                </Typography>
              ) : null,
            )}
          </Box>
          <Box sx={{ flex: 1, display: 'flex', position: 'relative', minWidth: 0 }}>
            {Array.from({ length: 23 }, (_, index) => index + 1).map((hour) => (
              <Box
                key={hour}
                sx={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: hour * hourHeight,
                  borderTop: 1,
                  borderColor: 'divider',
                  opacity: 0.55,
                  pointerEvents: 'none',
                }}
              />
            ))}
            {days.map((day) => {
              const isToday = sameDay(day, today);
              const segments = withLanes(
                dated
                  .map((entry) => segmentOnDay(entry, day))
                  .filter((segment): segment is Segment => Boolean(segment))
                  .sort((a, b) => a.startMin - b.startMin),
              );
              return (
                <Box
                  key={day.toISOString()}
                  sx={{
                    flex: 1,
                    minWidth: 0,
                    position: 'relative',
                    borderLeft: 1,
                    borderColor: 'divider',
                    bgcolor: isToday ? alpha(theme.palette.primary.main, 0.05) : 'transparent',
                  }}
                >
                  {segments.map(({ segment, lane, lanes }) => {
                    const colors = colorOf(segment.entry);
                    const top = (segment.startMin / 1440) * gridHeight;
                    const height = Math.max(
                      compact ? 12 : 20,
                      ((segment.endMin - segment.startMin) / 1440) * gridHeight,
                    );
                    const width = 100 / lanes;
                    const background =
                      segment.openStart && segment.openEnd
                        ? alpha(colors.bg, 0.5)
                        : segment.openStart
                          ? `linear-gradient(180deg, ${alpha(colors.bg, 0.1)} 0%, ${alpha(colors.bg, 0.9)} 100%)`
                          : segment.openEnd
                            ? `linear-gradient(180deg, ${alpha(colors.bg, 0.9)} 0%, ${alpha(colors.bg, 0.1)} 100%)`
                            : alpha(colors.bg, 0.9);
                    return (
                      <Box
                        key={`${segment.entry.task.id}-${day.toISOString()}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`打开任务 ${labelOf(segment.entry.task.id)}`}
                        onClick={() => onOpenTask(segment.entry.task.id)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            onOpenTask(segment.entry.task.id);
                          }
                        }}
                        sx={{
                          position: 'absolute',
                          top,
                          height,
                          left: `calc(${lane * width}% + 1px)`,
                          width: `calc(${width}% - 2px)`,
                          borderRadius: '4px',
                          background,
                          color: colors.fg,
                          border: 1,
                          borderColor: alpha(colors.fg, 0.18),
                          overflow: 'hidden',
                          cursor: 'pointer',
                          px: 0.4,
                        }}
                      >
                        {height >= (compact ? 26 : 30) && (
                          <Typography
                            variant="caption"
                            noWrap
                            sx={{ display: 'block', fontSize: compact ? 8 : 10, lineHeight: 1.4, fontWeight: 600 }}
                          >
                            {labelOf(segment.entry.task.id)}
                          </Typography>
                        )}
                      </Box>
                    );
                  })}
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>
    );
  };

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
      <Stack spacing={1} sx={{ px: 2, py: 1.5 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography variant="h6">甘特图</Typography>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={scale}
            aria-label="时间粒度"
            onChange={(_, value: MobileScale | null) => {
              if (value) setScale(value);
            }}
          >
            {(['day', 'week', 'month'] as MobileScale[]).map((key) => (
              <ToggleButton key={key} value={key} sx={{ px: 1.2, py: 0.25, fontSize: 12, lineHeight: 1.6 }}>
                {key === 'day' ? '日' : key === 'week' ? '周' : '月'}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </Stack>
        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
          <IconButton size="small" aria-label="上一段" onClick={() => shift(-1)}>
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
          <Typography variant="body2" sx={{ flex: 1, textAlign: 'center', fontWeight: 500 }}>
            {title}
          </Typography>
          <Button size="small" onClick={() => setCursor(startOfDay(new Date()))} sx={{ minWidth: 40, fontSize: 12 }}>
            今天
          </Button>
          <IconButton size="small" aria-label="下一段" onClick={() => shift(1)}>
            <ChevronRightIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>
      <Divider />
      {scale === 'month' && renderMonth()}
      {scale === 'week' && renderTimeAxis(
        Array.from({ length: 7 }, (_, index) => addDays(startOfWeek(cursor), index)),
        WEEK_HOUR_HEIGHT,
        true,
      )}
      {scale === 'day' && renderTimeAxis([cursor], DAY_HOUR_HEIGHT, false)}

      {undated.length > 0 && (
        <Box sx={{ borderTop: 1, borderColor: 'divider', px: 2, py: 1.5 }}>
          <Typography variant="caption" color="text.secondary">
            未排期 · 没有开始和截止日期
          </Typography>
          <Stack spacing={0.5} sx={{ mt: 0.75 }}>
            {undated.map((entry) => {
              const colors = colorOf(entry);
              return (
                <ButtonBase
                  key={entry.task.id}
                  onClick={() => onOpenTask(entry.task.id)}
                  aria-label={`打开任务 ${labelOf(entry.task.id)}`}
                  sx={{
                    justifyContent: 'flex-start',
                    px: 1,
                    py: 0.75,
                    borderRadius: '8px',
                    border: 1,
                    borderColor: 'divider',
                    color: colors.label ?? 'text.primary',
                  }}
                >
                  <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                    {labelOf(entry.task.id)}
                  </Typography>
                </ButtonBase>
              );
            })}
          </Stack>
        </Box>
      )}

      {tasks.length === 0 && (
        <Box sx={{ py: 6, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            还没有任务。
          </Typography>
        </Box>
      )}
    </Paper>
  );
}

export type { MobileGanttViewProps };
