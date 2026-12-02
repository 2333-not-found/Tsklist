import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Markdown } from './Markdown';

describe('Markdown 渲染', () => {
  it('渲染标题、列表和粗体', () => {
    render(<Markdown source={'# 标题\n\n- 第一项\n- **重点**'} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('标题');
    expect(screen.getByText('第一项').tagName).toBe('LI');
    expect(screen.getByText('重点').tagName).toBe('STRONG');
  });

  it('过滤危险的 HTML', () => {
    render(<Markdown source={'<img src=x onerror="alert(1)">'} />);
    const image = screen.getByRole('img');
    expect(image.getAttribute('onerror')).toBeNull();
  });
});
