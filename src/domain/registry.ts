import type { FieldDef, FieldId, FieldTypeDef, FieldTypeId, Task } from './types';

const registry = new Map<FieldTypeId, FieldTypeDef>();

export function registerFieldType(def: FieldTypeDef): void {
  if (registry.has(def.type)) {
    throw new Error(`字段类型重复注册: ${def.type}`);
  }
  registry.set(def.type, def);
}

export function getFieldType(type: FieldTypeId): FieldTypeDef {
  const def = registry.get(type);
  if (!def) throw new Error(`未注册的字段类型: ${type}`);
  return def;
}

export function hasFieldType(type: FieldTypeId): boolean {
  return registry.has(type);
}

export function listFieldTypes(): FieldTypeDef[] {
  return [...registry.values()];
}

export function newId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

export function createFieldDef(input: {
  type: FieldTypeId;
  label: string;
  order: number;
  id?: FieldId;
  config?: unknown;
  primary?: boolean;
  hint?: string;
}): FieldDef {
  const type = getFieldType(input.type);
  return {
    id: input.id ?? newId('f'),
    label: input.label,
    type: input.type,
    config: input.config ?? structuredClone(type.defaultConfig),
    order: input.order,
    primary: input.primary,
    hint: input.hint,
  };
}

/** 新任务只填字段默认值，不写任何业务字段名 */
export function createTaskValues(fields: FieldDef[]): Record<FieldId, unknown> {
  const values: Record<FieldId, unknown> = {};
  for (const field of fields) {
    const type = getFieldType(field.type);
    values[field.id] = type.createValue(field.config);
  }
  return values;
}

export function createTask(id: string, fields: FieldDef[], values?: Record<FieldId, unknown>): Task {
  const now = new Date().toISOString();
  return {
    id,
    createdAt: now,
    updatedAt: now,
    values: { ...createTaskValues(fields), ...values },
  };
}
