import { parseDateTime } from '../utils/format';
import { FIELD_IDS, findField } from './schema';
import type { FieldDef, Task } from './types';

interface OptionLike {
  id?: string;
  label?: string;
  color?: string;
}

function statusOptions(fields: FieldDef[]): OptionLike[] {
  const field = findField(fields, FIELD_IDS.status);
  return (field?.config as { options?: OptionLike[] })?.options ?? [];
}

/** “已完成”由 status 字段的选项决定：id/label/颜色任一对得上就算完成 */
export function isDoneStatusValue(fields: FieldDef[], value: unknown): boolean {
  const option = statusOptions(fields).find((item) => item.id === value);
  return Boolean(
    option && (option.id === 'done' || option.label === '已完成' || option.color === 'success'),
  );
}

export function isTaskCompleted(task: Task, fields: FieldDef[]): boolean {
  const field = findField(fields, FIELD_IDS.status);
  return field ? isDoneStatusValue(fields, task.values[field.id]) : false;
}

/**
 * 过期的统一定义：有截止时间、已经早于现在、且任务还没完成。
 * 所有视图的“过期红色”都应走这里，避免各视图各算一套。
 */
export function isTaskOverdue(task: Task, fields: FieldDef[], now: Date = new Date()): boolean {
  const field = findField(fields, FIELD_IDS.due);
  if (!field) return false;
  const due = parseDateTime(task.values[field.id]);
  if (!due) return false;
  return due.getTime() < now.getTime() && !isTaskCompleted(task, fields);
}
