# 树莓派部署（单文件二进制 + nginx）

目标：把 `release/tsklist-linux-arm64` 拷到树莓派，`systemd` 常驻，nginx 反代到
`/tsklist/`。**不需要 Node、MariaDB、Docker**，所有数据在二进制旁边的 `.data/`。

## 0. 前提

- 树莓派 64 位系统（aarch64）。
- nginx。
- 能从 Windows SSH 登录，例如 `pi@raspberrypi.local`。

## 1. 在 Windows 上构建

需要 Go 1.26+（脚本会优先找 `.tools/go/bin/go.exe`，再找 PATH 里的 `go`）：

```powershell
pnpm install
pnpm release
```

产物：

```
release/tsklist-windows-amd64.exe
release/tsklist-linux-arm64        ← 树莓派用这个
release/tsklist-linux-amd64
```

Linux 产物用 `CGO_ENABLED=0` 构建，是静态二进制，不装任何运行时依赖。

## 2. 拷到树莓派

```bash
sudo mkdir -p /opt/tsklist
sudo chown -R "$USER":"$USER" /opt/tsklist
```

```powershell
scp release/tsklist-linux-arm64 pi@raspberrypi.local:/opt/tsklist/
scp .env.example pi@raspberrypi.local:/opt/tsklist/
```

```bash
ssh pi@raspberrypi.local
cd /opt/tsklist
chmod +x tsklist-linux-arm64
cp .env.example .env
nano .env
chmod 600 .env
```

`.env` 关键项：

```ini
PORT=3000
HOST=127.0.0.1
PRIMARY_USERNAME=2333
PRIMARY_PASSWORD=首次登录密码（登录后立刻改）
COOKIE_SECURE=0
```

数据目录默认是 `/opt/tsklist/.data/`；要放别处就设 `DATA_DIR`。

## 3. 先手工跑一次

```bash
cd /opt/tsklist
./tsklist-linux-arm64
```

另开窗口：

```bash
curl -I http://127.0.0.1:3000/
```

浏览器访问 `http://<树莓派IP>:3000/` 验证登录。Ctrl+C 停掉。

第一次启动会创建：

```
.data/data.db
.data/files/
```

## 4. systemd

```bash
sudo cp deploy/tsklist.service /etc/systemd/system/tsklist.service
sudo nano /etc/systemd/system/tsklist.service   # 改 User=pi 和二进制路径
sudo systemctl daemon-reload
sudo systemctl enable --now tsklist
sudo systemctl status tsklist
sudo journalctl -u tsklist -f
```

## 5. nginx 二级目录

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

`proxy_pass http://127.0.0.1:3000/;` 末尾的 `/` 会剥掉 `/tsklist/` 前缀；前端资源用相对路径，
二进制按 `/` 和 `/api/...` 提供，不需要额外配置。

## 6. 更新

```powershell
pnpm release
scp release/tsklist-linux-arm64 pi@raspberrypi.local:/opt/tsklist/
```

```bash
ssh pi@raspberrypi.local
sudo systemctl restart tsklist
```

`.data/` 不受影响。数据库表结构目前靠 `CREATE TABLE IF NOT EXISTS`；如果以后改了表结构，
需要手动 SQL 或额外的迁移步骤。

## 7. 备份

```bash
# 最稳妥：停服务再拷，保证 data.db 一致
sudo systemctl stop tsklist
tar czf ~/tsklist-$(date +%F).tgz -C /opt/tsklist .data
sudo systemctl start tsklist
```

`.data/data.db` 是普通 SQLite 文件，`.data/files/` 是附件；整个目录复制即可迁移到新机器。

在线备份也可以用：

```bash
sqlite3 /opt/tsklist/.data/data.db ".backup '/tmp/tsklist-$(date +%F).db'"
```

（需要装 `sqlite3` 命令行；程序本身不需要它。）

## 8. HTTPS

nginx 配好 443 后，把 `.env` 改为：

```ini
COOKIE_SECURE=1
```

然后 `sudo systemctl restart tsklist`。否则浏览器不会保存 Secure Cookie，表现为登录后又回登录页。

## 9. 常见问题

| 现象 | 排查 |
| --- | --- |
| 服务启动即退出 | `journalctl -u tsklist`；`.data/` 是否可写、端口是否被占用 |
| 502 | 二进制没在 3000 监听，或 systemd 用户名/路径不对 |
| 登录后又回登录页 | HTTPS 配了但 `COOKIE_SECURE=0`（或反过来） |
| 上传 413 | nginx `client_max_body_size 30m`；程序限制 25MB |
| 附件保存失败 | `.data/files/` 是否属于服务用户、可写 |
| 页面 404 | 构建时 `dist/` 是否被嵌进去；重新 `pnpm release` |
| 忘记密码 | 停服务，删掉 `.data/data.db` 会清空全部数据；不想清空就手动改库或先备份再重置 |

## 10. Windows 便携使用

把 `tsklist-windows-amd64.exe` 放到任意目录，双击/命令行运行；数据在同目录 `.data/`。
想换端口就在旁边放 `.env` 写 `PORT=...`。备份整个目录（或只拷 `.data/`）即可。

## 11. 安全检查清单

- [ ] 已把 `2333` 的密码从 `123456` 改掉。
- [ ] `.env` 权限 600，没有提交到 git（`.gitignore` 已排除）。
- [ ] 3000 端口只监听 `127.0.0.1`，公网只开 80/443。
- [ ] 已上 HTTPS，`COOKIE_SECURE=1`。
- [ ] 定期备份 `.data/`。
- [ ] 仓库里没有 API key、token、私钥（当前审计：无）。
