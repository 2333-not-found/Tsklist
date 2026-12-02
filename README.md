# Tsklist

一个"一切皆字段"的个人待办工具，前后端都在这一个仓库里。

- 前端：React 19 + TypeScript + Vite + MUI（Material 3），产物是静态文件 `dist/`。
- 后端：Node.js（零 Web 框架，原生 `http`）+ MariaDB 11.8，同时托管前端静态文件和 `/api`。
- 通信：前端所有接口都用 **XMLHttpRequest**（含附件上传的 `FormData`）。
- 鉴权：用户名 + 密码，scrypt 哈希，HttpOnly Cookie 会话；**单用户模式**，
  注册已前后端关闭，只保留账号 `2333`（首次启动自动创建，默认密码 `123456`）。

## 快速开始（开发）

要求 Node 22+、MariaDB 11.x；先建库和账号：

```sql
CREATE DATABASE tsklist CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tsklist'@'127.0.0.1' IDENTIFIED BY 'tsklist';
GRANT ALL PRIVILEGES ON tsklist.* TO 'tsklist'@'127.0.0.1';
```

```bash
pnpm install
cp .env.example .env      # 按需改 DB_HOST / DB_PORT / DB_PASSWORD
pnpm server               # http://127.0.0.1:3000 ，自动建表
pnpm dev                  # http://127.0.0.1:5173 ，/api 代理到 3000
pnpm test                 # 46 个前端用例
pnpm build                # dist/git.html + dist/assets
```

首次登录会把字段 schema 写入数据库（**没有示例任务**，从空列表开始）；之后所有改动
（字段、任务、甘特图顺序、依赖图节点位置、附件）都会保存到 MariaDB。

默认账号：`2333` / `123456`。登录后点右上角账户按钮 → **修改密码**。
服务启动时会确保这个账号存在，并删除数据库里的其它账号（方便从旧的多用户库收口）。
账号和初始密码可以用 `PRIMARY_USERNAME` / `PRIMARY_PASSWORD` 环境变量覆盖。

## 设计约定（换会话交接必读）

下面是这个项目反复确认过的 4 条核心思想，新功能、新视图都必须遵守。

### 1. 一切皆字段，字段名是契约

任务本身只有 `id` / `values` / 时间戳，标题也是字段。字段 id 由 `src/domain/schema.ts`
的 `FIELD_IDS` 固定，**不允许用户改名或自定义**，因为视图靠语义 id 读数据：
甘特图读 `start` / `due`，依赖图读 `blocked_by`，所有视图读 `color` / `status`。
新增字段 = 加一条字段定义数据；新增字段类型 = 实现并注册 `FieldTypeDef`。
内部 id（任务、子步骤）在复制时允许重新生成；字段 id 永远不可变。

### 2. 视图只负责“选中”，属性面板统一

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
- **完成**：统一用 `isDoneStatusValue` / `isTaskCompleted`（status 选项决定），
  不要把 `'done'` 硬编码进视图。
- **颜色**：统一存 `#RRGGBB`，视图标题/底色统一用 `domain/taskColor.ts::taskColorOf`。

### 交接补充（踩过的坑）

- 时间值格式：`date` 用 `YYYY-MM-DD`，`datetime` 用 `YYYY-MM-DDTHH:mm`（本地时间、不带时区）。
  统一走 `utils/format.ts`，不要用 `new Date('YYYY-MM-DD')` 直接解析（时区会偏）。
- 所有持久化都走 App 状态 → 700ms 防抖 → `PUT /api/state` 整包保存（last-write-wins）。
  视图不要直接调 API；附件是选完先 XHR 上传，再把 `{id,name,size,mime}` 写进字段值。
- 依赖图节点位置存在 `preferences.nodePositions`；甘特图行顺序就是 `tasks` 数组顺序。
- `FieldTypeDef` 的扩展点在 `src/fieldTypes/index.ts` 注册；`inline: true` 的类型
  （如子步骤）会在属性面板常驻编辑，不需要铅笔。
