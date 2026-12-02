import AddIcon from '@mui/icons-material/Add';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import Autocomplete from '@mui/material/Autocomplete';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useState } from 'react';

import { EmptyValue } from '../components/EmptyValue';
import type { FieldTypeDef } from '../domain/types';

function toTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0);
}

export const tagsFieldType: FieldTypeDef = {
  type: 'tags',
  label: '标签',
  icon: <LocalOfferOutlinedIcon fontSize="small" />,
  description: '从已有标签里选，也可以新建',
  defaultConfig: {},
  createValue: () => [],
  normalize: (raw) => toTags(raw).map((tag) => tag.trim()),
  summarize: (value) => toTags(value).join('、'),
  Parser: ({ value }) => {
    const tags = toTags(value);
    if (tags.length === 0) return <EmptyValue />;
    return (
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {tags.map((tag) => (
          <Chip key={tag} size="small" label={tag} variant="outlined" />
        ))}
      </Stack>
    );
  },
  Editor: ({ value, ctx, onChange, autoFocus }) => {
    const selected = toTags(value);
    const [draft, setDraft] = useState('');

    const known = new Set(selected);
    for (const task of ctx.tasks) {
      for (const tag of toTags(task.values[ctx.field.id])) known.add(tag);
    }
    const options = [...known].sort((a, b) => a.localeCompare(b, 'zh-CN'));

    const addTag = () => {
      const tag = draft.trim();
      if (!tag) return;
      if (!selected.includes(tag)) onChange([...selected, tag]);
      setDraft('');
    };

    return (
      <Stack spacing={1}>
        <Autocomplete
          multiple
          autoFocus={autoFocus}
          options={options}
          value={selected}
          onChange={(_, next) => onChange(toTags(next))}
          renderTags={(tags, getTagProps) =>
            tags.map((tag, index) => {
              const { key, ...tagProps } = getTagProps({ index });
              return <Chip key={key} size="small" label={tag} variant="outlined" {...tagProps} />;
            })
          }
          renderInput={(params) => <TextField {...params} placeholder="选择已有标签" />}
          noOptionsText="还没有已有标签，直接在下面新建"
        />
        <Stack direction="row" spacing={1}>
          <TextField
            size="small"
            fullWidth
            placeholder="新标签名称"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addTag();
              }
            }}
          />
          <Button
            size="small"
            variant="outlined"
            sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            startIcon={<AddIcon />}
            disabled={!draft.trim()}
            onClick={addTag}
          >
            新建
          </Button>
        </Stack>
      </Stack>
    );
  },
};
