import Box from '@mui/material/Box';
import DOMPurify from 'dompurify';
import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: true });

/** 把 Markdown 渲染成文档样式：先 sanitize，再交给 MUI 的排版规则 */
export function Markdown({ source }: { source: string }) {
  const html = DOMPurify.sanitize(marked.parse(source, { async: false }) as string);

  return (
    <Box
      sx={{
        fontSize: 14,
        lineHeight: 1.7,
        color: 'text.primary',
        wordBreak: 'break-word',
        '& > :first-of-type': { mt: 0 },
        '& > :last-of-type': { mb: 0 },
        '& p': { my: 0.75 },
        '& h1': { fontSize: '1.35rem', fontWeight: 600, mt: 1.5, mb: 0.75 },
        '& h2': { fontSize: '1.15rem', fontWeight: 600, mt: 1.25, mb: 0.5 },
        '& h3': { fontSize: '1rem', fontWeight: 600, mt: 1, mb: 0.5 },
        '& ul, & ol': { pl: 3, my: 0.75 },
        '& li': { my: 0.25 },
        '& code': {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: '0.85em',
          bgcolor: 'action.hover',
          px: 0.5,
          py: 0.1,
          borderRadius: '4px',
        },
        '& pre': {
          bgcolor: 'action.hover',
          p: 1.5,
          borderRadius: '8px',
          overflowX: 'auto',
          '& code': { bgcolor: 'transparent', p: 0 },
        },
        '& blockquote': {
          borderLeft: '3px solid',
          borderColor: 'md.outlineVariant',
          pl: 1.5,
          my: 1,
          color: 'text.secondary',
        },
        '& a': { color: 'primary.main' },
        '& hr': { border: 0, borderTop: '1px solid', borderColor: 'divider', my: 1.5 },
        '& img': { maxWidth: '100%' },
        '& table': { borderCollapse: 'collapse', my: 1 },
        '& th, & td': { border: '1px solid', borderColor: 'divider', px: 1, py: 0.5 },
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
