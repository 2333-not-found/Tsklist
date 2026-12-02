import type { FieldDef, Task } from '../domain/types';
import type { AttachmentValue } from '../fieldTypes/attachment';
import { attachmentUrl } from './client';

export interface Preferences {
  nodePositions?: Record<string, { x: number; y: number }>;
  [key: string]: unknown;
}

export interface ServerState {
  seeded: boolean;
  fields: FieldDef[];
  tasks: Task[];
  preferences: Preferences;
}

export interface SavePayload {
  fields: FieldDef[];
  tasks: Task[];
  preferences: Preferences;
}

function attachmentFieldIds(fields: FieldDef[]): Set<string> {
  return new Set(
    fields.filter((field) => field.type === 'attachment').map((field) => field.id),
  );
}

/** 服务端返回后：给附件补上可访问的 URL（data: 的示例附件保持原样） */
export function hydrateState(state: ServerState): ServerState {
  const fields = Array.isArray(state.fields) ? state.fields : [];
  const ids = attachmentFieldIds(fields);

  const tasks = (state.tasks ?? []).map((task) => {
    if (ids.size === 0) return task;
    const values = { ...task.values };
    for (const fieldId of ids) {
      const list = values[fieldId];
      if (!Array.isArray(list)) continue;
      values[fieldId] = list.map((item) => {
        const attachment = item as AttachmentValue;
        if (!attachment || typeof attachment !== 'object') return item;
        if (attachment.url?.startsWith('data:')) return attachment;
        if (attachment.id && !attachment.id.startsWith('att_demo')) {
          return { ...attachment, url: attachmentUrl(attachment.id) };
        }
        return attachment;
      });
    }
    return { ...task, values };
  });

  return {
    ...state,
    fields,
    tasks,
    preferences: state.preferences ?? {},
  };
}

/** 保存前：去掉会话内的 blob URL，只保留 data: 示例附件 */
export function serializeState(
  fields: FieldDef[],
  tasks: Task[],
  preferences: Preferences,
): SavePayload {
  const ids = attachmentFieldIds(fields);

  const plainTasks = tasks.map((task) => {
    if (ids.size === 0) return task;
    const values = { ...task.values };
    for (const fieldId of ids) {
      const list = values[fieldId];
      if (!Array.isArray(list)) continue;
      values[fieldId] = list.map((item) => {
        const attachment = item as AttachmentValue;
        if (!attachment || typeof attachment !== 'object') return item;
        if (attachment.url?.startsWith('data:')) return attachment;
        const rest = { ...attachment };
        delete rest.url;
        return rest;
      });
    }
    return { ...task, values };
  });

  return { fields, tasks: plainTasks, preferences };
}
