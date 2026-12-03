import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import AppBar from '@mui/material/AppBar';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import CssBaseline from '@mui/material/CssBaseline';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Drawer from '@mui/material/Drawer';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Popover from '@mui/material/Popover';
import Snackbar from '@mui/material/Snackbar';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Toolbar from '@mui/material/Toolbar';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { ThemeProvider } from '@mui/material/styles';
import { useEffect, useMemo, useRef, useState } from 'react';

import './fieldTypes';
import { api, type UserInfo } from './api/client';
import { hydrateState, serializeState, type ServerState } from './api/state';
import { AddTaskDialog } from './components/AddTaskDialog';
import { ChangePasswordDialog } from './components/ChangePasswordDialog';
import { LoginPage } from './components/LoginPage';
import { PropertyPanel } from './components/PropertyPanel';
import { TaskFilterBar } from './components/TaskFilterBar';
import { seedFields } from './data/seed';
import { isDoneStatusValue } from './domain/completion';
import { createTask, newId } from './domain/registry';
import { createNextOccurrence, repeatOf, repeatToMinutes } from './domain/repeat';
import { FIELD_IDS, findField } from './domain/schema';
import { makeTaskLabel } from './domain/taskLabel';
import {
  filterTasks,
  sortTasks,
  type SortDirection,
  type TaskFilter,
} from './domain/taskQuery';
import type { FieldDef, FieldId, Task, TaskId } from './domain/types';
import { buildTheme } from './theme';
import { parseDateTime } from './utils/format';
import { AllTasksView } from './views/AllTasksView';
import { DependencyView } from './views/DependencyView';
import { GanttView } from './views/GanttView';

interface AppProps {
  initialMode?: 'light' | 'dark';
}

type ViewId = 'list' | 'gantt' | 'graph';
type BootState = 'loading' | 'anonymous' | 'ready';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const EMPTY_POSITIONS: Record<string, { x: number; y: number }> = {};

/** 旧数据里没有“已取消”选项时补上，保存时会一起写回 */
function withCancelledStatus(fields: FieldDef[]): FieldDef[] {
  const status = fields.find((field) => field.id === FIELD_IDS.status);
  if (!status) return fields;
  const config = (status.config ?? {}) as {
    options?: { id: string; label: string; color?: string }[];
  };
  const options = config.options ?? [];
  if (options.some((option) => option.id === 'cancelled')) return fields;
  return fields.map((field) =>
    field.id === status.id
      ? {
          ...field,
          config: {
            ...config,
            options: [...options, { id: 'cancelled', label: '已取消', color: 'error' }],
          },
        }
      : field,
  );
}

