import AttachFileIcon from '@mui/icons-material/AttachFile';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import DownloadIcon from '@mui/icons-material/Download';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useEffect, useState } from 'react';

import { api, attachmentUrl } from '../api/client';
import { EmptyValue } from '../components/EmptyValue';
import { Markdown } from '../components/Markdown';
import { newId } from '../domain/registry';
import type { FieldTypeDef } from '../domain/types';
import { formatBytes } from '../utils/format';

export interface AttachmentValue {
  id: string;
  name: string;
  size: number;
  mime: string;
  /** blob:/data: URL，仅保存在当前会话里 */
  url?: string;
}

function toAttachments(value: unknown): AttachmentValue[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is AttachmentValue =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as AttachmentValue).name === 'string',
  );
}

function isImage(file: AttachmentValue): boolean {
  return file.mime.startsWith('image/');
}

function isText(file: AttachmentValue): boolean {
  if (file.mime.startsWith('text/')) return true;
  return /\.(md|markdown|txt|json|csv|log|yml|yaml)$/i.test(file.name);
}

function download(file: AttachmentValue) {
  if (!file.url) return;
  const anchor = document.createElement('a');
  anchor.href = file.url;
  anchor.download = file.name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** 文本 / 图片点开预览；其它类型直接下载 */
function AttachmentViewer({ value }: { value: unknown }) {
  const files = toAttachments(value);
  const [preview, setPreview] = useState<AttachmentValue | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!preview || !isText(preview) || !preview.url) return;
    let active = true;
    setText('');
    setError('');
    fetch(preview.url)
      .then((response) => response.text())
      .then((content) => {
        if (active) setText(content);
      })
      .catch(() => {
        if (active) setError('无法读取文件内容');
      });
    return () => {
      active = false;
    };
  }, [preview]);

  if (files.length === 0) return <EmptyValue />;

  const open = (file: AttachmentValue) => {
    if (!file.url) return;
    if (isImage(file) || isText(file)) setPreview(file);
    else download(file);
  };

  return (
    <>
      <Stack spacing={0.75}>
        {files.map((file) => (
          <Stack key={file.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Chip
              size="small"
              variant="outlined"
              icon={<AttachFileIcon />}
              label={file.name}
              onClick={() => open(file)}
              sx={{ cursor: file.url ? 'pointer' : 'default' }}
            />
            <Typography variant="caption" color="text.secondary">
              {formatBytes(file.size)}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Dialog open={Boolean(preview)} onClose={() => setPreview(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1 }}>
          <Box
            sx={{
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {preview?.name}
          </Box>
          <IconButton aria-label="关闭预览" onClick={() => setPreview(null)}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {preview && isImage(preview) && (
            <Box
              component="img"
              src={preview.url}
              alt={preview.name}
              sx={{ display: 'block', maxWidth: '100%', maxHeight: '60vh', mx: 'auto' }}
            />
          )}
          {preview &&
            isText(preview) &&
            (error ? (
              <Typography color="error">{error}</Typography>
            ) : /\.(md|markdown)$/i.test(preview.name) ? (
              <Markdown source={text} />
            ) : (
              <Box
                component="pre"
                sx={{
                  m: 0,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                  fontSize: 13,
                  lineHeight: 1.6,
                }}
              >
                {text}
              </Box>
            ))}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            component="a"
            href={preview?.url}
            download={preview?.name}
            startIcon={<DownloadIcon />}
          >
            下载
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

/**
 * 附件：当前阶段文件只存在内存里（blob URL），刷新即失效。
 * 文本/图片点开预览，其它类型直接下载。接后端后换成上传接口即可。
 */
export const attachmentFieldType: FieldTypeDef = {
  type: 'attachment',
  label: '附件',
  icon: <AttachFileIcon fontSize="small" />,
  description: '文本 / 图片可预览，其它类型点一下下载',
  defaultConfig: { maxCount: 5 },
  createValue: () => [],
  normalize: (raw) => toAttachments(raw),
  summarize: (value) => toAttachments(value).map((item) => item.name).join('、'),
  Parser: ({ value }) => <AttachmentViewer value={value} />,
  Editor: ({ value, onChange }) => {
    const files = toAttachments(value);
    return (
      <Stack spacing={1}>
        {files.map((file) => (
          <Stack key={file.id} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Chip
              size="small"
              variant="outlined"
              icon={<AttachFileIcon />}
              label={`${file.name} · ${formatBytes(file.size)}`}
              onDelete={() => onChange(files.filter((item) => item.id !== file.id))}
              deleteIcon={<DeleteOutlineIcon />}
            />
          </Stack>
        ))}
        <Box>
          <Button component="label" size="small" variant="outlined" startIcon={<AttachFileIcon />}>
            选择文件
            <input
              type="file"
              multiple
              hidden
              onChange={async (event) => {
                const picked = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (picked.length === 0) return;
                const uploaded = await Promise.all(
                  picked.map(async (file) => {
                    try {
                      const meta = await api.uploadAttachment(file);
                      return { ...meta, url: attachmentUrl(meta.id) };
                    } catch {
                      return {
                        id: newId('att'),
                        name: file.name,
                        size: file.size,
                        mime: file.type || 'application/octet-stream',
                        url: URL.createObjectURL(file),
                      };
                    }
                  }),
                );
                onChange([...files, ...uploaded]);
              }}
            />
          </Button>
        </Box>
      </Stack>
    );
  },
};
