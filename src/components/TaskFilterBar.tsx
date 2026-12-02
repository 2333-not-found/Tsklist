import AddIcon from '@mui/icons-material/Add';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { KeyboardEvent } from 'react';
import { useState } from 'react';

import { newId } from '../domain/registry';
import {
  describeFilter,
  filterKindFor,
  optionsOf,
  type TaskFilter,
} from '../domain/taskQuery';
import type { FieldDef } from '../domain/types';

interface TaskFilterBarProps {
  fields: FieldDef[];
  filters: TaskFilter[];
  onChange(filters: TaskFilter[]): void;
}

/**
 * 筛选条：选一个字段（内容），控件跟着字段类型变（类型）。
 * 同一个字段只保留一个条件，点 chip 的删除或“清除”移除。
 */
export function TaskFilterBar({ fields, filters, onChange }: TaskFilterBarProps) {
  const filterable = fields.filter((field) => !field.hidden && filterKindFor(field) !== null);
  const [fieldId, setFieldId] = useState(filterable[0]?.id ?? '');
  const [text, setText] = useState('');
  const [optionId, setOptionId] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [boolValue, setBoolValue] = useState(true);

  const field = fields.find((item) => item.id === fieldId);
  const kind = field ? filterKindFor(field) : null;

  const resetDraft = () => {
    setText('');
    setOptionId('');
    setMin('');
    setMax('');
    setFrom('');
    setTo('');
  };

  const canAdd = (() => {
    switch (kind) {
      case 'contains':
        return text.trim().length > 0;
      case 'option':
        return optionId !== '';
      case 'numberRange':
        return min !== '' || max !== '';
      case 'dateRange':
        return from !== '' || to !== '';
      case 'boolean':
        return true;
      default:
        return false;
    }
  })();

  const add = () => {
    if (!field || !canAdd) return;
    const id = newId('flt');
    let next: TaskFilter | null = null;
    if (kind === 'contains') next = { id, fieldId: field.id, kind: 'contains', value: text.trim() };
    if (kind === 'option') next = { id, fieldId: field.id, kind: 'option', value: optionId };
    if (kind === 'numberRange') {
      next = {
        id,
        fieldId: field.id,
        kind: 'numberRange',
        min: min === '' ? undefined : Number(min),
        max: max === '' ? undefined : Number(max),
      };
    }
    if (kind === 'dateRange') {
      next = { id, fieldId: field.id, kind: 'dateRange', from: from || undefined, to: to || undefined };
    }
    if (kind === 'boolean') next = { id, fieldId: field.id, kind: 'boolean', value: boolValue };
    if (!next) return;
    onChange([...filters.filter((filter) => filter.fieldId !== field.id), next]);
    resetDraft();
  };

  const enterToAdd = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && canAdd) add();
  };

  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      sx={{
        px: { xs: 2, sm: 3 },
        py: 1.25,
        flexWrap: 'wrap',
        alignItems: 'center',
        bgcolor: 'md.surfaceContainer',
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      <FilterAltOutlinedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
      <Typography variant="caption" color="text.secondary">
        筛选
      </Typography>

      <TextField
        select
        size="small"
        value={fieldId}
        onChange={(event) => {
          setFieldId(event.target.value);
          resetDraft();
        }}
        sx={{ minWidth: 124 }}
      >
        {filterable.map((item) => (
          <MenuItem key={item.id} value={item.id}>
            {item.label}
          </MenuItem>
        ))}
      </TextField>

      {kind === 'contains' && (
        <TextField
          size="small"
          placeholder="包含…"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={enterToAdd}
          sx={{ width: 150 }}
        />
      )}
      {kind === 'option' && field && (
        <TextField
          select
          size="small"
          value={optionId}
          onChange={(event) => setOptionId(event.target.value)}
          sx={{ minWidth: 120 }}
        >
          {optionsOf(field).map((option) => (
            <MenuItem key={option.id} value={option.id}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
      )}
      {kind === 'numberRange' && (
        <>
          <TextField
            size="small"
            type="number"
            placeholder="最小"
            value={min}
            onChange={(event) => setMin(event.target.value)}
            onKeyDown={enterToAdd}
            sx={{ width: 90 }}
          />
          <TextField
            size="small"
            type="number"
            placeholder="最大"
            value={max}
            onChange={(event) => setMax(event.target.value)}
            onKeyDown={enterToAdd}
            sx={{ width: 90 }}
          />
        </>
      )}
      {kind === 'dateRange' && (
        <>
          <TextField
            size="small"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            sx={{ width: 150 }}
          />
          <TextField
            size="small"
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            sx={{ width: 150 }}
          />
        </>
      )}
      {kind === 'boolean' && (
        <TextField
          select
          size="small"
          value={boolValue ? 'true' : 'false'}
          onChange={(event) => setBoolValue(event.target.value === 'true')}
          sx={{ minWidth: 96 }}
        >
          <MenuItem value="true">是</MenuItem>
          <MenuItem value="false">否</MenuItem>
        </TextField>
      )}

      <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={!canAdd} onClick={add}>
        添加
      </Button>

      {filters.map((filter) => {
        const target = fields.find((item) => item.id === filter.fieldId);
        return (
          <Chip
            key={filter.id}
            size="small"
            label={target ? describeFilter(target, filter) : ''}
            onDelete={() => onChange(filters.filter((item) => item.id !== filter.id))}
          />
        );
      })}

      {filters.length > 0 && (
        <Button size="small" onClick={() => onChange([])}>
          清除
        </Button>
      )}
    </Stack>
  );
}
