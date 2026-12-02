import Typography from '@mui/material/Typography';

import { getFieldType } from '../domain/registry';
import { findField } from '../domain/schema';
import type { FieldDef, Task, TaskId } from '../domain/types';

interface FieldCellProps {
  fieldId: string;
  task: Task;
  fields: FieldDef[];
  tasks: Task[];
  labelOf(id: TaskId): string;
}

/** 视图只按字段 id 取值，再把值交给该类型的 Parser 渲染 */
export function FieldCell({ fieldId, task, fields, tasks, labelOf }: FieldCellProps) {
  const field = findField(fields, fieldId);
  if (!field) {
    return (
      <Typography variant="body2" color="text.disabled">
        —
      </Typography>
    );
  }
  const type = getFieldType(field.type);
  const ctx = { task, field, tasks, fields, taskLabel: labelOf };
  return <type.Parser value={task.values[field.id]} config={field.config} ctx={ctx} />;
}
