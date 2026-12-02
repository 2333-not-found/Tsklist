import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';

import type { FieldTypeDef } from '../domain/types';

export const booleanFieldType: FieldTypeDef = {
  type: 'checkbox',
  label: '开关',
  icon: <CheckBoxOutlineBlankIcon fontSize="small" />,
  description: '是/否两态，如“已完成”“已归档”',
  defaultConfig: { trueLabel: '是', falseLabel: '否' },
  createValue: () => false,
  normalize: (raw) => raw === true || raw === 'true' || raw === 1,
  summarize: (value, config) => (value ? (config?.trueLabel ?? '是') : (config?.falseLabel ?? '否')),
  Parser: ({ value, config }) =>
    value ? (
      <Chip size="small" color="success" label={config?.trueLabel ?? '是'} />
    ) : (
      <Chip size="small" variant="outlined" label={config?.falseLabel ?? '否'} />
    ),
  Editor: ({ value, config, onChange }) => (
    <FormControlLabel
      sx={{ ml: 0 }}
      control={<Switch checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />}
      label={value ? (config?.trueLabel ?? '是') : (config?.falseLabel ?? '否')}
    />
  ),
};
