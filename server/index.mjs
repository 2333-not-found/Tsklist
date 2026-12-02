import http from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import Busboy from 'busboy';

import {
  clearSessionCookie,
  hashPassword,
  newSessionToken,
  parseCookies,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  sessionCookie,
  verifyPassword,
} from './auth.mjs';
import {
  createSession,
  createUser,
  deleteOtherSessions,
  deleteOtherUsers,
  deleteSession,
  findAttachment,
  findSession,
  findUserByUsername,
  initSchema,
  insertAttachment,
  pool,
  readState,
  updateUserPassword,
  writeState,
} from './db.mjs';

const projectRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const distDir = path.resolve(process.env.DIST_DIR ?? path.join(projectRoot, 'dist'));
const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? path.join(projectRoot, 'data', 'uploads'));
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const secureCookie = process.env.COOKIE_SECURE === '1';
const PRIMARY_USERNAME = process.env.PRIMARY_USERNAME ?? '2333';
const PRIMARY_PASSWORD = process.env.PRIMARY_PASSWORD ?? '123456';

if (!process.env.PRIMARY_PASSWORD) {
  console.warn('[security] 未设置 PRIMARY_PASSWORD，新库将使用默认密码 123456，登录后请立即修改');
}
if (!process.env.DB_PASSWORD) {
  console.warn('[security] 未设置 DB_PASSWORD，正在使用默认数据库密码');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}

async function readJson(req, limit = 10 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, '请求体过大');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'JSON 解析失败');
  }
}

function readCookies(req) {
  return parseCookies(req.headers.cookie);
}

async function currentUser(req) {
  const token = readCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  return findSession(token);
}

function startSession(res, userId) {
  const token = newSessionToken();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  return createSession(token, userId, expiresAt).then(() => {
    res.setHeader('Set-Cookie', sessionCookie(token, { secure: secureCookie }));
    return token;
  });
}

function normalizeUsername(value) {
  return String(value ?? '').trim();
}

async function handleAuth(req, res, pathname) {
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    throw new HttpError(403, '注册已关闭');
  }

  if (pathname === '/api/auth/login' && req.method === 'POST') {
    const body = await readJson(req, 64 * 1024);
    const username = normalizeUsername(body.username);
    if (username !== PRIMARY_USERNAME) throw new HttpError(401, '用户名或密码错误');
    const user = await findUserByUsername(username);
    if (!user || !verifyPassword(String(body.password ?? ''), user.salt, user.password_hash)) {
      throw new HttpError(401, '用户名或密码错误');
    }
    await startSession(res, user.id);
    return sendJson(res, 200, { user: { username: user.username } });
  }

  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const token = readCookies(req)[SESSION_COOKIE];
    if (token) await deleteSession(token);
    res.setHeader('Set-Cookie', clearSessionCookie());
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const user = await currentUser(req);
    if (!user) throw new HttpError(401, '未登录');
    return sendJson(res, 200, { user: { username: user.username } });
  }

  return false;
}

