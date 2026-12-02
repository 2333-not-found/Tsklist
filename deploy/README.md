# 树莓派部署（MariaDB 11.8.9 + Node + nginx）

目标结构：

```
浏览器 ──http://<pi>/tsklist/──► nginx ──► 127.0.0.1:3000 (Node)
                                              ├── dist/ 前端静态文件
                                              ├── /api  JSON 接口
                                              └── data/uploads/ 附件
MariaDB 11.8.9（本机 3306）◄── Node 通过 127.0.0.1 连接
```

Node 同时托管前端和 API，所以**不需要**再单独装静态服务器。前端构建在开发机上完成。

## 0. 前提

树莓派上：

- Raspberry Pi OS（64 位），已装 MariaDB 11.8.9。
- Node.js 22+（Vite 构建不在板子上跑，但运行时建议 22 LTS）。
- nginx。
- 能用 SSH 从 Windows 登录，例如 `pi@raspberrypi.local`。

```bash
# Node 22（如果还没装）
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx unzip

node -v
mysql --version
```

## 1. 建数据库和账号

在树莓派上：

```sql
CREATE DATABASE tsklist CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tsklist'@'localhost' IDENTIFIED BY '换成强密码';
CREATE USER 'tsklist'@'127.0.0.1' IDENTIFIED BY '换成强密码';
GRANT ALL PRIVILEGES ON tsklist.* TO 'tsklist'@'localhost';
GRANT ALL PRIVILEGES ON tsklist.* TO 'tsklist'@'127.0.0.1';
FLUSH PRIVILEGES;
```

表不用手动建，Node 启动时按 `CREATE TABLE IF NOT EXISTS` 自动创建。

## 2. 在树莓派上拿代码

仓库是公开的，直接 clone：

```bash
sudo mkdir -p /opt/tsklist
sudo chown -R "$USER":"$USER" /opt/tsklist
git clone https://github.com/2333-not-found/Tsklist.git /opt/tsklist
cd /opt/tsklist
```

> `dist/`、`.env`、`data/` 都不在仓库里（.gitignore 已排除），下一步单独放。

装运行依赖（会按 lockfile 安装；`--prod` 不装测试/构建工具）：

```bash
sudo npm install -g pnpm
pnpm install --prod
```

## 3. 在 Windows 上构建前端，再拷到树莓派

在开发机项目根目录：

```powershell
pnpm build

# 远端先建好目录
ssh pi@raspberrypi.local "mkdir -p /opt/tsklist/dist"

# 拷构建产物（scp 在 Windows 10+ 自带；没有就用 WinSCP）
scp -r dist/* pi@raspberrypi.local:/opt/tsklist/dist/
```

如果 `dist/` 里还有旧文件，先 `ssh ... "rm -rf /opt/tsklist/dist/*"` 再拷，避免残留旧 hash 资源。

## 4. 配置 .env

在树莓派上：

```bash
cd /opt/tsklist
cp .env.example .env
nano .env
chmod 600 .env
```

至少改这几项：

```ini
PORT=3000
HOST=127.0.0.1

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=tsklist
DB_PASSWORD=和上面 SQL 一致的强密码
DB_NAME=tsklist

SESSION_DAYS=30
PRIMARY_USERNAME=2333
PRIMARY_PASSWORD=首次启动时给 2333 的密码（登录后马上改）
COOKIE_SECURE=0        # 上 HTTPS 后改成 1
```

说明：

- `PRIMARY_PASSWORD` 只在 `2333` 这个账号**不存在**时用于创建；之后改密码走界面。
- 服务每次启动会删除 `2333` 以外的账号（旧多用户库收口用）。
- `.env` 里是数据库密码，**不要提交、不要放进 git**。

## 5. 先手工跑一次

```bash
cd /opt/tsklist
node server/index.mjs
```

另开一个 SSH 窗口：

```bash
curl -I http://127.0.0.1:3000/
# 200，且返回 git.html
```

浏览器访问 `http://<树莓派IP>:3000/` 应该能看到登录页（这只用于本机验证，
正式入口走 nginx 的 `/tsklist/`）。按 Ctrl+C 停掉。

