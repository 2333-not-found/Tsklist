# Tsklist

一个"一切皆字段"的个人待办工具，打包成**一个可执行文件**：

- 前端：React 19 + TypeScript + Vite + MUI（Material 3），构建后嵌进二进制。
- 后端：Go（标准库 `net/http`），SQLite 单文件数据库。
- 目标产物：`windows/amd64`、`linux/arm64`（树莓派 aarch64，`CGO_ENABLED=0` 静态链接）、
  `linux/amd64`（本地/服务器）。
- 运行时不依赖 Node、MariaDB、Docker；数据全部在可执行文件旁边的 `data/` 里。

> 为什么不是 MySQL：MySQL/MariaDB 的服务器是独立进程，没法静态嵌进单文件可执行程序。
> 想要"单文件 + 免安装数据库 + 方便备份"，SQLite 是标准答案：所有数据就是
> `data/data.db` 一个文件（附件另存 `data/files/`）。

## 快速开始

### 直接运行

```bash
# Windows
release\tsklist-windows-amd64.exe

# Linux arm64（树莓派）
chmod +x tsklist-linux-arm64
./tsklist-linux-arm64
```

浏览器打开 `http://127.0.0.1:3000/`，账号 `2333`，初始密码见 `.env` 或默认 `123456`。

### 本地开发

```bash
pnpm install
pnpm dev        # http://127.0.0.1:5173 ，/api 代理到 3000
pnpm test       # 46 个前端用例
```

开发时另开一个终端跑后端（Go 1.26+）：

```bash
cd server-go
DATA_DIR=../data go run .
```

### 构建发布包

```bash
pnpm release
```

它会先 `pnpm build`（tsc + vite），把 `dist/` 拷到 `server-go/web/dist/` 供 `go:embed`，
然后交叉编译出：

```
release/tsklist-windows-amd64.exe
release/tsklist-linux-arm64
release/tsklist-linux-amd64
```

Go 工具链：优先用 `GO` 环境变量，否则找 `.tools/go/bin/go(.exe)`，最后找 PATH 里的 `go`。
Linux 产物是 `CGO_ENABLED=0` 的静态二进制，不依赖 glibc 之外的动态库。

## 数据目录

默认在**可执行文件所在目录**：

```
<exe 所在目录>/
  tsklist-...            可执行文件
  .env                   可选配置
  data/
    data.db              SQLite 数据库（用户、字段、任务、偏好、附件元数据）
    files/
      <32位hex>          附件内容，文件名就是附件 id
```

- 附件**重名不会冲突**：磁盘名用随机 id，原始文件名存在数据库的 `attachments.name` 里，
  下载/预览时再还原成原名。
- 备份：停掉程序，直接拷整个 `data/` 即可（SQLite 使用 `journal_mode=DELETE`，
  没有常驻 WAL 文件）。
- 也可以用 `DATA_DIR` 指定别的位置。

> 旧版 Node + MariaDB 的数据不会自动迁移到 `data.db`；新二进制第一次运行是空库，
> 字段 schema 会由前端初始化。如果旧库里有真实任务，需要先导出再导入。

## 配置

可执行文件旁边放一个 `.env`（可选），或直接给环境变量（环境变量优先）：

```ini
PORT=3000
HOST=127.0.0.1
# DATA_DIR=./data
PRIMARY_USERNAME=2333
PRIMARY_PASSWORD=123456
SESSION_DAYS=30
COOKIE_SECURE=0
```

- `PRIMARY_USERNAME` / `PRIMARY_PASSWORD`：唯一账号。首次启动时账号不存在会用它创建；
  启动时会删除其它账号。
- 注册接口固定返回 403，前端也没有注册入口。
- 登录后点右上角账户按钮 → **修改密码**。

## API

前后端仍然用 **XMLHttpRequest** 通信，接口和之前保持一致：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/login` | 登录 `{username,password}` |
| POST | `/api/auth/register` | 已关闭，固定 403 |
| POST | `/api/auth/logout` | 退出 |
| GET | `/api/auth/me` | 当前用户（401 未登录） |
| POST | `/api/auth/password` | 修改密码 `{currentPassword,newPassword}` |
| GET | `/api/state` | 字段 / 任务 / 偏好 / 是否已初始化 |
| PUT | `/api/state` | 整体保存（事务） |
| POST | `/api/attachments` | multipart 上传，返回 `{id,name,size,mime}` |
| GET | `/api/attachments/:id` | 鉴权后读取附件 |

## 设计约定（换会话交接必读）

### 1. 一切皆字段，字段名是契约

任务本身只有 `id` / `values` / 时间戳，标题也是字段。字段 id 由
`src/domain/schema.ts` 的 `FIELD_IDS` 固定，**不允许用户改名**，因为视图靠语义 id 读数据：
甘特图读 `start` / `due`，依赖图读 `blocked_by`，所有视图读 `color` / `status`。
新增字段 = 加一条字段定义数据；新增字段类型 = 实现并注册 `FieldTypeDef`。
内部 id（任务、子步骤）在复制时允许重新生成；字段 id 永远不可变。

### 2. 视图只负责"选中"，属性面板统一

每个视图自己决定点击什么（行、时间条、节点……），然后调用 `onOpenTask(taskId)`；
不要自己弹属性界面，也不要在视图里复制一份属性面板。新增视图沿用：

```tsx
<MyView tasks={tasks} fields={fields} labelOf={labelOf} onOpenTask={openTask} ... />
```

### 3. 能可视化就可视化，但必须写回字段

视图应尽量支持在画面里直接操作对应属性（甘特拖时间条/拖入排期、依赖图拖节点/连线、
列表排序筛选选列），但所有修改都通过 `onUpdateTask(taskId, fieldId, value)` 写回字段，
不直接改任务结构，也不在视图里另起一套状态模型（纯视图状态如缩放、悬停除外）。

### 4. 跨视图的语义和视觉必须复用同一套 helper

- **过期**：截止时间早于现在且未完成 → 日期文字 `error.main`。统一用
  `domain/completion.ts::isTaskOverdue`，不要各视图自己比较时间。
- **完成**：统一用 `isDoneStatusValue` / `isTaskCompleted`，不要把 `'done'` 硬编码进视图。
- **颜色**：统一存 `#RRGGBB`，视图标题/底色统一用 `domain/taskColor.ts::taskColorOf`。

