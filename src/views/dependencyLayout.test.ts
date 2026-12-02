import { describe, expect, it } from 'vitest';

import {
  GAP_X,
  GAP_Y,
  NODE_HEIGHT,
  NODE_WIDTH,
  collectAncestors,
  countCrossings,
  createsCycle,
  layoutDependencies,
} from './dependencyLayout';

describe('依赖图布局', () => {
  it('按最长路径分层，节点从左到右排开', () => {
    const layout = layoutDependencies(
      ['a', 'b', 'c'],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ],
    );

    expect(layout.levels).toEqual([['a'], ['b'], ['c']]);
    expect(layout.nodes.find((node) => node.id === 'a')?.x).toBe(0);
    expect(layout.nodes.find((node) => node.id === 'b')?.x).toBe(NODE_WIDTH + GAP_X);
    expect(layout.width).toBe(3 * NODE_WIDTH + 2 * GAP_X);
    expect(layout.height).toBe(NODE_HEIGHT);
  });

  it('分叉与汇合时，同层节点纵向居中并留出间距', () => {
    const layout = layoutDependencies(
      ['a', 'b', 'c', 'd'],
      [
        { from: 'a', to: 'b' },
        { from: 'a', to: 'c' },
        { from: 'b', to: 'd' },
        { from: 'c', to: 'd' },
      ],
    );

    expect(layout.levels.map((group) => group.length)).toEqual([1, 2, 1]);
    const b = layout.nodes.find((node) => node.id === 'b')!;
    const c = layout.nodes.find((node) => node.id === 'c')!;
    expect(c.y - b.y).toBe(NODE_HEIGHT + GAP_Y);
    expect(layout.height).toBe(2 * NODE_HEIGHT + GAP_Y);
  });

  it('识别循环依赖，并且不会卡死', () => {
    const layout = layoutDependencies(
      ['a', 'b'],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'a' },
      ],
    );

    expect(layout.cycles.sort()).toEqual(['a', 'b']);
    expect(layout.nodes).toHaveLength(2);
  });

  it('忽略不存在的任务、自引用和重复边', () => {
    const layout = layoutDependencies(
      ['a', 'b'],
      [
        { from: 'a', to: 'a' },
        { from: 'a', to: 'b' },
        { from: 'a', to: 'b' },
        { from: 'ghost', to: 'b' },
      ],
    );

    expect(layout.edges).toEqual([{ from: 'a', to: 'b' }]);
  });

  it('自动排序后相邻层之间没有交叉线', () => {
    const layout = layoutDependencies(
      ['a', 'b', 'c', 'd'],
      [
        { from: 'a', to: 'd' },
        { from: 'b', to: 'c' },
      ],
    );

    expect(countCrossings(layout.levels, layout.edges)).toBe(0);
  });

  it('新增依赖前能判断会不会成环', () => {
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
    ];
    expect(createsCycle(edges, 'c', 'a')).toBe(true);
    expect(createsCycle(edges, 'a', 'c')).toBe(false);
    expect(createsCycle(edges, 'a', 'a')).toBe(true);
  });

  it('跨层的长边会经过虚拟节点，避免直接穿过中间层', () => {
    const layout = layoutDependencies(
      ['a', 'b', 'c'],
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'a', to: 'c' },
      ],
    );

    expect(layout.routes['a->c']).toHaveLength(3);
    expect(layout.levels).toEqual([['a'], ['b'], ['c']]);
    expect(layout.height).toBe(2 * NODE_HEIGHT + GAP_Y);
  });

  it('收集祖先时在已完成任务处停下（包含它）', () => {
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'd' },
    ];
    const completed = new Set(['c']);
    expect([...collectAncestors(edges, 'd', (id) => completed.has(id))].sort()).toEqual([
      'c',
      'd',
    ]);
    // 从已完成节点本身悬停时，继续往上找它的前置
    expect([...collectAncestors(edges, 'c', (id) => completed.has(id))].sort()).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});
