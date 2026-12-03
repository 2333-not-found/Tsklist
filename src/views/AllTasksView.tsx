import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ViewColumnOutlinedIcon from '@mui/icons-material/ViewColumnOutlined';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Checkbox from '@mui/material/Checkbox';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useMemo, useState } from 'react';

import { FIELD_IDS } from '../domain/schema';
import type { FieldDef, Task, TaskId } from '../domain/types';
import { FieldCell } from './FieldCell';
import { taskColorOf } from '../domain/taskColor';

interface AllTasksViewProps {
  tasks: Task[];
  fields: FieldDef[];
  columns: string[];
  totalCount: number;
  labelOf(id: TaskId): string;
  onOpenTask(id: TaskId): void;
  onColumnsChange(columns: string[]): void;
  onDeleteTask(id: TaskId): void;
}

function widthFor(field: FieldDef): number {
  switch (field.type) {
    case 'date':
    case 'datetime':
      return 168;
    case 'number':
      return 96;
    case 'select':
      return 112;
    case 'checkbox':
      return 104;
    case 'longtext':
      return 200;
    default:
      return 140;
  }
}

/**
 * “全部任务”视图：一行一个任务，显示哪些字段列可以自己选。
 * 筛选和排序由 AppBar 统一控制，这里只负责展示和选列。
 */