export default function App({ initialMode = 'light' }: AppProps) {
  const [mode, setMode] = useState<'light' | 'dark'>(initialMode);
  const theme = useMemo(() => buildTheme(mode), [mode]);
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const [boot, setBoot] = useState<BootState>('loading');
  const [username, setUsername] = useState('');
  const [fields, setFields] = useState<FieldDef[]>(seedFields);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [nodePositions, setNodePositions] =
    useState<Record<string, { x: number; y: number }>>(EMPTY_POSITIONS);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const lastSavedRef = useRef('');

  const [selectedId, setSelectedId] = useState<TaskId | null>(null);
  const panelPushedRef = useRef(false);
  const ignorePopRef = useRef(false);
  const [view, setView] = useState<ViewId>('list');
  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<TaskId | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [accountAnchor, setAccountAnchor] = useState<HTMLElement | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [columns, setColumns] = useState<string[]>([
    FIELD_IDS.title,
    FIELD_IDS.status,
    FIELD_IDS.start,
    FIELD_IDS.steps,
    FIELD_IDS.due,
  ]);
  const [filters, setFilters] = useState<TaskFilter[]>([]);
  const [sort, setSort] = useState<{ fieldId: string; direction: SortDirection } | null>(null);
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);

  const payload = useMemo(
    () => serializeState(fields, tasks, { nodePositions }),
    [fields, tasks, nodePositions],
  );

  const selected = selectedId ? (tasks.find((task) => task.id === selectedId) ?? null) : null;
  const labelOf = makeTaskLabel(fields, tasks);

  const filteredTasks = useMemo(() => filterTasks(tasks, fields, filters), [tasks, fields, filters]);
  const viewTasks = useMemo(() => {
    if (!sort) return filteredTasks;
    const field = findField(fields, sort.fieldId);
    return field ? sortTasks(filteredTasks, field, sort.direction) : filteredTasks;
  }, [filteredTasks, fields, sort]);
  const graphOrder = useMemo(() => {
    if (sort) {
      const field = findField(fields, sort.fieldId);
      if (field) return sortTasks(filteredTasks, field, sort.direction).map((task) => task.id);
    }
    return [...filteredTasks]
      .sort((a, b) => {
        const left = parseDateTime(a.values[FIELD_IDS.start]);
        const right = parseDateTime(b.values[FIELD_IDS.start]);
        return (left?.getTime() ?? Number.POSITIVE_INFINITY) -
          (right?.getTime() ?? Number.POSITIVE_INFINITY);
      })
      .map((task) => task.id);
  }, [filteredTasks, fields, sort]);

  const loadState = async () => {
    const state = (await api.getState()) as ServerState;
    if (!state.seeded) {
      const initial = serializeState(seedFields, [], {});
      lastSavedRef.current = JSON.stringify(initial);
      setFields(seedFields);
      setTasks([]);
      setNodePositions(EMPTY_POSITIONS);
      await api.saveState(initial);
      return;
    }
    const hydrated = hydrateState(state);
    const baseFields = hydrated.fields.length > 0 ? hydrated.fields : seedFields;
    const nextFields = withCancelledStatus(baseFields);
    setFields(nextFields);
    setTasks(hydrated.tasks);
    setNodePositions(hydrated.preferences.nodePositions ?? EMPTY_POSITIONS);
    lastSavedRef.current = JSON.stringify(
      serializeState(baseFields, hydrated.tasks, hydrated.preferences),
    );
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const me = await api.me();
        if (!active) return;
        setUsername(me.user.username);
        await loadState();
        if (active) setBoot('ready');
      } catch {
        if (active) setBoot('anonymous');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (boot !== 'ready') return;
    const serialized = JSON.stringify(payload);
    if (serialized === lastSavedRef.current) return;
    const timer = window.setTimeout(() => {
      setSaveState('saving');
      api
        .saveState(payload)
        .then(() => {
          lastSavedRef.current = serialized;
          setSaveState('saved');
          window.setTimeout(() => setSaveState('idle'), 1500);
        })
        .catch(() => setSaveState('error'));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [payload, boot]);

  useEffect(() => {
    const onPopState = () => {
      if (ignorePopRef.current) {
        ignorePopRef.current = false;
        return;
      }
      panelPushedRef.current = false;
      setSelectedId(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleAuthed = async (user: UserInfo) => {
    setUsername(user.username);
    await loadState();
    setBoot('ready');
  };

  const handleLogout = async () => {
    setAccountAnchor(null);
    try {
      await api.logout();
    } catch {
      // 退出失败也回到登录页
    }
    lastSavedRef.current = '';
    setSelectedId(null);
    setBoot('anonymous');
  };

  const updateTaskValue = (taskId: TaskId, fieldId: FieldId, value: unknown) => {
    const source = tasks.find((task) => task.id === taskId);
    const repeat = source ? repeatOf(source.values[FIELD_IDS.repeat]) : null;
    const completedNow = Boolean(
      source &&
        fieldId === FIELD_IDS.status &&
        isDoneStatusValue(fields, value) &&
        !isDoneStatusValue(fields, source.values[FIELD_IDS.status]) &&
        repeat &&
        repeatToMinutes(repeat) > 0,
    );

    setTasks((prev) =>
      prev.flatMap((task) => {
        if (task.id !== taskId) return [task];
        const updated = {
          ...task,
          values: { ...task.values, [fieldId]: value },
          updatedAt: new Date().toISOString(),
        };
        if (completedNow && repeat) {
          return [updated, createNextOccurrence(updated, repeat, fields)];
        }
        return [updated];
      }),
    );
    if (completedNow) setToast(`已生成下一次任务：${labelOf(taskId)}`);
  };

  const createTaskWithDescription = (description: string) => {
    const id = newId('t');
    const task = createTask(id, fields, { [FIELD_IDS.title]: description });
    setTasks((prev) => [task, ...prev]);
    setAddTaskOpen(false);
    setToast(`已新建任务「${description}」`);
  };

  const notify = (message: string) => setToast(message);

  const reorderTasks = (sourceId: TaskId, targetId: TaskId, position: 'before' | 'after') => {
    setTasks((previous) => {
      const fromIndex = previous.findIndex((task) => task.id === sourceId);
      if (fromIndex < 0) return previous;
      const next = [...previous];
      const [moved] = next.splice(fromIndex, 1);
      const targetIndex = next.findIndex((task) => task.id === targetId);
      if (!moved || targetIndex < 0) return previous;
      next.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, moved);
      return next;
    });
  };

  const confirmDelete = () => {
    if (!deleteTargetId) return;
    const label = labelOf(deleteTargetId);
    setTasks((previous) => previous.filter((task) => task.id !== deleteTargetId));
    if (selectedId === deleteTargetId) setSelectedId(null);
    setDeleteTargetId(null);
    setToast(`已删除「${label}」`);
  };

  const openTask = (id: TaskId) => {
    if (!selectedId) {
      window.history.pushState(
        { ...(window.history.state ?? {}), tsklistTaskPanel: true },
        '',
      );
      panelPushedRef.current = true;
    }
    setSelectedId(id);
  };
  const closePanel = () => {
    setSelectedId(null);
    if (panelPushedRef.current) {
      panelPushedRef.current = false;
      ignorePopRef.current = true;
      window.history.back();
    }
  };

  const savingLabel =
    saveState === 'saving' ? '保存中…' : saveState === 'saved' ? '已保存' : saveState === 'error' ? '保存失败' : '';

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {boot === 'loading' && (
        <Box sx={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      )}

      {boot === 'anonymous' && <LoginPage onAuthed={handleAuthed} />}

      {boot === 'ready' && (
        <>
          <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', bgcolor: 'background.default' }}>
            <AppBar position="sticky">
              <Toolbar sx={{ gap: 1, flexWrap: 'wrap', py: 0.75, rowGap: 0.5 }}>
                <Typography variant="h6" component="p">
                  Tsklist
                </Typography>
                <Tabs
                  value={view}
                  onChange={(_, next: ViewId) => setView(next)}
                  variant="scrollable"
                  scrollButtons="auto"
                  allowScrollButtonsMobile
                  sx={{ minHeight: 40, flexGrow: 1, borderBottom: 0, minWidth: 180 }}
                >
                  <Tab value="list" label="全部任务" sx={{ minHeight: 40 }} />
                  <Tab value="gantt" label="甘特图" sx={{ minHeight: 40 }} />
                  <Tab value="graph" label="依赖图" sx={{ minHeight: 40 }} />
                </Tabs>
                <Tooltip title={savingLabel ? `筛选 · ${savingLabel}` : '筛选'}>
                  <Badge
                    variant="dot"
                    color={
                      saveState === 'error'
                        ? 'error'
                        : saveState === 'saved'
                          ? 'success'
                          : 'primary'
                    }
                    invisible={!savingLabel}
                    overlap="circular"
                  >
                    <Button
                      size="small"
                      startIcon={<FilterAltOutlinedIcon />}
                      aria-label={savingLabel ? `筛选，${savingLabel}` : '筛选'}
                      onClick={(event) => setFilterAnchor(event.currentTarget)}
                      sx={{
                        minWidth: 0,
                        '& .MuiButton-startIcon': { mr: { xs: 0, sm: 1 } },
                      }}
                    >
                      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                        筛选{filters.length > 0 ? ` (${filters.length})` : ''}
                      </Box>
                    </Button>
                  </Badge>
                </Tooltip>
                <TextField
                  select
                  size="small"
                  value={sort?.fieldId ?? ''}
                  onChange={(event) => {
                    const fieldId = event.target.value;
                    setSort(fieldId ? { fieldId, direction: sort?.direction ?? 'asc' } : null);
                  }}
                  SelectProps={{
                    displayEmpty: true,
                    inputProps: { 'aria-label': '排序' },
                    renderValue: (selected) => {
                      const id = String(selected ?? '');
                      return id ? (fields.find((field) => field.id === id)?.label ?? '') : '排序';
                    },
                  }}
                  sx={{ minWidth: { xs: 96, sm: 120 } }}
                >
                  <MenuItem value="">排序</MenuItem>
                  {fields
                    .filter((field) => !field.hidden)
                    .sort((a, b) => a.order - b.order)
                    .map((field) => (
                      <MenuItem key={field.id} value={field.id}>
                        {field.label}
                      </MenuItem>
                    ))}
                </TextField>
                {sort && (
                  <IconButton
                    size="small"
                    aria-label="切换排序方向"
                    onClick={() =>
                      setSort((previous) =>
                        previous
                          ? {
                              ...previous,
                              direction: previous.direction === 'asc' ? 'desc' : 'asc',
                            }
                          : previous,
                      )
                    }
                  >
                    {sort.direction === 'asc' ? (
                      <ArrowUpwardIcon fontSize="small" />
                    ) : (
                      <ArrowDownwardIcon fontSize="small" />
                    )}
                  </IconButton>
                )}
                {filters.length > 0 && (
                  <Button size="small" onClick={() => setFilters([])} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
                    清除筛选
                  </Button>
                )}
                <Popover
                  open={Boolean(filterAnchor)}
                  anchorEl={filterAnchor}
                  onClose={() => setFilterAnchor(null)}
                  anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                >
                  <Box sx={{ width: { xs: '94vw', sm: 620 }, maxWidth: '100vw' }}>
                    <TaskFilterBar fields={fields} filters={filters} onChange={setFilters} />
                  </Box>
                </Popover>
                <Tooltip title={mode === 'dark' ? '切换到浅色' : '切换到深色'}>
                  <IconButton
                    aria-label="切换主题"
                    onClick={() => setMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                  >
                    {mode === 'dark' ? <LightModeOutlinedIcon /> : <DarkModeOutlinedIcon />}
                  </IconButton>
                </Tooltip>
                <Tooltip title="账户">
                  <IconButton
                    aria-label="账户"
                    onClick={(event) => setAccountAnchor(event.currentTarget)}
                  >
                    <AccountCircleIcon />
                  </IconButton>
                </Tooltip>
                {isMobile ? (
                  <IconButton aria-label="新建任务" onClick={() => setAddTaskOpen(true)}>
                    <AddIcon />
                  </IconButton>
                ) : (
                  <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAddTaskOpen(true)}>
                    新建任务
                  </Button>
                )}
              </Toolbar>
            </AppBar>

            <Box
              component="main"
              sx={{
                flex: 1,
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
                px: { xs: 0.75, sm: 1, md: 1.5 },
                py: { xs: 1, md: 1.5 },
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <Box sx={{ width: '100%', maxWidth: '100%', minWidth: 0 }}>
                {view === 'list' && (
                  <AllTasksView
                    tasks={viewTasks}
                    totalCount={tasks.length}
                    fields={fields}
                    columns={columns}
                    labelOf={labelOf}
                    onOpenTask={openTask}
                    onColumnsChange={setColumns}
                    onDeleteTask={setDeleteTargetId}
                  />
                )}
                {view === 'gantt' && (
                  <GanttView
                    tasks={viewTasks}
                    fields={fields}
                    labelOf={labelOf}
                    onOpenTask={openTask}
                    onUpdateTask={updateTaskValue}
                    onNotify={notify}
                    onReorderTasks={reorderTasks}
                  />
                )}
                {view === 'graph' && (
                  <DependencyView
                    tasks={filteredTasks}
                    fields={fields}
                    labelOf={labelOf}
                    onOpenTask={openTask}
                    onUpdateTask={updateTaskValue}
                    onNotify={notify}
                    nodePositions={nodePositions}
                    onNodePositionsChange={setNodePositions}
                    taskOrder={graphOrder}
                    sortField={sort ? (findField(fields, sort.fieldId) ?? null) : null}
                    sortDirection={sort?.direction ?? 'asc'}
                  />
                )}
              </Box>
            </Box>
          </Box>

          <Drawer
            anchor="right"
            open={Boolean(selected)}
            onClose={closePanel}
            slotProps={{
              paper: {
                sx: {
                  width: { xs: '100%', sm: 480 },
                  maxWidth: '100vw',
                  bgcolor: 'md.surfaceContainerLow',
                  backgroundImage: 'none',
                },
              },
            }}
          >
            {selected && (
              <PropertyPanel
                task={selected}
                fields={fields}
                tasks={tasks}
                onValueChange={(fieldId, value) => updateTaskValue(selected.id, fieldId, value)}
                onOpenTask={openTask}
                onClose={closePanel}
                onDelete={() => setDeleteTargetId(selected.id)}
              />
            )}
          </Drawer>

          <AddTaskDialog
            open={addTaskOpen}
            onClose={() => setAddTaskOpen(false)}
            onSubmit={createTaskWithDescription}
          />

          <Dialog
            open={Boolean(deleteTargetId)}
            onClose={() => setDeleteTargetId(null)}
            maxWidth="xs"
            fullWidth
          >
            <DialogTitle>删除任务</DialogTitle>
            <DialogContent>
              <Typography variant="body2">
                确定删除「{deleteTargetId ? labelOf(deleteTargetId) : ''}」？删除后不可恢复。
              </Typography>
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5 }}>
              <Button onClick={() => setDeleteTargetId(null)}>取消</Button>
              <Button color="error" variant="contained" onClick={confirmDelete}>
                删除
              </Button>
            </DialogActions>
          </Dialog>

          <Menu
            anchorEl={accountAnchor}
            open={Boolean(accountAnchor)}
            onClose={() => setAccountAnchor(null)}
          >
            <MenuItem disabled>{username}</MenuItem>
            <MenuItem
              onClick={() => {
                setAccountAnchor(null);
                setPasswordOpen(true);
              }}
            >
              修改密码
            </MenuItem>
            <MenuItem onClick={handleLogout}>退出登录</MenuItem>
          </Menu>

          <ChangePasswordDialog
            open={passwordOpen}
            onClose={() => setPasswordOpen(false)}
            onSuccess={() => setToast('密码已修改')}
          />
        </>
      )}

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={2400}
        onClose={() => setToast(null)}
        message={toast ?? ''}
      />
    </ThemeProvider>
  );
}
