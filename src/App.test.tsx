import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import App from './App';
import { api } from './api/client';
import { seedFields } from './data/seed';
import { testTasks } from './test/fixtures';

vi.mock('./api/client', () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  attachmentUrl: (id: string) => `http://localhost/api/attachments/${id}`,
  api: {
    me: vi.fn(async () => ({ user: { username: 'tester' } })),
    getState: vi.fn(),
    saveState: vi.fn(async () => ({ ok: true })),
    login: vi.fn(),
    logout: vi.fn(async () => ({ ok: true })),
    changePassword: vi.fn(async () => ({ ok: true })),
    uploadAttachment: vi.fn(),
  },
}));

vi.mocked(api.getState).mockResolvedValue({
  seeded: true,
  fields: seedFields,
  tasks: structuredClone(testTasks),
  preferences: {},
});

async function renderApp() {
  const result = render(<App />);
  await screen.findByRole('tab', { name: '全部任务' });
  return result;
}

describe('视图与属性面板', () => {
  it('默认选中“全部任务”，点击任务行从右侧打开属性面板', async () => {
    const user = userEvent.setup();
    await renderApp();

    expect(screen.getByRole('tab', { name: '全部任务', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '甘特图' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '打开任务 重做个人待办工具前端' }));

    const panel = await screen.findByRole('heading', { name: '重做个人待办工具前端' });
    expect(panel).toBeInTheDocument();
    const region = screen.getByRole('region', { name: '任务属性面板' });
    for (const label of [
      '任务描述',
      '状态',
      '子步骤',
      '开始时间',
      '截止时间',
      '重复',
      '颜色',
      '备注',
      '标签',
      '附件',
      '前置任务',
    ]) {
      expect(within(region).getByText(label)).toBeInTheDocument();
    }
  });

  it('面板里编辑文本字段后，标题同步更新', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '打开任务 重做个人待办工具前端' }));
    await user.click(screen.getByRole('button', { name: '编辑任务描述' }));

    const input = screen.getByPlaceholderText('要做什么？');
    await user.clear(input);
    await user.type(input, '新的任务标题');

    expect(screen.getByRole('heading', { name: '新的任务标题' })).toBeInTheDocument();
    expect(screen.getAllByText('新的任务标题').length).toBeGreaterThan(1);
  });

  it('甘特图按开始/截止字段画出时间条，点击时间条打开面板', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('tab', { name: '甘特图' }));

    const bar = screen.getByRole('button', { name: '打开任务 重做个人待办工具前端' });
    await user.click(bar);

    expect(screen.getByRole('heading', { name: '重做个人待办工具前端' })).toBeInTheDocument();
    // 只有截止时间的任务也画在时间轴上，开始侧标记为未设置
    expect(screen.getAllByText(/未设置开始/).length).toBeGreaterThan(0);
  });

  it('关闭按钮收起属性面板', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '打开任务 重做个人待办工具前端' }));
    await user.click(screen.getByRole('button', { name: '关闭属性面板' }));

    expect(screen.queryByRole('heading', { name: '重做个人待办工具前端' })).not.toBeInTheDocument();
  });

  it('依赖图按前置字段画箭头，点击节点打开面板', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('tab', { name: '依赖图' }));
    expect(screen.getByText(/9 个任务 · 6 条依赖/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '打开任务 接后端持久化' }));
    expect(screen.getByRole('heading', { name: '接后端持久化' })).toBeInTheDocument();
  });

  it('新建任务先弹对话框，只填任务描述，确认后进列表', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '新建任务' }));
    const dialog = screen.getByRole('dialog', { name: '新建任务' });
    const input = within(dialog).getByRole('textbox', { name: /任务描述/ });
    await user.type(input, '写周报');
    await user.click(within(dialog).getByRole('button', { name: '确定' }));

    expect(screen.getByText('写周报')).toBeInTheDocument();
    // 确认后只进列表，不自动打开属性面板
    expect(screen.queryByRole('heading', { name: '写周报' })).not.toBeInTheDocument();
  });

  it('AppBar 里可以按字段排序并切换方向', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('combobox', { name: '排序' }));
    await user.click(screen.getByRole('option', { name: '状态' }));

    let rows = screen.getAllByRole('button', { name: /^打开任务 / });
    expect(rows[0]).toHaveAccessibleName('打开任务 买一台 27 寸 4K 显示器');

    await user.click(screen.getByRole('button', { name: '切换排序方向' }));
    rows = screen.getAllByRole('button', { name: /^打开任务 / });
    expect(rows[0]).toHaveAccessibleName('打开任务 整理 nginx 静态部署清单');
  });

  it('在新建任务对话框里按回车会提交并关闭', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '新建任务' }));
    const dialog = screen.getByRole('dialog', { name: '新建任务' });
    await user.type(within(dialog).getByRole('textbox', { name: /任务描述/ }), '回车创建的任务');
    await user.keyboard('{Enter}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('回车创建的任务')).toBeInTheDocument();
  });

  it('可以从表头选择显示哪些列', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '选择显示的列' }));
    let item = screen.getByRole('menuitem', { name: /截止时间/ });
    expect(within(item).getByRole('checkbox')).toBeChecked();
    await user.click(item);

    await user.click(screen.getByRole('button', { name: '选择显示的列' }));
    item = screen.getByRole('menuitem', { name: /截止时间/ });
    expect(within(item).getByRole('checkbox')).not.toBeChecked();
  });

  it('可以在全部任务行里删除任务', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '删除任务 买一台 27 寸 4K 显示器' }));
    const dialog = screen.getByRole('dialog', { name: '删除任务' });
    await user.click(within(dialog).getByRole('button', { name: '删除' }));

    await waitFor(() =>
      expect(screen.queryByText('买一台 27 寸 4K 显示器')).not.toBeInTheDocument(),
    );
  });

  it('可以在属性面板里删除当前任务', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '打开任务 接后端持久化' }));
    await user.click(screen.getByRole('button', { name: '删除任务' }));
    const dialog = screen.getByRole('dialog', { name: '删除任务' });
    await user.click(within(dialog).getByRole('button', { name: '删除' }));

    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: '接后端持久化' })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole('button', { name: '打开任务 接后端持久化' })).not.toBeInTheDocument();
  });

  it('完成带重复规则的任务后生成下一份', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '打开任务 重做个人待办工具前端' }));
    expect(
      await screen.findByRole('heading', { name: '重做个人待办工具前端' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '编辑状态' }));
    await user.click(screen.getByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: '已完成' }));

    await waitFor(() => expect(screen.getByText(/已生成下一次任务/)).toBeInTheDocument());
    expect(screen.getAllByText('重做个人待办工具前端').length).toBeGreaterThan(1);
  });

  it('账户菜单里可以打开修改密码', async () => {
    const user = userEvent.setup();
    await renderApp();

    await user.click(screen.getByRole('button', { name: '账户' }));
    await user.click(screen.getByRole('menuitem', { name: '修改密码' }));
    expect(screen.getByRole('dialog', { name: '修改密码' })).toBeInTheDocument();
  });
});