async function handleApi(req, res, pathname) {
  if (pathname === '/api/auth/password' && req.method === 'POST') {
    const user = await currentUser(req);
    if (!user) throw new HttpError(401, '未登录');
    const body = await readJson(req, 64 * 1024);
    const currentPassword = String(body.currentPassword ?? '');
    const newPassword = String(body.newPassword ?? '');
    const fullUser = await findUserByUsername(user.username);
    if (
      !fullUser ||
      !verifyPassword(currentPassword, fullUser.salt, fullUser.password_hash)
    ) {
      throw new HttpError(400, '当前密码不正确');
    }
    if (newPassword.length < 6 || newPassword.length > 128) {
      throw new HttpError(400, '新密码长度需在 6-128 位之间');
    }
    if (newPassword === currentPassword) {
      throw new HttpError(400, '新密码不能与当前密码相同');
    }
    const { salt, hash } = hashPassword(newPassword);
    await updateUserPassword(user.id, hash, salt);
    const token = readCookies(req)[SESSION_COOKIE];
    if (token) await deleteOtherSessions(user.id, token);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/auth/')) {
    const handled = await handleAuth(req, res, pathname);
    if (handled !== false) return;
    throw new HttpError(404, '接口不存在');
  }

  const user = await currentUser(req);
  if (!user) throw new HttpError(401, '未登录');

  if (pathname === '/api/state') {
    if (req.method === 'GET') {
      const state = await readState(user.id);
      return sendJson(res, 200, { user: { username: user.username }, ...state });
    }
    if (req.method === 'PUT') {
      const body = await readJson(req, 12 * 1024 * 1024);
      if (!body || typeof body !== 'object') throw new HttpError(400, '数据格式不正确');
      await writeState(user.id, body);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/attachments' && req.method === 'POST') {
    const upload = await receiveUpload(req);
    const id = randomBytes(16).toString('hex');
    const storedPath = path.join(uploadDir, id);
    await writeFile(storedPath, upload.buffer);
    const name = upload.filename.slice(0, 255) || 'file';
    const mime = upload.mimeType || 'application/octet-stream';
    await insertAttachment(user.id, {
      id,
      name,
      mime,
      size: upload.buffer.length,
      storedPath,
    });
    return sendJson(res, 200, { id, name, size: upload.buffer.length, mime });
  }

  const attachmentMatch = /^\/api\/attachments\/([a-f0-9]{32})$/.exec(pathname);
  if (attachmentMatch && req.method === 'GET') {
    const attachment = await findAttachment(user.id, attachmentMatch[1]);
    if (!attachment) throw new HttpError(404, '附件不存在');
    const data = await readFile(attachment.storedPath);
    const asciiName = attachment.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    res.writeHead(200, {
      'content-type': attachment.mime,
      'content-length': data.length,
      'content-disposition': `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(
        attachment.name,
      )}`,
      'cache-control': 'private, max-age=3600',
      'x-content-type-options': 'nosniff',
    });
    return res.end(data);
  }

  throw new HttpError(404, '接口不存在');
}

function receiveUpload(req) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 4 },
    });
    let received = null;
    const chunks = [];
    let tooLarge = false;

    busboy.on('file', (_name, stream, info) => {
      if (received) {
        stream.resume();
        return;
      }
      received = info;
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('limit', () => {
        tooLarge = true;
      });
    });
    busboy.on('error', (error) => reject(new HttpError(400, error.message)));
    busboy.on('finish', () => {
      if (!received) return reject(new HttpError(400, '没有收到文件'));
      if (tooLarge) return reject(new HttpError(413, '文件超过 25MB'));
      resolve({ ...received, buffer: Buffer.concat(chunks) });
    });
    req.pipe(busboy);
  });
}

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method Not Allowed');
  const relative = pathname === '/' ? 'git.html' : pathname.replace(/^\/+/, '');
  const file = path.resolve(distDir, relative);
  if (file !== distDir && !file.startsWith(distDir + path.sep)) {
    return sendText(res, 403, 'Forbidden');
  }
  try {
    const data = await readFile(file);
    const extension = path.extname(file).toLowerCase();
    const isAsset = relative.startsWith('assets/');
    res.writeHead(200, {
      'content-type': MIME[extension] ?? 'application/octet-stream',
      'content-length': data.length,
      'cache-control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(data);
  } catch {
    sendText(res, 404, 'Not found');
  }
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return handleApi(req, res, pathname);
  }
  return serveStatic(req, res, pathname);
}

async function main() {
  await mkdir(uploadDir, { recursive: true });
  await initSchema();
  await ensurePrimaryUser();
  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 500) console.error('[api]', error);
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, status, { error: error instanceof HttpError ? error.message : '服务器错误' });
    });
  });
  server.listen(port, host, () => {
    console.log(`Tsklist server: http://${host}:${port}/`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      server.close(() => pool.end().then(() => process.exit(0)));
    });
  }
}

async function ensurePrimaryUser() {
  const existing = await findUserByUsername(PRIMARY_USERNAME);
  if (!existing) {
    const { salt, hash } = hashPassword(PRIMARY_PASSWORD);
    await createUser(PRIMARY_USERNAME, hash, salt);
    console.log(`已创建唯一账号 ${PRIMARY_USERNAME}`);
  }
  await deleteOtherUsers(PRIMARY_USERNAME);
}

main().catch((error) => {
  console.error('启动失败：', error);
  process.exit(1);
});
