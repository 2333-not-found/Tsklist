import CheckIcon from '@mui/icons-material/Check';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useState } from 'react';

import { getFieldType } from '../domain/registry';
import type { FieldContext, FieldDef, FieldId, Task } from '../domain/types';

interface PropertyRowProps {
  task: Task;
  field: FieldDef;
  ctx: FieldContext;
  onChange(fieldId: FieldId, value: unknown): void;
}

export function PropertyRow({ task, field, ctx, onChange }: PropertyRowProps) {
  const [editing, setEditing] = useState(false);
  const type = getFieldType(field.type);
  const value = task.values[field.id];
  const inline = Boolean(type.inline);
  const isEditing = inline || editing;

  const Parser = type.Parser;
  const Editor = type.Editor;

  return (
    <Box
      onKeyDown={(event) => {
        if (event.key === 'Escape') setEditing(false);
      }}
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: '1fr auto', sm: '160px 1fr auto' },
        alignItems: inline ? 'flex-start' : 'center',
        columnGap: 2,
        rowGap: 0.75,
        px: { xs: 1, sm: 1.5 },
        py: 1.25,
        borderRadius: '12px',
        transition: 'background-color .15s ease',
        '&:hover': { bgcolor: 'action.hover' },
        '&:hover .property-row-actions': { opacity: 1 },
      }}
    >
      <Tooltip title={field.hint ?? type.label} placement="top-start">
        <Typography
          component="span"
          variant="body2"
          color={field.primary ? 'text.primary' : 'text.secondary'}
          sx={{
            fontWeight: field.primary ? 600 : 400,
            cursor: 'pointer',
            wordBreak: 'break-word',
            display: 'flex',
            alignItems: 'center',
            gap: 0.75,
          }}
          onClick={() => {
            if (!inline) setEditing(true);
          }}
        >
          {field.label}
          {field.primary && <Chip size="small" label="标题" sx={{ height: 18, fontSize: 11 }} />}
        </Typography>
      </Tooltip>

      <Box sx={{ gridColumn: { xs: '1 / -1', sm: 'auto' }, minWidth: 0 }}>
        {isEditing ? (
          <Editor
            value={value}
            config={field.config}
            ctx={ctx}
            autoFocus={!inline}
            onChange={(next) => onChange(field.id, next)}
          />
        ) : (
          <Parser value={value} config={field.config} ctx={ctx} />
        )}
      </Box>

      <Box
        className="property-row-actions"
        sx={{
          display: 'flex',
          alignItems: 'center',
          opacity: editing ? 1 : { xs: 1, md: 0 },
          transition: 'opacity .15s ease',
          gridRow: { xs: 1, sm: 'auto' },
          gridColumn: { xs: 2, sm: 'auto' },
        }}
      >
        {!inline && (editing ? (
          <Tooltip title="完成">
            <IconButton size="small" aria-label={`完成编辑${field.label}`} onClick={() => setEditing(false)}>
              <CheckIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        ) : (
          <Tooltip title="编辑">
            <IconButton
              size="small"
              aria-label={`编辑${field.label}`}
              onClick={() => setEditing(true)}
            >
              <EditOutlinedIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        ))}
      </Box>
    </Box>
  );
}
