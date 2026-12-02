import type { FC, ReactNode } from 'react';

export type FieldTypeId = string;
export type FieldId = string;
export type TaskId = string;

/**
 * 字段定义（元数据）。字段实例本身也是数据，不写死在任务里。
 * 任务的 values 以 fieldId 为键，因此删除/隐藏字段定义不会丢失已填写的值。
 */
export interface FieldDef {
  id: FieldId;
  label: string;
  type: FieldTypeId;
  /** 类型私有配置，结构由字段类型的 ConfigEditor 决定 */
  config: unknown;
  /** 属性面板中的显示顺序，越小越靠前 */
  order: number;
  /** 用作任务标题/摘要的字段 */
  primary?: boolean;
  hidden?: boolean;
  hint?: string;
}

export interface Task {
  id: TaskId;
  /** fieldId -> 值；结构完全由字段类型决定 */
  values: Record<FieldId, unknown>;
  createdAt: string;
  updatedAt: string;
}

/** 渲染字段时可用到的上下文，避免 parser/editor 依赖全局状态 */
export interface FieldContext {
  task: Task;
  field: FieldDef;
  tasks: Task[];
  fields: FieldDef[];
  taskLabel(id: TaskId): string;
  openTask?(id: TaskId): void;
}

export interface ParserProps {
  value: unknown;
  config: any;
  ctx: FieldContext;
}

export interface EditorProps extends ParserProps {
  onChange(value: unknown): void;
  autoFocus?: boolean;
}

export interface ConfigEditorProps {
  config: any;
  onChange(config: any): void;
}

/**
 * 一个字段类型 = 数据规则（默认值/归一化/校验/摘要）+ 两个 React 组件：
 * Parser 负责“解析成可读内容”，Editor 负责“编辑值”。
 * 新增字段类型只需实现这个接口并注册，UI 层无需改动。
 */
export interface FieldTypeDef {
  type: FieldTypeId;
  label: string;
  icon?: ReactNode;
  description?: string;
  defaultConfig: unknown;
  createValue(config: any): unknown;
  /** 把外部输入（导入、粘贴、迁移）归一化成该类型的存储格式 */
  normalize?(raw: unknown, config: any): unknown;
  validate?(value: unknown, config: any): string | null;
  /** 一行式摘要，供任务标题、列表等场景使用 */
  summarize?(value: unknown, config: any, ctx?: FieldContext): string;
  Parser: FC<ParserProps>;
  Editor: FC<EditorProps>;
  /** 可选：在“新增字段”对话框里编辑该类型的配置 */
  ConfigEditor?: FC<ConfigEditorProps>;
  /** 值本身就需要常驻编辑（例如子步骤的勾选），属性面板不再需要“铅笔”切换 */
  inline?: boolean;
}
