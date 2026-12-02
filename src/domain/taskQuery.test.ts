import { describe, expect, it } from 'vitest';

import { seedFields } from '../data/seed';
import { createFieldDef, createTask } from './registry';
import { FIELD_IDS } from './schema';
import { filterTasks, sortTasks, type TaskFilter } from './taskQuery';
import type { Task } from './types';

const fields = seedFields;
const field = (id: string) => fields.find((item) => item.id === id)!;
const scoreField = createFieldDef({ id: 'score', type: 'number', label: '评分', order: 999 });
const fieldsWithScore = [...fields, scoreField];

function task(id: string, values: Record<string, unknown>): Task {
  return createTask(id, fields, values);
}

describe('全部任务的排序', () => {
  it('单选字段按选项定义的顺序排序', () => {
    const tasks = [
      task('a', { [FIELD_IDS.title]: 'A', [FIELD_IDS.status]: 'done' }),
      task('b', { [FIELD_IDS.title]: 'B', [FIELD_IDS.status]: 'todo' }),
      task('c', { [FIELD_IDS.title]: 'C', [FIELD_IDS.status]: 'doing' }),
    ];
    expect(sortTasks(tasks, field(FIELD_IDS.status), 'asc').map((item) => item.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(sortTasks(tasks, field(FIELD_IDS.status), 'desc').map((item) => item.id)).toEqual([
      'a',
      'c',
      'b',
    ]);
  });

  it('空值永远排在最后', () => {
    const tasks = [
      task('a', { [FIELD_IDS.title]: 'A' }),
      task('b', { [FIELD_IDS.title]: 'B', [FIELD_IDS.due]: '2026-12-01T10:00' }),
      task('c', { [FIELD_IDS.title]: 'C', [FIELD_IDS.due]: '2026-11-01T10:00' }),
    ];
    expect(sortTasks(tasks, field(FIELD_IDS.due), 'asc').map((item) => item.id)).toEqual([
      'c',
      'b',
      'a',
    ]);
    expect(sortTasks(tasks, field(FIELD_IDS.due), 'desc').map((item) => item.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });
});

describe('全部任务的筛选', () => {
  const tasks = [
    task('a', {
      [FIELD_IDS.title]: '整理 nginx 部署',
      [FIELD_IDS.status]: 'done',
      score: 80,
      [FIELD_IDS.due]: '2026-12-03T10:00',
    }),
    task('b', {
      [FIELD_IDS.title]: '实现甘特图',
      [FIELD_IDS.status]: 'doing',
      score: 40,
      [FIELD_IDS.due]: '2026-12-08T10:00',
    }),
  ];

  const filters: TaskFilter[] = [
    { id: 'f1', fieldId: FIELD_IDS.title, kind: 'contains', value: 'nginx' },
  ];

  it('文本包含匹配', () => {
    expect(filterTasks(tasks, fields, filters).map((item) => item.id)).toEqual(['a']);
  });

  it('单选匹配', () => {
    const result = filterTasks(tasks, fields, [
      { id: 'f2', fieldId: FIELD_IDS.status, kind: 'option', value: 'doing' },
    ]);
    expect(result.map((item) => item.id)).toEqual(['b']);
  });

  it('数值区间与日期区间', () => {
    expect(
      filterTasks(tasks, fieldsWithScore, [
        { id: 'f3', fieldId: 'score', kind: 'numberRange', min: 60 },
      ]).map((item) => item.id),
    ).toEqual(['a']);
    expect(
      filterTasks(tasks, fields, [
        {
          id: 'f4',
          fieldId: FIELD_IDS.due,
          kind: 'dateRange',
          from: '2026-12-05',
          to: '2026-12-31',
        },
      ]).map((item) => item.id),
    ).toEqual(['b']);
  });
});