### 交接补充

- 时间格式：`date` 是 `YYYY-MM-DD`，`datetime` 是 `YYYY-MM-DDTHH:mm`（本地时间、不带时区），
  统一走 `utils/format.ts`，不要用 `new Date('YYYY-MM-DD')` 直接解析。
- 持久化：所有改动走 App 状态 → 700ms 防抖 → `PUT /api/state` 整包保存（last-write-wins）。
  视图不要直接调 API；附件选完先 XHR 上传，再把 `{id,name,size,mime}` 写进字段值。
- 依赖图节点位置存 `preferences.nodePositions`；甘特图行顺序就是 `tasks` 数组顺序。
- 筛选和排序统一放在 AppBar：列表/甘特图直接使用排序后的任务；依赖图用过滤后的任务，
  排序值作为层内分组/开始时间的横轴投影（`taskOrder` + levelFloor）。
- 甘特图支持"自动 / 固定跨度"：固定跨度会把整个跨度缩放到可视宽度；只有 start 或只有 due
  的任务用渐隐开放端表示，拖入时间轴时只写落点一侧的日期，不再补默认 5 天。
- 移动端甘特图不再横向滚动，而是切成月历 / 周时间轴 / 日时间轴三套布局
  （`src/views/MobileGanttView.tsx`）；桌面端仍是横向时间线，两者共用同一份任务和打开面板的逻辑。
- 打开属性面板会压入一条 history；浏览器/手机返回键先关闭面板，而不是离开页面。
- 状态选项包含"已取消"（error 红）；旧数据在加载时自动补齐这个选项。
- `FieldTypeDef` 的扩展点在 `src/fieldTypes/index.ts` 注册；`inline: true` 的类型常驻编辑。
- 移动端页面禁止横向滚动，甘特图/依赖图只在自身容器里滚动；容器要有 `minWidth: 0`。
- UI 测试 mock `src/api/client`（见 `src/test/fixtures.ts`），不要真连后端。
- 已知缺口：删除任务不会清理磁盘上的附件文件；整包保存多标签会互相覆盖；
  没有登录限流和 CSRF token；附件上限 25MB。

## 技术结构

```
git.html                 入口（Vite 构建后生成 dist/git.html）
src/api/                 XHR 客户端、状态 hydrate/serialize
src/domain/              字段契约、排序筛选、重复、颜色、过期判断
src/fieldTypes/          15 种字段类型
src/views/               全部任务、甘特图、依赖图
src/components/          属性面板、登录页、修改密码、筛选条、Markdown
server-go/               Go 后端 + go:embed 前端产物
  main.go                配置、路由、静态文件、启动
  store.go               SQLite schema 与读写
  auth.go                scrypt、会话 Cookie
  handlers.go            登录/状态/附件接口
scripts/build-release.mjs 构建三平台二进制
deploy/                  树莓派部署文档、systemd、nginx 模板
```

SQLite 表：`users`、`sessions`、`fields`、`tasks`、`task_values`、`preferences`、
`attachments`。启动时自动 `CREATE TABLE IF NOT EXISTS`；目前没有迁移框架，改表要手动写 SQL。

## 部署

树莓派（MariaDB 不再需要）完整步骤见 **[deploy/README.md](deploy/README.md)**。
最短流程：

```bash
# 1. Windows 构建
pnpm release
scp release/tsklist-linux-arm64 pi@raspberrypi.local:/opt/tsklist/

# 2. 树莓派
chmod +x /opt/tsklist/tsklist-linux-arm64
cp .env.example /opt/tsklist/.env   # 按需改密码/端口
sudo cp deploy/tsklist.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now tsklist

# 3. nginx 把 /tsklist/ 反代到 127.0.0.1:3000
```

更新时直接替换二进制并重启服务；数据在 `data/` 里不受影响。

## 安全

个人自用级别：scrypt 密码哈希、HttpOnly/SameSite=Lax Cookie、单账号限制、按用户隔离查询。
仓库是公开的，**默认密码等于公开密码**；部署后第一件事就是改密码。公网部署建议加 HTTPS
（`COOKIE_SECURE=1`）和登录限流。
