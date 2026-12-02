import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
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

import { TaskFilterBar } from '../components/TaskFilterBar';
import { FIELD_IDS, findField } from '../domain/schema';
import {
  filterTasks,
  sortTasks,
  type SortDirection,
  type TaskFilter,
} from '../domain/taskQuery';
import type { FieldDef, Task, TaskId } from '../domain/types';
import { FieldCell } from './FieldCell';
import { taskColorOf } from '../domain/taskColor';

interface AllTasksViewProps {
  tasks: Task[];
  fields: FieldDef[];
  columns: string[];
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

function SortHeader({
  label,
  active,
  direction,
  onClick,
}: {
  label: string;
  active: boolean;
  direction: SortDirection;
  onClick(): void;
}) {
  return (
    <Box
      component="button"
      type="button"
      aria-label={`按${label}排序`}
      onClick={onClick}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.25,
        p: 0.5,
        mx: -0.5,
        border: 0,
        bgcolor: 'transparent',
        borderRadius: '6px',
        cursor: 'pointer',
        color: active ? 'text.primary' : 'text.secondary',
        font: 'inherit',
        textAlign: 'left',
        minWidth: 0,
        '&:hover': { bgcolor: 'action.hover' },
      }}
    >
      <Typography variant="caption" noWrap sx={{ color: 'inherit', fontWeight: active ? 600 : 400 }}>
        {label}
      </Typography>
      {active &&
        (direction === 'asc' ? (
          <ArrowUpwardIcon sx={{ fontSize: 13 }} />
        ) : (
          <ArrowDownwardIcon sx={{ fontSize: 13 }} />
        ))}
    </Box>
  );
}

/**
 * “全部任务”视图：一行一个任务，显示哪些字段列可以自己选。
 * 表头点击排序（升序 → 降序 → 取消），筛选条按字段内容/类型过滤。
 */
export function AllTasksView({
  tasks,
  fields,
  columns,
  labelOf,
  onOpenTask,
  onColumnsChange,
  onDeleteTask,
}: AllTasksViewProps) {
  const [sort, setSort] = useState<{ fieldId: string; direction: SortDirection } | null>(null);
  const [filters, setFilters] = useState<TaskFilter[]>([]);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  const visibleTasks = useMemo(() => {
    const filtered = filterTasks(tasks, fields, filters);
    if (!sort) return filtered;
    const field = findField(fields, sort.fieldId);
    return field ? sortTasks(filtered, field, sort.direction) : filtered;
  }, [tasks, fields, filters, sort]);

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

  const toggleSort = (fieldId: string) => {
    setSort((previous) => {
      if (!previous || previous.fieldId !== fieldId) return { fieldId, direction: 'asc' };
      if (previous.direction === 'asc') return { fieldId, direction: 'desc' };
      return null;
    });
  };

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
            {visibleTasks.length}/{tasks.length} 个任务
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

      <TaskFilterBar fields={fields} filters={filters} onChange={setFilters} />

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
          <SortHeader
            key={field.id}
            label={field.label}
            active={sort?.fieldId === field.id}
            direction={sort?.direction ?? 'asc'}
            onClick={() => toggleSort(field.id)}
          />
        ))}
        <Box />
      </Box>

      {visibleTasks.map((task) => {
        const label = labelOf(task.id);
        const labelColor = taskColorOf(task, fields);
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
                    <FieldCell
                      fieldId={FIELD_IDS.status}
                      task={task}
                      fields={fields}
                      tasks={tasks}
                      labelOf={labelOf}
                    />
                    <FieldCell
                      fieldId={FIELD_IDS.due}
                      task={task}
                      fields={fields}
                      tasks={tasks}
                      labelOf={labelOf}
                    />
                  </Stack>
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
      {tasks.length > 0 && visibleTasks.length === 0 && (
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
