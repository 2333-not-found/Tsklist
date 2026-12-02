import NumbersIcon from '@mui/icons-material/Numbers';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { EmptyValue } from '../components/EmptyValue';
import type { FieldTypeDef } from '../domain/types';

interface NumberConfig {
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
}

export const numberFieldType: FieldTypeDef = {
  type: 'number',
  label: '数字',
  icon: <NumbersIcon fontSize="small" />,
  description: '工时、进度、金额等数值',
  defaultConfig: { unit: '', step: 1 } satisfies NumberConfig,
  createValue: () => undefined,
  normalize: (raw) => {
    if (raw === '' || raw == null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  },
  validate: (value, config: NumberConfig) => {
    if (value == null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value)) return '必须是数字';
    if (config?.min != null && value < config.min) return `不能小于 ${config.min}`;
    if (config?.max != null && value > config.max) return `不能大于 ${config.max}`;
    return null;
  },
  summarize: (value, config: NumberConfig) =>
    typeof value === 'number' ? `${value}${config?.unit ?? ''}` : '',
  Parser: ({ value, config }) => {
    if (typeof value !== 'number') return <EmptyValue />;
    return (
      <Typography variant="body2">
        {value}
        <Typography component="span" variant="body2" sx={{ color: 'text.secondary', ml: 0.5 }}>
          {config?.unit ?? ''}
        </Typography>
      </Typography>
    );
  },
  Editor: ({ value, config, onChange, autoFocus }) => (
    <TextField
      fullWidth
      autoFocus={autoFocus}
      type="number"
      value={typeof value === 'number' ? value : ''}
      slotProps={{ htmlInput: { min: config?.min, max: config?.max, step: config?.step ?? 1 } }}
      onChange={(event) => {
        const raw = event.target.value;
        onChange(raw === '' ? undefined : Number(raw));
      }}
    />
  ),
  ConfigEditor: ({ config, onChange }) => (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
      <TextField
        fullWidth
        label="单位"
        placeholder="如 %、小时、元"
        value={config?.unit ?? ''}
        onChange={(event) => onChange({ ...config, unit: event.target.value })}
      />
      <TextField
        fullWidth
        label="步长"
        type="number"
        value={config?.step ?? 1}
        onChange={(event) => onChange({ ...config, step: Number(event.target.value) || 1 })}
      />
    </Stack>
  ),
};
