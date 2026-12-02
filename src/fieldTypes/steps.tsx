import AddIcon from '@mui/icons-material/Add';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useState } from 'react';

import { EmptyValue } from '../components/EmptyValue';
import { newId } from '../domain/registry';
import type { FieldTypeDef } from '../domain/types';

export interface StepValue {
  id: string;
  text: string;
  done: boolean;
}

export function stepsOf(value: unknown): StepValue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is StepValue =>
      Boolean(item) && typeof item === 'object' && typeof (item as StepValue).text === 'string',
  );
}

export function stepStats(value: unknown): { done: number; total: number; percent: number } {
  const steps = stepsOf(value);
  const done = steps.filter((step) => step.done).length;
  const total = steps.length;
  return { done, total, percent: total > 0 ? Math.round((done / total) * 100) : 0 };
}

function progressColor(percent: number): string {
  if (percent >= 100) return 'success.main';
  if (percent > 0) return 'primary.main';
  return 'text.disabled';
}

/**
 * 子步骤：一个任务下可以有多条，勾选圆形按钮即完成，完成的条数就是进度。
 */
export const stepsFieldType: FieldTypeDef = {
  type: 'steps',
  label: '子步骤',
  description: '任务下的清单项，勾选即算完成，进度由完成比例得出',
  inline: true,
  defaultConfig: {},
  createValue: () => [],
  normalize: (raw) => stepsOf(raw).map((step) => ({ ...step, text: step.text.trim() })),
  summarize: (value) => {
    const { done, total } = stepStats(value);
    return total > 0 ? `${done}/${total}` : '';
  },
  Parser: ({ value }) => {
    const { done, total, percent } = stepStats(value);
    if (total === 0) return <EmptyValue />;
    return (
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
        <Box sx={{ width: 52, height: 6, borderRadius: 3, bgcolor: 'action.selected', flexShrink: 0 }}>
          <Box
            sx={{
              width: `${percent}%`,
              height: '100%',
              borderRadius: 3,
              bgcolor: progressColor(percent),
              transition: 'width .2s ease',
            }}
          />
        </Box>
        <Typography variant="caption" color="text.secondary" noWrap>
          {done}/{total}
        </Typography>
      </Stack>
    );
  },
  Editor: ({ value, onChange }) => {
    const steps = stepsOf(value);
    const [draft, setDraft] = useState('');
    const [dragging, setDragging] = useState<number | null>(null);
    const [overIndex, setOverIndex] = useState<number | null>(null);

    const commit = (next: StepValue[]) => onChange(next);
    const add = () => {
      const text = draft.trim();
      if (!text) return;
      commit([...steps, { id: newId('step'), text, done: false }]);
      setDraft('');
    };
    const toggle = (id: string) =>
      commit(steps.map((step) => (step.id === id ? { ...step, done: !step.done } : step)));
    const remove = (id: string) => commit(steps.filter((step) => step.id !== id));
    const move = (from: number, to: number) => {
      if (from === to) return;
      const next = [...steps];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      commit(next);
    };

    return (
      <Stack spacing={0.5}>
        {steps.map((step, index) => (
          <Box
            key={step.id}
            onDragOver={(event) => {
              if (dragging === null) return;
              event.preventDefault();
              setOverIndex(index);
            }}
            onDragLeave={() => setOverIndex((previous) => (previous === index ? null : previous))}
            onDrop={(event) => {
              event.preventDefault();
              if (dragging !== null) move(dragging, index);
              setDragging(null);
              setOverIndex(null);
            }}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.5,
              borderRadius: '8px',
              px: 0.5,
              bgcolor:
                overIndex === index && dragging !== null && dragging !== index
                  ? 'action.hover'
                  : 'transparent',
              transition: 'background-color .12s ease',
            }}
          >
            <Box
              data-step-handle
              draggable
              title="拖动调整顺序"
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', String(index));
                event.dataTransfer.effectAllowed = 'move';
                setDragging(index);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOverIndex(null);
              }}
              sx={{
                display: 'flex',
                alignItems: 'center',
                cursor: 'grab',
                color: 'text.disabled',
                flexShrink: 0,
                '&:hover': { color: 'text.secondary' },
                '@media (hover: none)': { color: 'text.secondary' },
              }}
            >
              <DragIndicatorIcon sx={{ fontSize: 16 }} />
            </Box>
            <IconButton
              size="small"
              aria-label={step.done ? `标记未完成：${step.text}` : `标记完成：${step.text}`}
              onClick={() => toggle(step.id)}
              sx={{ p: 0.25 }}
            >
              {step.done ? (
                <CheckCircleIcon sx={{ fontSize: 18 }} color="success" />
              ) : (
                <RadioButtonUncheckedIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
              )}
            </IconButton>
            <Typography
              variant="body2"
              sx={{
                flex: 1,
                minWidth: 0,
                wordBreak: 'break-word',
                color: step.done ? 'text.secondary' : 'text.primary',
                textDecoration: step.done ? 'line-through' : 'none',
              }}
            >
              {step.text}
            </Typography>
            <Tooltip title="删除步骤">
              <IconButton
                size="small"
                aria-label={`删除步骤：${step.text}`}
                onClick={() => remove(step.id)}
                sx={{ p: 0.25 }}
              >
                <DeleteOutlineIcon sx={{ fontSize: 15 }} />
              </IconButton>
            </Tooltip>
          </Box>
        ))}

        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', mt: steps.length ? 0.5 : 0 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="添加子步骤，回车确认"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                add();
              }
            }}
          />
          <IconButton
            size="small"
            aria-label="添加子步骤"
            disabled={!draft.trim()}
            onClick={add}
          >
            <AddIcon fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>
    );
  },
};
