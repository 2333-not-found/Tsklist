import ArrowDropDownCircleOutlinedIcon from '@mui/icons-material/ArrowDropDownCircleOutlined';
import BallotOutlinedIcon from '@mui/icons-material/BallotOutlined';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import type { ChipProps } from '@mui/material/Chip';
import FormControl from '@mui/material/FormControl';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { EmptyValue } from '../components/EmptyValue';
import { newId } from '../domain/registry';
import type { FieldTypeDef } from '../domain/types';

export type OptionColor = 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';

export interface SelectOption {
  id: string;
  label: string;
  color?: OptionColor;
}

interface ChoiceConfig {
  options: SelectOption[];
}

const COLOR_OPTIONS: OptionColor[] = ['default', 'primary', 'secondary', 'success', 'warning', 'error', 'info'];

function findOption(config: ChoiceConfig, id: unknown): SelectOption | undefined {
  return config?.options?.find((option) => option.id === id);
}

function OptionChip({ option }: { option: SelectOption }) {
  return (
    <Chip
      size="small"
      label={option.label}
      color={(option.color ?? 'default') as ChipProps['color']}
      variant={option.color && option.color !== 'default' ? 'filled' : 'outlined'}
    />
  );
}

function OptionsConfigEditor({
  config,
  onChange,
}: {
  config: ChoiceConfig;
  onChange: (config: unknown) => void;
}) {
  const options = config?.options ?? [];
  const update = (next: SelectOption[]) => onChange({ ...config, options: next });
  return (
    <Stack spacing={1}>
      <Typography variant="caption" color="text.secondary">
        选项
      </Typography>
      {options.map((option) => (
        <Stack key={option.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <TextField
            fullWidth
            value={option.label}
            placeholder="选项名称"
            onChange={(event) =>
              update(options.map((o) => (o.id === option.id ? { ...o, label: event.target.value } : o)))
            }
          />
          <IconButton aria-label="删除选项" onClick={() => update(options.filter((o) => o.id !== option.id))}>
            <DeleteOutlineIcon fontSize="small" />
          </IconButton>
        </Stack>
      ))}
      <Box>
        <Chip
          icon={<AddIcon />}
          label="添加选项"
          variant="outlined"
          onClick={() => update([...options, { id: newId('o'), label: `选项 ${options.length + 1}` }])}
        />
      </Box>
    </Stack>
  );
}

export const selectFieldType: FieldTypeDef = {
  type: 'select',
  label: '单选',
  icon: <ArrowDropDownCircleOutlinedIcon fontSize="small" />,
  description: '状态、优先级等枚举值；以后看板也靠它分列',
  defaultConfig: {
    options: [
      { id: 'opt_a', label: '选项 A' },
      { id: 'opt_b', label: '选项 B' },
    ],
  } satisfies ChoiceConfig,
  createValue: () => '',
  normalize: (raw, config: ChoiceConfig) => (findOption(config, raw) ? String(raw) : ''),
  summarize: (value, config: ChoiceConfig) => findOption(config, value)?.label ?? '',
  Parser: ({ value, config }) => {
    const option = findOption(config, value);
    return option ? <OptionChip option={option} /> : <EmptyValue />;
  },
  Editor: ({ value, config, onChange, autoFocus }) => {
    const selected = findOption(config, value) ? String(value) : '';
    return (
      <FormControl fullWidth size="small">
        <Select
          autoFocus={autoFocus}
          displayEmpty
          value={selected}
          onChange={(event) => onChange(event.target.value)}
          renderValue={(selectedId) => {
            const option = findOption(config, selectedId);
            if (!option) {
              return (
                <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                  未选择
                </Typography>
              );
            }
            return <OptionChip option={option} />;
          }}
        >
          <MenuItem value="">
            <em>清空</em>
          </MenuItem>
          {((config?.options ?? []) as SelectOption[]).map((option: SelectOption) => (
            <MenuItem key={option.id} value={option.id}>
              {option.label}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    );
  },
  ConfigEditor: OptionsConfigEditor,
};

export const multiSelectFieldType: FieldTypeDef = {
  type: 'multiselect',
  label: '多选',
  icon: <BallotOutlinedIcon fontSize="small" />,
  description: '一组枚举值，如多个标签分类',
  defaultConfig: {
    options: [
      { id: 'opt_a', label: '选项 A' },
      { id: 'opt_b', label: '选项 B' },
    ],
  } satisfies ChoiceConfig,
  createValue: () => [],
  normalize: (raw, config: ChoiceConfig) => {
    if (!Array.isArray(raw)) return [];
    return raw.filter((id) => findOption(config, id)).map(String);
  },
  summarize: (value, config: ChoiceConfig) => {
    if (!Array.isArray(value)) return '';
    return value
      .map((id) => findOption(config, id)?.label)
      .filter(Boolean)
      .join('、');
  },
  Parser: ({ value, config }) => {
    if (!Array.isArray(value) || value.length === 0) return <EmptyValue />;
    return (
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {value.map((id) => {
          const option = findOption(config, id);
          return option ? <OptionChip key={option.id} option={option} /> : null;
        })}
      </Stack>
    );
  },
  Editor: ({ value, config, onChange, autoFocus }) => {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <FormControl fullWidth size="small">
        <Select
          autoFocus={autoFocus}
          multiple
          displayEmpty
          value={selected}
          onChange={(event) => {
            const next = event.target.value;
            onChange(typeof next === 'string' ? next.split(',') : next);
          }}
          renderValue={(selectedIds) => {
            if (selectedIds.length === 0) {
              return (
                <Typography variant="body2" sx={{ color: 'text.disabled' }}>
                  未选择
                </Typography>
              );
            }
            return (
              <Stack direction="row" spacing={0.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                {selectedIds.map((id) => {
                  const option = findOption(config, id);
                  return option ? <OptionChip key={id} option={option} /> : null;
                })}
              </Stack>
            );
          }}
        >
          {((config?.options ?? []) as SelectOption[]).map((option: SelectOption) => (
            <MenuItem key={option.id} value={option.id}>
              {option.label}
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    );
  },
  ConfigEditor: OptionsConfigEditor,
};

export { COLOR_OPTIONS };
