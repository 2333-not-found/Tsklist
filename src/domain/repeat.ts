import { parseDateTime, toDateTimeInput } from '../utils/format';
import { newId } from './registry';
import { FIELD_IDS } from './schema';
import type { FieldDef, Task } from './types';

export interface RepeatValue {
  days: number;
  hours: number;
  minutes: number;
}

function toCount(value: unknown): number {
  const number = Math.floor(Number(value) || 0);
  return number > 0 ? number : 0;
}

/** 宽松读取：即使全是 0 也返回对象，编辑中的“自定义”不会被立刻重置 */
export function repeatOf(value: unknown): RepeatValue | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  return {
    days: toCount(source.days),
    hours: toCount(source.hours),
    minutes: toCount(source.minutes),
  };
}

export function repeatToMinutes(repeat: RepeatValue | null): number {
  if (!repeat) return 0;
  return repeat.days * 24 * 60 + repeat.hours * 60 + repeat.minutes;
}

/** "每天" / "每周" / "每 2 天 1 小时" */
export function formatRepeat(repeat: RepeatValue | null): string {
  if (!repeat) return '';
  if (repeatToMinutes(repeat) === 0) return '';
  if (repeat.days === 1 && repeat.hours === 0 && repeat.minutes === 0) return '每天';
  if (repeat.days === 7 && repeat.hours === 0 && repeat.minutes === 0) return '每周';
  const parts: string[] = [];
  if (repeat.days > 0) parts.push(`${repeat.days} 天`);
  if (repeat.hours > 0) parts.push(`${repeat.hours} 小时`);
  if (repeat.minutes > 0) parts.push(`${repeat.minutes} 分钟`);
  return `每 ${parts.join(' ')}`;
}

export function shiftDateTimeValue(value: unknown, minutes: number): string | undefined {
  const date = parseDateTime(value);
  if (!date) return undefined;
  return toDateTimeInput(new Date(date.getTime() + minutes * 60_000));
}

/**
 * 生成重复任务的下一份：
 * - 时间按间隔平移；如果平移后仍然过期（早于 now），就继续叠加，直到不早于当前时间
 * - 状态回到“未开始”，子步骤全部取消勾选
 * - 其余字段原样复制；内部 id（任务、子步骤）重新生成
 * - 原来没填的时间保持为空
 */
export function createNextOccurrence(
  task: Task,
  repeat: RepeatValue,
  fields: FieldDef[],
  now: Date = new Date(),
): Task {
  const interval = repeatToMinutes(repeat);
  const values = structuredClone(task.values);

  // 用一个锚点（开始时间优先，其次截止时间）决定要叠加多少个间隔
  const anchor = parseDateTime(values[FIELD_IDS.start] || values[FIELD_IDS.due]);
  let offset = interval;
  if (anchor && interval > 0) {
    const elapsed = now.getTime() - anchor.getTime();
    if (elapsed > 0) {
      const steps = Math.max(1, Math.ceil(elapsed / (interval * 60_000)));
      offset = steps * interval;
      while (anchor.getTime() + offset * 60_000 < now.getTime()) offset += interval;
    }
  }

  if (values[FIELD_IDS.start]) {
    const shifted = shiftDateTimeValue(values[FIELD_IDS.start], offset);
    if (shifted) values[FIELD_IDS.start] = shifted;
  }
  if (values[FIELD_IDS.due]) {
    const shifted = shiftDateTimeValue(values[FIELD_IDS.due], offset);
    if (shifted) values[FIELD_IDS.due] = shifted;
  }

  // 新一次回到“未开始”
  const statusField = fields.find((field) => field.id === FIELD_IDS.status);
  if (statusField) {
    const options =
      (statusField.config as { options?: { id: string; label?: string }[] })?.options ?? [];
    const todo = options.find((option) => option.label === '未开始' || option.id === 'todo') ?? options[0];
    if (todo) values[statusField.id] = todo.id;
  }

  // 子步骤全部取消勾选，并换一批内部 id
  const steps = values[FIELD_IDS.steps];
  if (Array.isArray(steps)) {
    values[FIELD_IDS.steps] = steps.map((step) => ({
      ...(step as Record<string, unknown>),
      id: newId('step'),
      done: false,
    }));
  }

  const timestamp = new Date().toISOString();
  return { id: newId('t'), values, createdAt: timestamp, updatedAt: timestamp };
}
