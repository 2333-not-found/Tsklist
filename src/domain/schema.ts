/**
 * 字段 id 是“视图”和字段之间的契约，属于产品 schema，不允许用户改名/自定义。
 * 视图只按这里的语义 id 读取值，例如甘特图读取 start / due 两个字段。
 * 新增字段 = 在这里加一个 key + 在 seed 里加一条 FieldDef，而不是让用户输入名称。
 */
export const FIELD_IDS = {
  title: 'title',
  status: 'status',
  priority: 'priority',
  start: 'start',
  due: 'due',
  steps: 'steps',
  repeat: 'repeat',
  color: 'color',
  tags: 'tags',
  notes: 'notes',
  attachments: 'attachments',
  related: 'related',
  blockedBy: 'blocked_by',
} as const;

export type FieldKey = keyof typeof FIELD_IDS;

/** 按 id 找字段定义；视图里字段缺失时应降级而不是崩掉 */
export function findField<T extends { id: string }>(fields: T[], id: string): T | undefined {
  return fields.find((field) => field.id === id);
}
