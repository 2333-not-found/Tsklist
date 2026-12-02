import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

import { makeTaskLabel } from '../domain/taskLabel';
import type { FieldContext, FieldDef, FieldId, Task, TaskId } from '../domain/types';
import { shortId, timeAgo } from '../utils/format';
import { PropertyRow } from './PropertyRow';

interface PropertyPanelProps {
  task: Task;
  fields: FieldDef[];
  tasks: Task[];
  onValueChange(fieldId: FieldId, value: unknown): void;
  onOpenTask(id: TaskId): void;
  onClose(): void;
  onDelete(): void;
}

/** 任务属性面板：作为右侧抽屉的内容，字段行全部来自字段定义 */
export function PropertyPanel({
  task,
  fields,
  tasks,
  onValueChange,
  onOpenTask,
  onClose,
  onDelete,
}: PropertyPanelProps) {
  const visibleFields = fields.filter((field) => !field.hidden).sort((a, b) => a.order - b.order);
  const labelOf = makeTaskLabel(fields, tasks);
  const baseCtx = { task, tasks, fields, taskLabel: labelOf, openTask: onOpenTask };

  return (
    <Box
      role="region"
      aria-label="任务属性面板"
      sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: 'md.surfaceContainerLow' }}
    >
      <Box
        sx={{
          px: { xs: 2, sm: 3 },
          pt: { xs: 2, sm: 2.5 },
          pb: 2,
          borderBottom: 1,
          borderColor: 'md.outlineVariant',
        }}
      >
        <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" color="primary" sx={{ letterSpacing: 1.2 }}>
              任务属性
            </Typography>
            <Typography variant="h5" component="h1" sx={{ mt: 0.5, wordBreak: 'break-word' }}>
              {labelOf(task.id)}
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1, flexWrap: 'wrap', alignItems: 'center' }}>
              <Chip size="small" variant="outlined" label={`ID ${shortId(task.id)}`} />
              <Typography variant="caption" color="text.secondary">
                更新于 {timeAgo(task.updatedAt)}
              </Typography>
            </Stack>
          </Box>
          <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
            <Tooltip title="删除任务">
              <IconButton aria-label="删除任务" onClick={onDelete}>
                <DeleteOutlineIcon />
              </IconButton>
            </Tooltip>
            <IconButton aria-label="关闭属性面板" onClick={onClose}>
              <CloseIcon />
            </IconButton>
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', px: { xs: 1, sm: 2 }, py: 1 }}>
        {visibleFields.map((field) => {
          const ctx: FieldContext = { ...baseCtx, field };
          return (
            <PropertyRow
              key={`${task.id}:${field.id}`}
              task={task}
              field={field}
              ctx={ctx}
              onChange={onValueChange}
            />
          );
        })}
        {visibleFields.length === 0 && (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              还没有任何字段。
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
}
