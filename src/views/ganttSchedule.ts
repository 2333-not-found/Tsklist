import { parseDateTime } from '../utils/format';

const DAY_MS = 86_400_000;

/** 拖进时间轴时的默认跨度（含首尾共 5 天） */
export const DEFAULT_SPAN_DAYS = 5;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function atTime(date: Date, hours: number): Date {
  const next = new Date(date);
  next.setHours(hours, 0, 0, 0);
  return next;
}

function diffDays(later: Date, earlier: Date): number {
  return Math.round((startOfDay(later).getTime() - startOfDay(earlier).getTime()) / DAY_MS);
}

/**
 * 把未排期任务拖进时间轴后的日期计算：
 * - 两端都没有：以落点为首日，跨度 5 天
 * - 只有开始时间：保留开始时间，结束时间取“落点”和“开始 + 4 天”中较晚的
 * - 只有截止时间：保留截止时间，开始时间取“落点”和“截止 - 4 天”中较早的
 * - 两端都有：保持原跨度，整体平移到落点
 */
export function scheduleTask(
  startValue: string,
  dueValue: string,
  dropDay: Date,
): { start: Date; due: Date } {
  const existingStart = parseDateTime(startValue);
  const existingDue = parseDateTime(dueValue);
  const drop = startOfDay(dropDay);

  if (!existingStart && !existingDue) {
    return { start: atTime(drop, 9), due: atTime(addDays(drop, DEFAULT_SPAN_DAYS - 1), 18) };
  }

  if (existingStart && !existingDue) {
    const dropped = atTime(drop, 18);
    const minimumDue = atTime(addDays(existingStart, DEFAULT_SPAN_DAYS - 1), 18);
    return { start: existingStart, due: dropped > minimumDue ? dropped : minimumDue };
  }

  if (!existingStart && existingDue) {
    const dropped = atTime(drop, 9);
    const maximumStart = atTime(addDays(existingDue, -(DEFAULT_SPAN_DAYS - 1)), 9);
    return { start: dropped < maximumStart ? dropped : maximumStart, due: existingDue };
  }

  const span = Math.max(1, diffDays(existingDue!, existingStart!) + 1);
  return { start: atTime(drop, 9), due: atTime(addDays(drop, span - 1), 18) };
}
