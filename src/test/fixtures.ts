import { seedFields } from '../data/seed';
import { createTask } from '../domain/registry';
import { FIELD_IDS } from '../domain/schema';
import type { Task } from '../domain/types';
import type { AttachmentValue } from '../fieldTypes/attachment';
import type { StepValue } from '../fieldTypes/steps';

function stepList(items: [string, boolean][]): StepValue[] {
  return items.map(([text, done], index) => ({ id: `step_${index}`, text, done }));
}

const sketchSvg = encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="200">' +
    '<rect width="100%" height="100%" fill="#6750A4"/>' +
    '<text x="24" y="110" fill="#ffffff" font-size="22" font-family="sans-serif">字段设计草图</text>' +
    '</svg>',
);
const deployMarkdown = encodeURIComponent(
  '# 部署说明\n\n1. `pnpm build`\n2. 把 `dist/` 拷到 `/var/www/tsklist/`\n3. nginx 开启 gzip\n',
);
const files: AttachmentValue[] = [
  {
    id: 'att_demo_1',
    name: '字段设计草图.svg',
    size: sketchSvg.length,
    mime: 'image/svg+xml',
    url: `data:image/svg+xml;charset=utf-8,${sketchSvg}`,
  },
  {
    id: 'att_demo_2',
    name: '部署说明.md',
    size: deployMarkdown.length,
    mime: 'text/markdown',
    url: `data:text/markdown;charset=utf-8,${deployMarkdown}`,
  },
];

function fixtureTask(id: string, values: Record<string, unknown>, minutesAgo = 0): Task {
  const task = createTask(id, seedFields, values);
  const timestamp = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  return { ...task, createdAt: timestamp, updatedAt: timestamp };
}

/** 仅测试用：App 的 API 被 mock 成“已初始化”的用户，用这些任务渲染 */
export const testTasks: Task[] = [
  fixtureTask(
    't_001',
    {
      [FIELD_IDS.title]: '重做个人待办工具前端',
      [FIELD_IDS.status]: 'doing',
      [FIELD_IDS.start]: '2026-12-01T09:00',
      [FIELD_IDS.due]: '2026-12-12T18:00',
      [FIELD_IDS.color]: '#8E24AA',
      [FIELD_IDS.repeat]: { days: 2, hours: 1, minutes: 0 },
      [FIELD_IDS.steps]: stepList([
        ['抽出字段注册表', true],
        ['属性面板支持 Parser / Editor', true],
        ['甘特图视图', false],
        ['依赖图视图', false],
      ]),
      [FIELD_IDS.tags]: ['前端', '设计', 'Material 3'],
      [FIELD_IDS.notes]: '核心原则：一切皆字段。\n字段类型 = 数据规则 + Parser + Editor。',
      [FIELD_IDS.attachments]: files,
    },
    18,
  ),
  fixtureTask(
    't_002',
    {
      [FIELD_IDS.title]: '调研字段 parser 与 editor 的拆分方式',
      [FIELD_IDS.status]: 'doing',
      [FIELD_IDS.start]: '2026-12-02T10:00',
      [FIELD_IDS.due]: '2026-12-05T12:00',
      [FIELD_IDS.steps]: stepList([
        ['读一遍 MUI 表单文档', true],
        ['写 Parser / Editor 契约', true],
        ['整理 ConfigEditor 方案', false],
      ]),
      [FIELD_IDS.tags]: ['调研'],
      [FIELD_IDS.blockedBy]: ['t_001'],
    },
    95,
  ),
  fixtureTask(
    't_003',
    {
      [FIELD_IDS.title]: '整理 nginx 静态部署清单',
      [FIELD_IDS.status]: 'done',
      [FIELD_IDS.due]: '2026-12-03T10:00',
      [FIELD_IDS.color]: '#43A047',
      [FIELD_IDS.steps]: stepList([
        ['整理 nginx 子目录配置', true],
        ['验证相对路径加载', true],
      ]),
      [FIELD_IDS.tags]: ['部署'],
    },
    60 * 26,
  ),
  fixtureTask(
    't_004',
    {
      [FIELD_IDS.title]: '买一台 27 寸 4K 显示器',
      [FIELD_IDS.status]: 'todo',
      [FIELD_IDS.due]: '2026-12-20T20:00',
      [FIELD_IDS.tags]: ['生活'],
    },
    60 * 3,
  ),
  fixtureTask(
    't_005',
    {
      [FIELD_IDS.title]: '每周复盘',
      [FIELD_IDS.status]: 'todo',
      [FIELD_IDS.due]: '2026-12-07T21:00',
      [FIELD_IDS.tags]: ['习惯'],
    },
    120,
  ),
  fixtureTask(
    't_006',
    {
      [FIELD_IDS.title]: '设计字段注册表',
      [FIELD_IDS.status]: 'done',
      [FIELD_IDS.start]: '2026-11-28T09:00',
      [FIELD_IDS.due]: '2026-11-30T18:00',
      [FIELD_IDS.steps]: stepList([
        ['确定字段 id 契约', true],
        ['整理种子数据', true],
      ]),
      [FIELD_IDS.tags]: ['设计'],
      [FIELD_IDS.blockedBy]: ['t_002'],
    },
    60 * 30,
  ),
  fixtureTask(
    't_007',
    {
      [FIELD_IDS.title]: '实现甘特图视图',
      [FIELD_IDS.status]: 'doing',
      [FIELD_IDS.start]: '2026-12-02T09:00',
      [FIELD_IDS.due]: '2026-12-08T18:00',
      [FIELD_IDS.color]: '#43A047',
      [FIELD_IDS.steps]: stepList([
        ['天 / 周 / 月颗粒度', true],
        ['拖动排期与改时间', true],
        ['移动端适配', false],
      ]),
      [FIELD_IDS.tags]: ['前端', '甘特'],
      [FIELD_IDS.blockedBy]: ['t_006'],
    },
    60 * 8,
  ),
  fixtureTask(
    't_008',
    {
      [FIELD_IDS.title]: '实现依赖图视图',
      [FIELD_IDS.status]: 'doing',
      [FIELD_IDS.start]: '2026-12-03T09:00',
      [FIELD_IDS.due]: '2026-12-10T18:00',
      [FIELD_IDS.color]: '#1E88E5',
      [FIELD_IDS.steps]: stepList([
        ['分层布局与交叉优化', true],
        ['拖拽节点与连线', false],
        ['移动端紧凑模式', false],
      ]),
      [FIELD_IDS.tags]: ['前端', '图'],
      [FIELD_IDS.blockedBy]: ['t_006'],
    },
    60 * 2,
  ),
  fixtureTask(
    't_009',
    {
      [FIELD_IDS.title]: '接后端持久化',
      [FIELD_IDS.status]: 'todo',
      [FIELD_IDS.start]: '2026-12-15T09:00',
      [FIELD_IDS.due]: '2026-12-25T18:00',
      [FIELD_IDS.tags]: ['后端', 'SQL'],
      [FIELD_IDS.blockedBy]: ['t_007', 't_008'],
    },
    60 * 5,
  ),
];
