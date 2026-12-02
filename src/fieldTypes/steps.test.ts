import { describe, expect, it } from 'vitest';

import { stepStats, stepsOf } from './steps';

describe('子步骤', () => {
  it('统计完成数量与百分比', () => {
    expect(
      stepStats([
        { id: '1', text: 'A', done: true },
        { id: '2', text: 'B', done: false },
        { id: '3', text: 'C', done: true },
      ]),
    ).toEqual({ done: 2, total: 3, percent: 67 });
  });

  it('空值或非法值回落为空数组', () => {
    expect(stepsOf(undefined)).toEqual([]);
    expect(stepsOf('oops')).toEqual([]);
    expect(stepStats([]).percent).toBe(0);
  });
});
