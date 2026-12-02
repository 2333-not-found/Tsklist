import NotesIcon from '@mui/icons-material/Notes';
import ShortTextIcon from '@mui/icons-material/ShortText';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';

import { EmptyValue } from '../components/EmptyValue';
import { Markdown } from '../components/Markdown';
import type { FieldTypeDef } from '../domain/types';

export const textFieldType: FieldTypeDef = {
  type: 'text',
  label: '单行文本',
  icon: <ShortTextIcon fontSize="small" />,
  description: '标题、名称、短说明',
  defaultConfig: { placeholder: '' },
  createValue: () => '',
  normalize: (raw) => (raw == null ? '' : String(raw)),
  summarize: (value) => (typeof value === 'string' ? value : ''),
  Parser: ({ value }) => {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return <EmptyValue />;
    return (
      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
        {text}
      </Typography>
    );
  },
  Editor: ({ value, config, onChange, autoFocus }) => (
    <TextField
      fullWidth
      autoFocus={autoFocus}
      placeholder={config?.placeholder || undefined}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
      }}
    />
  ),
  ConfigEditor: ({ config, onChange }) => (
    <TextField
      fullWidth
      label="输入框占位提示"
      value={config?.placeholder ?? ''}
      onChange={(event) => onChange({ ...config, placeholder: event.target.value })}
    />
  ),
};

export const longTextFieldType: FieldTypeDef = {
  type: 'longtext',
  label: '多行文本',
  icon: <NotesIcon fontSize="small" />,
  description: '备注、描述、Markdown 原文',
  defaultConfig: { placeholder: '', rows: 4 },
  createValue: () => '',
  normalize: (raw) => (raw == null ? '' : String(raw)),
  summarize: (value) => (typeof value === 'string' ? value : ''),
  Parser: ({ value }) => {
    const text = typeof value === 'string' ? value.trim() : '';
    if (!text) return <EmptyValue />;
    return <Markdown source={text} />;
  },
  Editor: ({ value, config, onChange, autoFocus }) => (
    <TextField
      fullWidth
      autoFocus={autoFocus}
      multiline
      minRows={config?.rows ?? 4}
      placeholder={config?.placeholder || undefined}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
};