export function AllTasksView({
  tasks,
  fields,
  columns,
  totalCount,
  labelOf,
  onOpenTask,
  onColumnsChange,
  onDeleteTask,
}: AllTasksViewProps) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  const columnFields = useMemo(() => {
    const selected = fields
      .filter((field) => !field.hidden && columns.includes(field.id))
      .sort((a, b) => a.order - b.order);
    return selected.length > 0 ? selected : fields.filter((field) => field.id === FIELD_IDS.title);
  }, [fields, columns]);

  const gridTemplate = useMemo(
    () =>
      [
        'minmax(0, 1fr)',
        ...columnFields.slice(1).map((field) => `${widthFor(field)}px`),
        '48px',
      ].join(' '),
    [columnFields],
  );

  const toggleColumn = (fieldId: string) => {
    if (fieldId === FIELD_IDS.title) return;
    onColumnsChange(
      columns.includes(fieldId)
        ? columns.filter((id) => id !== fieldId)
        : [...columns, fieldId],
    );
  };

  return (
    <Paper
      sx={{
        bgcolor: 'md.surfaceContainerLow',
        border: 1,
        borderColor: 'md.outlineVariant',
        borderRadius: '18px',
        overflow: 'hidden',
      }}
    >
      <Stack
        direction="row"
        spacing={1}
        sx={{ px: { xs: 2, sm: 3 }, py: 2, alignItems: 'center', justifyContent: 'space-between' }}
      >
        <Typography variant="h6">全部任务</Typography>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
          <Typography variant="caption" color="text.secondary" noWrap>
            {tasks.length}/{totalCount} 个任务
          </Typography>
          <Tooltip title="选择显示的列">
            <IconButton
              size="small"
              aria-label="选择显示的列"
              onClick={(event) => setMenuAnchor(event.currentTarget)}
            >
              <ViewColumnOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
      <Divider />

      <Box
        sx={{
          display: { xs: 'none', sm: 'grid' },
          gridTemplateColumns: gridTemplate,
          gap: 1.5,
          px: 3,
          py: 1,
          bgcolor: 'md.surfaceContainer',
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        {columnFields.map((field) => (
          <Typography key={field.id} variant="caption" color="text.secondary" noWrap>
            {field.label}
          </Typography>
        ))}
        <Box />
      </Box>

      {tasks.map((task) => {
        const label = labelOf(task.id);
        const labelColor = taskColorOf(task, fields);
        const hasValue = (fieldId: string) => {
          const value = task.values[fieldId];
          return (
            value !== undefined &&
            value !== null &&
            value !== '' &&
            (!Array.isArray(value) || value.length > 0)
          );
        };
        const hasStatus = hasValue(FIELD_IDS.status);
        const hasStart = hasValue(FIELD_IDS.start);
        const hasDue = hasValue(FIELD_IDS.due);
        return (
          <Box
            key={task.id}
            sx={{
              position: 'relative',
              borderTop: 1,
              borderColor: 'divider',
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <ButtonBase
              aria-label={`打开任务 ${label}`}
              onClick={() => onOpenTask(task.id)}
              sx={{ width: '100%', textAlign: 'left', display: 'block' }}
            >
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: gridTemplate },
                  alignItems: 'center',
                  gap: { xs: 0.75, sm: 1.5 },
                  px: { xs: 2, sm: 3 },
                  pr: { xs: 5, sm: 3 },
                  py: { xs: 1.5, sm: 1.25 },
                  minHeight: 56,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 500, wordBreak: 'break-word', color: labelColor }}
                  >
                    {label}
                  </Typography>
                  {(hasStatus || hasStart || hasDue) && (
                    <Stack
                      direction="row"
                      spacing={1}
                      useFlexGap
                      sx={{
                        mt: 0.5,
                        display: { xs: 'flex', sm: 'none' },
                        flexWrap: 'wrap',
                        alignItems: 'center',
                      }}
                    >
                      {hasStatus && (
                        <FieldCell
                          fieldId={FIELD_IDS.status}
                          task={task}
                          fields={fields}
                          tasks={tasks}
                          labelOf={labelOf}
                        />
                      )}
                      {hasStart && (
                        <FieldCell
                          fieldId={FIELD_IDS.start}
                          task={task}
                          fields={fields}
                          tasks={tasks}
                          labelOf={labelOf}
                        />
                      )}
                      {hasDue && (
                        <FieldCell
                          fieldId={FIELD_IDS.due}
                          task={task}
                          fields={fields}
                          tasks={tasks}
                          labelOf={labelOf}
                        />
                      )}
                    </Stack>
                  )}
                </Box>

                {columnFields.slice(1).map((field) => (
                  <Box key={field.id} sx={{ display: { xs: 'none', sm: 'block' }, minWidth: 0 }}>
                    <FieldCell
                      fieldId={field.id}
                      task={task}
                      fields={fields}
                      tasks={tasks}
                      labelOf={labelOf}
                    />
                  </Box>
                ))}
              </Box>
            </ButtonBase>
            <Tooltip title="删除任务">
              <IconButton
                aria-label={`删除任务 ${label}`}
                onClick={() => onDeleteTask(task.id)}
                sx={{
                  position: 'absolute',
                  right: { xs: 6, sm: 10 },
                  top: { xs: 6, sm: '50%' },
                  transform: { xs: 'none', sm: 'translateY(-50%)' },
                }}
              >
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        );
      })}

      {tasks.length === 0 && (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            还没有任务。
          </Typography>
        </Box>
      )}
      {totalCount > 0 && tasks.length === 0 && (
        <Box sx={{ py: 8, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary">
            没有符合筛选条件的任务。
          </Typography>
        </Box>
      )}

      <Menu
        anchorEl={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        slotProps={{ paper: { sx: { minWidth: 200, maxHeight: 360 } } }}
      >
        {fields
          .filter((field) => !field.hidden)
          .sort((a, b) => a.order - b.order)
          .map((field) => {
            const checked = columns.includes(field.id);
            const locked = field.id === FIELD_IDS.title;
            return (
              <MenuItem
                key={field.id}
                disabled={locked}
                onClick={() => {
                  toggleColumn(field.id);
                  setMenuAnchor(null);
                }}
              >
                <Checkbox checked={checked} disabled={locked} size="small" sx={{ p: 0.5, mr: 1 }} />
                <Typography variant="body2">{field.label}</Typography>
              </MenuItem>
            );
          })}
      </Menu>
    </Paper>
  );
}
