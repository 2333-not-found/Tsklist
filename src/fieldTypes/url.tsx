import PublicIcon from '@mui/icons-material/Public';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';

import { EmptyValue } from '../components/EmptyValue';
import type { FieldTypeDef } from '../domain/types';

function normalizeUrl(raw: string): string {
  const text = raw.trim();
  if (!text) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(text)) return text;
  return `https://${text}`;
}

export const urlFieldType: FieldTypeDef = {
  type: 'url',
  label: '链接',
  icon: <PublicIcon fontSize="small" />,
  description: '网页或其它外部地址',
  defaultConfig: { placeholder: 'https://' },
  createValue: () => '',
  normalize: (raw) => (typeof raw === 'string' ? normalizeUrl(raw) : ''),
  validate: (value) => {
    if (!value) return null;
    try {
      const url = new URL(String(value));
      return ['http:', 'https:', 'mailto:'].includes(url.protocol) ? null : '目前只支持 http/https/mailto';
    } catch {
      return '链接格式不正确';
    }
  },
  summarize: (value) => (typeof value === 'string' ? value : ''),
  Parser: ({ value }) => {
    const text = typeof value === 'string' ? value : '';
    if (!text) return <EmptyValue />;
    return (
      <Link
        href={text}
        target="_blank"
        rel="noreferrer noopener"
        underline="hover"
        variant="body2"
        sx={{ wordBreak: 'break-all' }}
      >
        {text}
      </Link>
    );
  },
  Editor: ({ value, config, onChange, autoFocus }) => (
    <TextField
      fullWidth
      autoFocus={autoFocus}
      type="url"
      placeholder={config?.placeholder ?? undefined}
      value={typeof value === 'string' ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      onBlur={(event) => onChange(normalizeUrl(event.target.value))}
    />
  ),
};