- 移动端页面本身禁止横向滚动，甘特图/依赖图只在自身容器里横向滚动；图表容器要有
  `minWidth: 0`，否则会撑破布局。
- UI 测试会 mock `src/api/client`（见 `src/test/fixtures.ts`），不要在新测试里真连后端。
- 已知缺口：删除任务不会清理磁盘上的附件；整包保存多标签会互相覆盖；没有登录限流和
  CSRF token；附件上限 25MB。

## Windows 本地：便携版 MariaDB（不安装服务）

仓库约定 `.tools/` 放便携二进制，且已被 `.gitignore` 忽略。当前工作区里的版本是
`mariadb-11.8.9-winx64`，数据目录 `.tools/mariadb-data`，端口 3307：

```powershell
# 初始化（只需一次）
.tools\mariadb-11.8.9-winx64\bin\mariadb-install-db.exe `
  --datadir="$PWD\.tools\mariadb-data" --password=root --port=3307

# 启动
.tools\mariadb-11.8.9-winx64\bin\mariadbd.exe `
  --basedir="$PWD\.tools\mariadb-11.8.9-winx64" `
  --datadir="$PWD\.tools\mariadb-data" --port=3307 --bind-address=127.0.0.1 --console

# 建库/账号（注意 Windows 下 CLI 需要 --skip-ssl）
.tools\mariadb-11.8.9-winx64\bin\mysql.exe --skip-ssl -h 127.0.0.1 -P 3307 -u root -proot `
  -e "CREATE DATABASE tsklist CHARACTER SET utf8mb4; CREATE USER 'tsklist'@'127.0.0.1' IDENTIFIED BY 'tsklist'; GRANT ALL ON tsklist.* TO 'tsklist'@'127.0.0.1';"
```

对应 `.env`：

```ini
DB_HOST=127.0.0.1
DB_PORT=3307
DB_USER=tsklist
DB_PASSWORD=tsklist
DB_NAME=tsklist
```

## 数据模型

MariaDB 表（服务启动时 `CREATE TABLE IF NOT EXISTS` 自动创建）：

| 表 | 内容 |
| --- | --- |
| `users` | 用户名、scrypt 哈希、盐、是否已写入初始字段 schema |
| `sessions` | Cookie 会话 token、过期时间（默认 30 天） |
| `fields` | 字段定义：id / type / label / config(JSON) / order / primary / hidden |
| `tasks` | 任务：id、用户、`sort_index`（= 甘特图行顺序）、创建/更新时间 |
| `task_values` | `(user_id, task_id, field_id) -> JSON 值` |
| `preferences` | 每个用户的视图偏好 JSON（目前是 `nodePositions` 依赖图节点位置） |
| `attachments` | 附件元数据 + 磁盘路径（文件在 `data/uploads/`） |

保存策略：前端把 `{ fields, tasks, preferences }` 整体 `PUT /api/state`，后端在一个事务里
清空该用户这三块再写入（个人规模，简单可靠）；附件选择后立刻 `POST /api/attachments`，
状态里只存附件 id 和元数据。甘特图的任务顺序就是 `tasks` 数组顺序，所以不需要额外偏好。

## API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/register` | 已关闭，固定返回 403 |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/logout` | 退出 |
| GET | `/api/auth/me` | 当前用户（401 表示未登录） |
| POST | `/api/auth/password` | 修改密码 `{currentPassword,newPassword}`（需登录） |
| GET | `/api/state` | 拉取字段 / 任务 / 偏好 / 是否已初始化 |
| PUT | `/api/state` | 整体保存 |
| POST | `/api/attachments` | multipart 上传，返回 `{id,name,size,mime}` |
| GET | `/api/attachments/:id` | 鉴权后读取文件（预览/下载） |

## 前端结构

```
git.html                入口（构建后由 Node 在 / 提供）
src/api/                XHR 客户端、状态 hydrate/serialize
src/domain/             字段契约、排序筛选、重复、颜色、过期判断
src/fieldTypes/         15 种字段类型，一种一个文件
src/views/              全部任务、甘特图、依赖图
src/components/         属性面板、登录页、筛选条、Markdown
server/                 Node 服务（index / db / auth）
deploy/nginx.conf.example
```

