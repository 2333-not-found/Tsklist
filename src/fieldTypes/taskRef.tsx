import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined';
import Autocomplete from '@mui/material/Autocomplete';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { EmptyValue } from '../components/EmptyValue';
import type { FieldTypeDef, Task } from '../domain/types';

interface TaskRefConfig {
  multiple?: boolean;
  placeholder?: string;
}

function toIds(value: unknown): string[] {
  if (typeof value === 'string' && value) return [value];
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string');
}

function refSummary(value: unknown, ctx?: { taskLabel(id: string): string }): string {
  const ids = toIds(value);
  if (ids.length === 0) return '';
  return ids.map((id) => ctx?.taskLabel(id) ?? id).join('、');
}

/**
 * 任务之间的“关系”不写进模型，而是这个字段类型的值。
 * 子任务、依赖、关联、看板分组……都可以由未来的“视图”读取这里的字段实现。
 */
export const taskRefFieldType: FieldTypeDef = {
  type: 'taskref',
  label: '任务引用',
  icon: <AccountTreeOutlinedIcon fontSize="small" />,
  description: '引用其它任务：前置、关联、父任务……关系即字段',
  defaultConfig: { multiple: true, placeholder: '选择任务' } satisfies TaskRefConfig,
  createValue: () => [],
  normalize: (raw) => toIds(raw),
  summarize: (value, _config, ctx) => refSummary(value, ctx),
  Parser: ({ value, ctx }) => {
    const ids = toIds(value);
    if (ids.length === 0) return <EmptyValue />;
    return (
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {ids.map((id) => (
          <Chip
            key={id}
            size="small"
            variant="outlined"
            icon={<AccountTreeOutlinedIcon />}
            label={ctx.taskLabel(id)}
            onClick={ctx.openTask ? () => ctx.openTask?.(id) : undefined}
          />
        ))}
      </Stack>
    );
  },
  Editor: ({ value, config, ctx, onChange, autoFocus }) => {
    const options: Task[] = ctx.tasks.filter((task) => task.id !== ctx.task.id);
    const selectedIds = toIds(value);
    const selected = options.filter((task) => selectedIds.includes(task.id));
    const placeholder = config?.placeholder ?? undefined;

    if (config?.multiple === false) {
      return (
        <Autocomplete
          autoFocus={autoFocus}
          options={options}
          value={selected[0] ?? null}
          getOptionLabel={(option) => ctx.taskLabel(option.id)}
          onChange={(_, next) => onChange(next ? [next.id] : [])}
          isOptionEqualToValue={(option, current) => option.id === current.id}
          renderInput={(params) => <TextField {...params} placeholder={placeholder} />}
          noOptionsText="没有其它任务"
        />
      );
    }

    return (
      <Autocomplete
        multiple
        autoFocus={autoFocus}
        options={options}
        value={selected}
        getOptionLabel={(option) => ctx.taskLabel(option.id)}
        onChange={(_, next) => onChange(next.map((task) => task.id))}
        isOptionEqualToValue={(option, current) => option.id === current.id}
        renderTags={(tagValue, getTagProps) =>
          tagValue.map((task, index) => {
            const { key, ...tagProps } = getTagProps({ index });
            return <Chip key={key} size="small" label={ctx.taskLabel(task.id)} {...tagProps} />;
          })
        }
        renderInput={(params) => <TextField {...params} placeholder={placeholder} />}
        noOptionsText="没有其它任务"
        renderOption={(props, option) => (
          <li {...props} key={option.id}>
            <Stack>
              <Typography variant="body2">{ctx.taskLabel(option.id)}</Typography>
              <Typography variant="caption" color="text.secondary">
                {option.id}
              </Typography>
            </Stack>
          </li>
        )}
      />
    );
  },
  ConfigEditor: ({ config, onChange }) => (
    <TextField
      select
      fullWidth
      label="引用数量"
      value={config?.multiple === false ? 'single' : 'multiple'}
      onChange={(event) => onChange({ ...config, multiple: event.target.value !== 'single' })}
      slotProps={{ select: { native: true } }}
    >
      <option value="multiple">多个</option>
      <option value="single">单个</option>
    </TextField>
  ),
};
