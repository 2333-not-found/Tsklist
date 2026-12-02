import { shortId } from '../utils/format';
import { getFieldType } from './registry';
import type { FieldDef, Task, TaskId } from './types';

export function primaryFieldOf(fields: FieldDef[]): FieldDef | undefined {
  return fields.find((field) => field.primary && !field.hidden) ?? fields.find((field) => field.primary);
}

/**
 * 任务的“标题”不是模型里的固定字段，而是 primary 字段的 summarize 结果。
 * 换一个 primary 字段，标题来源就整体换掉。
 */
export function makeTaskLabel(
  fields: FieldDef[],
  tasks: Task[],
): (id: TaskId) => string {
  const primary = primaryFieldOf(fields);
  return (id: TaskId): string => {
    const task = tasks.find((item) => item.id === id);
    if (!task) return `已删除的任务 ${shortId(id)}`;
    const fallback = `未命名任务 ${shortId(task.id)}`;
    if (!primary) return fallback;
    const type = getFieldType(primary.type);
    // 防止 primary 字段本身是任务引用时无限递归
    if (type.type === 'taskref') return fallback;
    const text = type.summarize?.(task.values[primary.id], primary.config) ?? '';
    return text.trim() ? text.trim() : fallback;
  };
}

export function isFilled(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

export function filledCount(fields: FieldDef[], task: Task): number {
  const visible = fields.filter((field) => !field.hidden);
  return visible.filter((field) => isFilled(task.values[field.id])).length;
}
