import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';

import { EmptyValue } from '../components/EmptyValue';
import { formatRepeat, repeatOf, type RepeatValue } from '../domain/repeat';
import type { FieldTypeDef } from '../domain/types';

const DAILY: RepeatValue = { days: 1, hours: 0, minutes: 0 };
const WEEKLY: RepeatValue = { days: 7, hours: 0, minutes: 0 };

type RepeatMode = 'none' | 'daily' | 'weekly' | 'custom';

function modeOf(value: RepeatValue | null): RepeatMode {
  if (!value) return 'none';
  const minutes = value.days * 1440 + value.hours * 60 + value.minutes;
  if (minutes === 0) return 'none';
  if (value.days === 1 && value.hours === 0 && value.minutes === 0) return 'daily';
  if (value.days === 7 && value.hours === 0 && value.minutes === 0) return 'weekly';
  return 'custom';
}

/**
 * 重复：不重复 / 每天 / 每周 / 自定义（天 + 小时 + 分钟）。
 * 任务被标记完成时会据此生成下一份，见 domain/repeat.ts。
 */
export const repeatFieldType: FieldTypeDef = {
  type: 'repeat',
  label: '重复',
  description: '每天 / 每周 / 自定义间隔；任务完成后自动生成下一次',
  defaultConfig: {},
  createValue: () => null,
  normalize: (raw) => repeatOf(raw),
  summarize: (value) => formatRepeat(repeatOf(value)),
  Parser: ({ value }) => {
    const text = formatRepeat(repeatOf(value));
    return text ? <Typography variant="body2">{text}</Typography> : <EmptyValue />;
  },
  Editor: ({ value, onChange }) => {
    const repeat = repeatOf(value);
    // 本地 mode：选择“自定义”时不会被值（例如 1 天）推回“每天”
    const [mode, setMode] = useState<RepeatMode>(() => modeOf(repeat));
    const custom = repeat ?? { days: 1, hours: 0, minutes: 0 };

    const updateCustom = (patch: Partial<RepeatValue>) => {
      const next = { ...custom, ...patch };
      onChange({
        days: Math.max(0, Math.floor(next.days)),
        hours: Math.max(0, Math.floor(next.hours)),
        minutes: Math.max(0, Math.floor(next.minutes)),
      });
    };

    return (
      <Stack spacing={1}>
        <TextField
          select
          size="small"
          label="重复"
          value={mode}
          onChange={(event) => {
            const next = event.target.value as RepeatMode;
            setMode(next);
            if (next === 'none') onChange(null);
            else if (next === 'daily') onChange(DAILY);
            else if (next === 'weekly') onChange(WEEKLY);
            else onChange(custom);
          }}
        >
          <MenuItem value="none">不重复</MenuItem>
          <MenuItem value="daily">每天</MenuItem>
          <MenuItem value="weekly">每周</MenuItem>
          <MenuItem value="custom">自定义</MenuItem>
        </TextField>

        {mode === 'custom' && (
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              type="number"
              label="天"
              value={custom.days}
              onChange={(event) => updateCustom({ days: Number(event.target.value) || 0 })}
              slotProps={{ htmlInput: { min: 0 } }}
            />
            <TextField
              size="small"
              type="number"
              label="小时"
              value={custom.hours}
              onChange={(event) => updateCustom({ hours: Number(event.target.value) || 0 })}
              slotProps={{ htmlInput: { min: 0 } }}
            />
            <TextField
              size="small"
              type="number"
              label="分钟"
              value={custom.minutes}
              onChange={(event) => updateCustom({ minutes: Number(event.target.value) || 0 })}
              slotProps={{ htmlInput: { min: 0 } }}
            />
          </Stack>
        )}
      </Stack>
    );
  },
};
