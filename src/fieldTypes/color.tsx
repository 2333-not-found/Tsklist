import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';

import { EmptyValue } from '../components/EmptyValue';
import { TASK_COLORS, normalizeHex, resolveTaskColor } from '../domain/taskColor';
import type { FieldTypeDef } from '../domain/types';

function Dot({ color }: { color: string }) {
  return <Box sx={{ width: 12, height: 12, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />;
}

/**
 * 颜色：内部统一存 6 位十六进制（#RRGGBB），
 * 预定义色只是常用值；也可以取色板或直接输入。
 */
export const colorFieldType: FieldTypeDef = {
  type: 'color',
  label: '颜色',
  description: '任务标记色（#RRGGBB），影响列表标题、甘特图标题和依赖图节点',
  defaultConfig: {},
  createValue: () => '',
  normalize: (raw) => normalizeHex(raw) ?? '',
  summarize: (value) => {
    const hex = resolveTaskColor(value);
    return hex ? (TASK_COLORS.find((preset) => preset.hex === hex)?.label ?? hex) : '';
  },
  Parser: ({ value }) => {
    const hex = resolveTaskColor(value);
    if (!hex) return <EmptyValue />;
    const preset = TASK_COLORS.find((item) => item.hex === hex);
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Dot color={hex} />
        <Typography variant="body2">{preset?.label ?? hex}</Typography>
      </Stack>
    );
  },
  Editor: ({ value, onChange }) => {
    const current = resolveTaskColor(value) ?? '';
    const [draft, setDraft] = useState(current);

    const commitDraft = () => {
      const hex = normalizeHex(draft);
      if (hex) {
        onChange(hex);
        setDraft(hex);
      } else {
        setDraft(current);
      }
    };

    const setHex = (hex: string) => {
      onChange(hex);
      setDraft(hex);
    };

    return (
      <Stack spacing={1.25}>
        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
          <Chip
            size="small"
            label="无"
            variant={current ? 'outlined' : 'filled'}
            onClick={() => {
              onChange('');
              setDraft('');
            }}
          />
          {TASK_COLORS.map((preset) => (
            <Chip
              key={preset.id}
              size="small"
              label={preset.label}
              icon={<Dot color={preset.hex} />}
              variant={current === preset.hex ? 'filled' : 'outlined'}
              onClick={() => setHex(preset.hex)}
            />
          ))}
        </Stack>

        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <Box
            component="input"
            type="color"
            aria-label="取色板"
            value={current || '#6750A4'}
            onChange={(event) => setHex(event.target.value.toUpperCase())}
            sx={{
              width: 48,
              height: 36,
              p: 0,
              border: 1,
              borderColor: 'divider',
              borderRadius: '8px',
              bgcolor: 'transparent',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          />
          <TextField
            size="small"
            label="十六进制"
            placeholder="#6750A4"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitDraft();
              }
            }}
            sx={{ width: 150 }}
          />
          <Button
            size="small"
            variant="outlined"
            disabled={!normalizeHex(draft)}
            onClick={commitDraft}
          >
            应用
          </Button>
        </Stack>
      </Stack>
    );
  },
};
