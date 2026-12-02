import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import { useEffect, useState } from 'react';

interface AddTaskDialogProps {
  open: boolean;
  onClose(): void;
  onSubmit(description: string): void;
}

/**
 * 新建任务：只填“任务描述”（也就是 title 字段），确认后才进列表。
 * 用真正的 <form> 承接回车，避免输入法组字时的回车误提交。
 */
export function AddTaskDialog({ open, onClose, onSubmit }: AddTaskDialogProps) {
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (open) setDescription('');
  }, [open]);

  const canSubmit = description.trim().length > 0;
  const submit = () => {
    if (!canSubmit) return;
    onSubmit(description.trim());
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <Box
        component="form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <DialogTitle>新建任务</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            autoFocus
            required
            label="任务描述"
            placeholder="要做什么？"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // 输入法还在组字时，回车只用于选词，不提交
              if (event.nativeEvent.isComposing) {
                event.preventDefault();
                return;
              }
              event.preventDefault();
              submit();
            }}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose}>取消</Button>
          <Button type="submit" variant="contained" disabled={!canSubmit}>
            确定
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