## 6. systemd 常驻

仓库里有模板 `deploy/tsklist.service`：

```bash
sudo cp deploy/tsklist.service /etc/systemd/system/tsklist.service
sudo nano /etc/systemd/system/tsklist.service   # 改 User=pi 为实际用户
sudo systemctl daemon-reload
sudo systemctl enable --now tsklist
sudo systemctl status tsklist
sudo journalctl -u tsklist -f
```

## 7. nginx 二级目录反代

```bash
sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/tsklist
sudo ln -s /etc/nginx/sites-available/tsklist /etc/nginx/sites-enabled/tsklist
sudo nginx -t
sudo systemctl reload nginx
```

访问：

```
http://<树莓派IP>/tsklist/
```

nginx 里的 `proxy_pass http://127.0.0.1:3000/;` 末尾的 `/` 会把 `/tsklist/` 前缀剥掉，
Node 仍然按 `/` 和 `/api/...` 处理；前端 `base: './'` 和相对 API 路径会跟着 `/tsklist/` 走。

## 8. 登录并改密码

- 账号：`2333`
- 密码：第 4 步 `.env` 里的 `PRIMARY_PASSWORD`
- 登录后点右上角账户按钮 → **修改密码**。

**如果首次用的是 `123456`，登录后第一件事就是改掉。** 仓库是公开的，默认口令等于公开口令。

## 9. 更新版本

开发机：

```powershell
git push
pnpm build
ssh pi@raspberrypi.local "rm -rf /opt/tsklist/dist/*"
scp -r dist/* pi@raspberrypi.local:/opt/tsklist/dist/
```

树莓派：

```bash
cd /opt/tsklist
git pull
pnpm install --prod        # 只有依赖变化时才需要
sudo systemctl restart tsklist
```

数据库表结构目前靠 `CREATE TABLE IF NOT EXISTS`；以后加列/改表需要手动写 SQL 或加迁移脚本，
不要指望自动迁移。

## 10. 备份

```bash
# 数据库
mysqldump -u tsklist -p tsklist > ~/tsklist-$(date +%F).sql

# 附件
tar czf ~/tsklist-uploads-$(date +%F).tgz -C /opt/tsklist data/uploads
```

建议把这两个文件定期拉到别的机器。

## 11. HTTPS（强烈建议）

用 certbot 或现有证书配置 443；然后：

```bash
# /opt/tsklist/.env
COOKIE_SECURE=1

sudo systemctl restart tsklist
sudo systemctl reload nginx
```

`COOKIE_SECURE=1` 时 Cookie 带 `Secure`，必须走 HTTPS，否则登录会话不会保存。

## 12. 常见问题

| 现象 | 排查 |
| --- | --- |
| 502 Bad Gateway | `systemctl status tsklist`、`journalctl -u tsklist`，确认 3000 在监听 |
| 登录后立刻又回登录页 | 是否 HTTPS 但 `COOKIE_SECURE=0`，或反代路径/域名不一致 |
| 上传附件 413 | nginx `client_max_body_size 30m`；Node 自身限制 25MB |
| 数据库连接失败 | `.env` 的账号/密码、`127.0.0.1` 用户是否授权、MariaDB 是否在跑 |
| 附件保存失败 | `/opt/tsklist/data/uploads` 是否属于运行用户、可写 |
| 页面白屏/资源 404 | `dist/` 是否拷全；`/tsklist` 是否被 301 到 `/tsklist/` |
| 端口 3000 外网可访问 | 应只监听 `127.0.0.1`，用防火墙挡住 3000，只放 80/443 |

## 13. 安全检查清单

- [ ] 已把 `2333` 的密码从 `123456` 改掉。
- [ ] `DB_PASSWORD` 不是 `tsklist`，数据库只监听本机。
- [ ] `.env` 权限 600，且从未提交到 git。
- [ ] 3000 端口没有暴露到公网。
- [ ] 已上 HTTPS，`COOKIE_SECURE=1`。
- [ ] 定期备份数据库和 `data/uploads/`。
- [ ] 没有在仓库里放 API key、token、私钥（当前审计结果：无）。
