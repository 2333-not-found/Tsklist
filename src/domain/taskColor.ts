import { FIELD_IDS, findField } from './schema';
import type { FieldDef, Task } from './types';

export interface TaskColorPreset {
  id: string;
  label: string;
  hex: string;
}

/** 预定义颜色也是 6 位十六进制色码，和自定义色完全同构 */
export const TASK_COLORS: TaskColorPreset[] = [
  { id: 'red', label: '红', hex: '#E53935' },
  { id: 'orange', label: '橙', hex: '#FB8C00' },
  { id: 'amber', label: '黄', hex: '#FDD835' },
  { id: 'green', label: '绿', hex: '#43A047' },
  { id: 'blue', label: '蓝', hex: '#1E88E5' },
  { id: 'purple', label: '紫', hex: '#8E24AA' },
  { id: 'gray', label: '灰', hex: '#757575' },
];

/** 把输入归一成 "#RRGGBB"；支持不带 # 的写法 */
export function normalizeHex(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim();
  if (!text) return undefined;
  const value = text.startsWith('#') ? text : `#${text}`;
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : undefined;
}

/** 兼容早期存成颜色 id（red / purple…）的值 */
export function resolveTaskColor(raw: unknown): string | undefined {
  const hex = normalizeHex(raw);
  if (hex) return hex;
  if (typeof raw === 'string') {
    return TASK_COLORS.find((preset) => preset.id === raw)?.hex;
  }
  return undefined;
}

export function taskColorOf(task: Task, fields: FieldDef[]): string | undefined {
  const field = findField(fields, FIELD_IDS.color);
  return field ? resolveTaskColor(task.values[field.id]) : undefined;
}
