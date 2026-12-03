import type { SelectOption } from '../fieldTypes/choice';
import { parseDate, parseDateTime } from '../utils/format';
import { getFieldType } from './registry';
import type { FieldDef, Task } from './types';

export type SortDirection = 'asc' | 'desc';

export type TaskFilter =
  | { id: string; fieldId: string; kind: 'contains'; value: string }
  | { id: string; fieldId: string; kind: 'option'; value: string }
  | { id: string; fieldId: string; kind: 'numberRange'; min?: number; max?: number }
  | { id: string; fieldId: string; kind: 'dateRange'; from?: string; to?: string }
  | { id: string; fieldId: string; kind: 'boolean'; value: boolean };

export type FilterKind = TaskFilter['kind'];

/** 字段类型决定筛选控件，也决定筛选逻辑 */
export function filterKindFor(field: FieldDef): FilterKind | null {
  switch (field.type) {
    case 'select':
      return 'option';
    case 'number':
      return 'numberRange';
    case 'date':
    case 'datetime':
      return 'dateRange';
    case 'checkbox':
      return 'boolean';
    case 'attachment':
      return null;
    default:
      return 'contains';
  }
}

export function optionsOf(field: FieldDef): SelectOption[] {
  return (field.config as { options?: SelectOption[] })?.options ?? [];
}

function fieldText(task: Task, field: FieldDef): string {
  if (field.type === 'steps') {
    const value = task.values[field.id];
    if (!Array.isArray(value)) return '';
    return value
      .map((step) => (step && typeof step === 'object' ? String((step as { text?: string }).text ?? '') : ''))
      .join(' ');
  }
  const type = getFieldType(field.type);
  return type.summarize?.(task.values[field.id], field.config) ?? '';
}

function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** 依赖图分组用：同一字段值的任务会放进同一个块 */
export function taskGroupKey(task: Task, field: FieldDef): string {
  const value = task.values[field.id];
  if (isEmptyValue(value)) return '\uffff';
  switch (field.type) {
    case 'multiselect':
    case 'tags':
    case 'taskref':
      return Array.isArray(value) ? [...value].map(String).sort().join('\u0000') : String(value);
    case 'select':
    case 'checkbox':
    case 'number':
    case 'date':
    case 'datetime':
      return String(value);
    case 'steps': {
      const list = Array.isArray(value) ? value : [];
      const done = list.filter((step) => Boolean((step as { done?: boolean })?.done)).length;
      return `${done}/${list.length}`;
    }
    default:
      return fieldText(task, field).toLowerCase();
  }
}

function sortKey(task: Task, field: FieldDef): { empty: boolean; value: string | number } {
  const value = task.values[field.id];
  if (isEmptyValue(value)) return { empty: true, value: 0 };

  switch (field.type) {
    case 'number':
      return typeof value === 'number' ? { empty: false, value } : { empty: true, value: 0 };
    case 'date': {
      const date = parseDate(value);
      return date ? { empty: false, value: date.getTime() } : { empty: true, value: 0 };
    }
    case 'datetime': {
      const date = parseDateTime(value);
      return date ? { empty: false, value: date.getTime() } : { empty: true, value: 0 };
    }
    case 'checkbox':
      return { empty: false, value: value ? 1 : 0 };
    case 'select': {
      const options = optionsOf(field);
      const index = options.findIndex((option) => option.id === value);
      // 按选项定义的顺序排，而不是按字母
      return { empty: false, value: index >= 0 ? index : options.length };
    }
    case 'multiselect':
    case 'tags':
    case 'taskref':
      return {
        empty: false,
        value: Array.isArray(value) ? [...value].map(String).sort().join('\u0000') : '',
      };
    case 'attachment':
      return { empty: false, value: fieldText(task, field).toLowerCase() };
    case 'steps': {
      const list = Array.isArray(value) ? value : [];
      const done = list.filter((step) => Boolean((step as { done?: boolean })?.done)).length;
      return { empty: false, value: list.length > 0 ? done / list.length : 0 };
    }
    default:
      return { empty: false, value: fieldText(task, field).toLowerCase() };
  }
}

/** 值永远升序；空值永远排在最后，方向只影响非空值 */
export function sortTasks(tasks: Task[], field: FieldDef, direction: SortDirection): Task[] {
  return [...tasks].sort((a, b) => {
    const left = sortKey(a, field);
    const right = sortKey(b, field);
    if (left.empty && right.empty) return 0;
    if (left.empty) return 1;
    if (right.empty) return -1;
    const compared =
      typeof left.value === 'number' && typeof right.value === 'number'
        ? left.value - right.value
        : String(left.value).localeCompare(String(right.value), 'zh-CN');
    return direction === 'asc' ? compared : -compared;
  });
}

export function matchesFilter(task: Task, field: FieldDef, filter: TaskFilter): boolean {
  const value = task.values[field.id];
  switch (filter.kind) {
    case 'contains': {
      const needle = filter.value.trim().toLowerCase();
      if (!needle) return true;
      return fieldText(task, field).toLowerCase().includes(needle);
    }
    case 'option':
      return Array.isArray(value) ? value.includes(filter.value) : value === filter.value;
    case 'numberRange': {
      if (typeof value !== 'number') return false;
      if (filter.min !== undefined && value < filter.min) return false;
      if (filter.max !== undefined && value > filter.max) return false;
      return true;
    }
    case 'dateRange': {
      const date = field.type === 'date' ? parseDate(value) : parseDateTime(value);
      if (!date) return false;
      if (filter.from) {
        const from = parseDate(filter.from);
        if (from && date.getTime() < from.getTime()) return false;
      }
      if (filter.to) {
        const to = parseDate(filter.to);
        if (to && date.getTime() >= to.getTime() + 86_400_000) return false;
      }
      return true;
    }
    case 'boolean':
      return Boolean(value) === filter.value;
    default:
      return true;
  }
}

export function filterTasks(tasks: Task[], fields: FieldDef[], filters: TaskFilter[]): Task[] {
  if (filters.length === 0) return tasks;
  const byId = new Map(fields.map((field) => [field.id, field]));
  return tasks.filter((task) =>
    filters.every((filter) => {
      const field = byId.get(filter.fieldId);
      return field ? matchesFilter(task, field, filter) : true;
    }),
  );
}

export function describeFilter(field: FieldDef, filter: TaskFilter): string {
  switch (filter.kind) {
    case 'contains':
      return `${field.label} 包含「${filter.value}」`;
    case 'option': {
      const option = optionsOf(field).find((item) => item.id === filter.value);
      return `${field.label}：${option?.label ?? filter.value}`;
    }
    case 'numberRange':
      return `${field.label} ${filter.min ?? '−∞'}~${filter.max ?? '∞'}`;
    case 'dateRange':
      return `${field.label} ${filter.from || '…'} ~ ${filter.to || '…'}`;
    case 'boolean':
      return `${field.label}：${filter.value ? '是' : '否'}`;
    default:
      return field.label;
  }
}
