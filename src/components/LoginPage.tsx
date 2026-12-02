import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { api, ApiError, type UserInfo } from '../api/client';

interface LoginPageProps {
  onAuthed(user: UserInfo): Promise<void>;
}

/**
 * 单用户登录：注册已在前后端关闭，只有服务端配置的账号可以登录。
 * 用户名和密码都由用户输入；密码可在“账户 → 修改密码”里维护。
 */
export function LoginPage({ onAuthed }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const canSubmit = username.trim().length >= 2 && password.length >= 6 && !busy;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.login(username.trim(), password);
      await onAuthed(result.user);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '请求失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
        bgcolor: 'background.default',
      }}
    >
      <Paper
        sx={{
          width: '100%',
          maxWidth: 400,
          p: { xs: 3, sm: 4 },
          borderRadius: '20px',
          bgcolor: 'md.surfaceContainerLow',
          border: 1,
          borderColor: 'md.outlineVariant',
        }}
      >
        <Typography variant="h4" component="h1" sx={{ fontWeight: 600 }}>
          Tsklist
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 3 }}>
          个人待办 · 数据保存在你自己的服务器
        </Typography>

        <Box component="form" onSubmit={submit}>
          <Stack spacing={2}>
            <TextField
              fullWidth
              required
              autoFocus
              label="用户名"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
            <TextField
              fullWidth
              required
              type="password"
              label="密码"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            {error && <Alert severity="error">{error}</Alert>}
            <Button type="submit" variant="contained" size="large" disabled={!canSubmit}>
              {busy ? '请稍候…' : '登录'}
            </Button>
          </Stack>
        </Box>

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 3 }}>
          注册已关闭，仅支持服务端配置的账号；登录后可在右上角账户菜单里修改密码。
        </Typography>
      </Paper>
    </Box>
  );
}