### 字段是 schema，不是用户输入

字段 id 由 `src/domain/schema.ts` 的 `FIELD_IDS` 固定，视图按语义 id 读取：
甘特图只认 `start` / `due`，依赖图只认 `blocked_by`。面板顺序由 `fields.order` 决定：
任务描述 → 状态 → 子步骤 → 开始时间 → 截止时间 → 重复 → 颜色 → 备注 → 标签 → 附件 → 前置任务。

- `子步骤` 是 `inline` 字段：圆形按钮勾选，完成比例就是进度；拖动排序。
- `重复`：每天 / 每周 / 自定义（天+小时+分钟）。任务完成时复制一份，状态回"未开始"、
  子步骤取消勾选；时间按间隔平移，若仍过期就继续叠加到不早于当前时间；内部 id 重新生成。
- `颜色`：统一存 `#RRGGBB`，预定义色只是常用值，也支持取色板和十六进制输入。
- `标签`：从已有标签下拉选择 + 新建；`备注`：Markdown 渲染（marked + DOMPurify）。
- `附件`：文本/图片弹窗预览（右上关闭、右下下载），其它类型点击直接下载。

跨视图约定（新视图也必须遵守）：

- **过期**：截止时间早于现在且任务未完成 → 日期文字 `error.main`；统一用
  `domain/completion.ts::isTaskOverdue`。
- **颜色**：影响列表标题、甘特图左侧标题、依赖图节点标题和卡片底色；统一用
  `domain/taskColor.ts::taskColorOf`。

## 部署到树莓派（MariaDB 11.8.9 + nginx）

在树莓派上（已经装了 MariaDB）：

```sql
CREATE DATABASE tsklist CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tsklist'@'127.0.0.1' IDENTIFIED BY '<强密码>';
GRANT ALL PRIVILEGES ON tsklist.* TO 'tsklist'@'127.0.0.1';
```

完整步骤（含 git clone、Windows 构建、scp、systemd、nginx、更新、备份、
故障排查）见 **[deploy/README.md](deploy/README.md)**，模板文件：

- `deploy/tsklist.service`：systemd 单元
- `deploy/nginx.conf.example`：把 `/tsklist/` 反代到 `127.0.0.1:3000`

最短流程：

```bash
# 树莓派：拿代码、装运行依赖、写 .env
sudo mkdir -p /opt/tsklist && sudo chown "$USER":"$USER" /opt/tsklist
git clone https://github.com/2333-not-found/Tsklist.git /opt/tsklist
cd /opt/tsklist && sudo npm i -g pnpm && pnpm install --prod
cp .env.example .env && nano .env && chmod 600 .env

# Windows：构建后把 dist 拷过去
pnpm build
scp -r dist/* pi@raspberrypi.local:/opt/tsklist/dist/

# 树莓派：常驻 + 反代
sudo cp deploy/tsklist.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now tsklist
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/tsklist
sudo ln -s /etc/nginx/sites-available/tsklist /etc/nginx/sites-enabled/tsklist
sudo nginx -t && sudo systemctl reload nginx
```

然后访问 `http://<pi>/tsklist/`。

性能：

- Node 只托管静态文件 + JSON API，实测常驻约 60–90MB；MariaDB 是独立进程。
- `dist` 约 1MB（gzip 后约 300KB），`assets/` 带 hash，Node 已经设置一年 immutable 缓存。
- 不要在树莓派上跑 `vite build`；构建放在开发机。
- 附件按 25MB 限制，存在 `data/uploads/`，数据库只存元数据。

安全边界：个人自用级别——scrypt 哈希、HttpOnly/SameSite=Lax Cookie、单账号限制；
还没有做登录限流、附件病毒扫描和 CSRF token，公网部署建议再加一层 HTTPS 和限流。
