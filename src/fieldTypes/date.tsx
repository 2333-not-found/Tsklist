import EventIcon from '@mui/icons-material/Event';
import ScheduleIcon from '@mui/icons-material/Schedule';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { EmptyValue } from '../components/EmptyValue';
import { isTaskOverdue } from '../domain/completion';
import { FIELD_IDS } from '../domain/schema';
import type { FieldTypeDef } from '../domain/types';
import { formatDate, formatDateTime, parseDate, parseDateTime, toDateInput, toDateTimeInput } from '../utils/format';

export const dateFieldType: FieldTypeDef = {
  type: 'date',
  label: '日期',
  icon: <EventIcon fontSize="small" />,
  description: '只到天，值形如 2026-12-02',
  defaultConfig: {},
  createValue: () => '',
  normalize: (raw) => {
    const date = parseDate(raw);
    return date ? toDateInput(date) : '';
  },
  summarize: (value) => formatDate(value),
  Parser: ({ value }) => {
    const text = formatDate(value);
    return text ? <Typography variant="body2">{text}</Typography> : <EmptyValue />;
  },
  Editor: ({ value, onChange, autoFocus }) => (
    <TextField
      fullWidth
      autoFocus={autoFocus}
      type="date"
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      slotProps={{ inputLabel: { shrink: true } }}
    />
  ),
};

export const dateTimeFieldType: FieldTypeDef = {
  type: 'datetime',
  label: '日期时间',
  icon: <ScheduleIcon fontSize="small" />,
  description: '精确到分钟，按本地时间存储，不带时区',
  defaultConfig: {},
  createValue: () => '',
  normalize: (raw) => {
    const date = parseDateTime(raw);
    return date ? toDateTimeInput(date) : '';
  },
  summarize: (value) => formatDateTime(value),
  Parser: ({ value, ctx }) => {
    const text = formatDateTime(value);
    if (!text) return <EmptyValue />;
    const overdue = ctx.field.id === FIELD_IDS.due && isTaskOverdue(ctx.task, ctx.fields);
    return (
      <Typography variant="body2" sx={{ color: overdue ? 'error.main' : undefined }}>
        {text}
      </Typography>
    );
  },
  Editor: ({ value, onChange, autoFocus }) => (
    <TextField
      fullWidth
      autoFocus={autoFocus}
      type="datetime-local"
      value={typeof value === 'string' ? value.slice(0, 16) : ''}
      onChange={(event) => onChange(event.target.value)}
      slotProps={{ inputLabel: { shrink: true } }}
    />
  ),
};
