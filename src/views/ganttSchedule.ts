import { parseDateTime } from '../utils/format';

const DAY_MS = 86_400_000;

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

export interface ScheduledDates {
  start: Date | null;
  due: Date | null;
}

/**
 * 把未排期任务拖进时间轴：
 * - 两端都没日期：只设置开始时间，截止时间留空（时间条向右淡出）
 * - 只有开始：把开始时间挪到落点，截止时间留空（向右淡出）
 * - 只有截止：把截止时间挪到落点，开始时间留空（向左淡出）
 * - 两端都有：保持原跨度，整体平移到落点
 *
 * 缺失的一侧不再用默认 5 天补齐，交给甘特图渲染成渐隐的开放端。
 */
export function scheduleTask(
  startValue: string,
  dueValue: string,
  dropDay: Date,
): ScheduledDates {
  const existingStart = parseDateTime(startValue);
  const existingDue = parseDateTime(dueValue);
  const drop = startOfDay(dropDay);

  if (!existingStart && !existingDue) {
    return { start: atTime(drop, 9), due: null };
  }

  if (existingStart && !existingDue) {
    return { start: atTime(drop, 9), due: null };
  }

  if (!existingStart && existingDue) {
    return { start: null, due: atTime(drop, 18) };
  }

  const span = Math.max(1, diffDays(existingDue!, existingStart!) + 1);
  return {
    start: atTime(drop, 9),
    due: atTime(addDays(drop, span - 1), 18),
  };
}
