import { describe, expect, it } from 'vitest';

import { seedFields } from '../data/seed';
import { createTask } from './registry';
import {
  createNextOccurrence,
  formatRepeat,
  repeatOf,
  repeatToMinutes,
} from './repeat';
import { FIELD_IDS } from './schema';

describe('重复规则', () => {
  it('格式化成每天 / 每周 / 自定义', () => {
    expect(formatRepeat({ days: 1, hours: 0, minutes: 0 })).toBe('每天');
    expect(formatRepeat({ days: 7, hours: 0, minutes: 0 })).toBe('每周');
    expect(formatRepeat({ days: 2, hours: 1, minutes: 0 })).toBe('每 2 天 1 小时');
    expect(formatRepeat({ days: 0, hours: 0, minutes: 0 })).toBe('');
    expect(formatRepeat(null)).toBe('');
  });

  it('宽松读取与分钟换算', () => {
    expect(repeatOf({ days: '2', hours: '1' })).toEqual({ days: 2, hours: 1, minutes: 0 });
    expect(repeatOf(null)).toBeNull();
    expect(repeatToMinutes({ days: 2, hours: 1, minutes: 0 })).toBe(2 * 1440 + 60);
  });

  it('生成下一份时平移时间、重置状态与子步骤', () => {
    const task = createTask('t_1', seedFields, {
      [FIELD_IDS.title]: '测试任务',
      [FIELD_IDS.status]: 'done',
      [FIELD_IDS.start]: '2026-12-01T09:00',
      [FIELD_IDS.due]: '2026-12-12T18:00',
      [FIELD_IDS.tags]: ['a', 'b'],
      [FIELD_IDS.steps]: [
        { id: 's1', text: '第一步', done: true },
        { id: 's2', text: '第二步', done: true },
      ],
    });

    const next = createNextOccurrence(task, { days: 2, hours: 1, minutes: 0 }, seedFields, new Date('2026-12-02T00:00'));
    expect(next.id).not.toBe(task.id);
    expect(next.values[FIELD_IDS.start]).toBe('2026-12-03T10:00');
    expect(next.values[FIELD_IDS.due]).toBe('2026-12-14T19:00');
    expect(next.values[FIELD_IDS.title]).toBe('测试任务');
    expect(next.values[FIELD_IDS.tags]).toEqual(['a', 'b']);
    expect(next.values[FIELD_IDS.status]).toBe('todo');

    const steps = next.values[FIELD_IDS.steps] as { id: string; text: string; done: boolean }[];
    expect(steps.map((step) => [step.text, step.done])).toEqual([
      ['第一步', false],
      ['第二步', false],
    ]);
    expect(steps[0].id).not.toBe('s1');
  });

  it('平移后仍然过期就继续叠加，直到不早于当前时间', () => {
    const task = createTask('t_3', seedFields, {
      [FIELD_IDS.title]: '过期任务',
      [FIELD_IDS.start]: '2026-12-01T09:00',
      [FIELD_IDS.due]: '2026-12-02T18:00',
    });

    const next = createNextOccurrence(
      task,
      { days: 1, hours: 0, minutes: 0 },
      seedFields,
      new Date('2026-12-10T12:00'),
    );
    // 09:00 的那次仍早于 12:00，所以落到 12-11
    expect(next.values[FIELD_IDS.start]).toBe('2026-12-11T09:00');
    expect(next.values[FIELD_IDS.due]).toBe('2026-12-12T18:00');
  });

  it('原本没填的时间保持为空', () => {
    const task = createTask('t_2', seedFields, { [FIELD_IDS.title]: '没有日期' });
    const next = createNextOccurrence(task, { days: 1, hours: 0, minutes: 0 }, seedFields);
    expect(next.values[FIELD_IDS.start]).toBe('');
    expect(next.values[FIELD_IDS.due]).toBe('');
  });
});
