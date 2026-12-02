import mysql from 'mysql2/promise';

export const pool = mysql.createPool({
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'tsklist',
  password: process.env.DB_PASSWORD ?? 'tsklist',
  database: process.env.DB_NAME ?? 'tsklist',
  charset: 'utf8mb4',
  connectionLimit: Number(process.env.DB_POOL ?? 5),
  waitForConnections: true,
  enableKeepAlive: true,
});

const DDL = [
  `CREATE TABLE IF NOT EXISTS users (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    password_hash VARCHAR(128) NOT NULL,
    salt VARCHAR(64) NOT NULL,
    seeded TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(40) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token CHAR(64) PRIMARY KEY,
    user_id BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    INDEX idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS fields (
    user_id BIGINT NOT NULL,
    id VARCHAR(64) NOT NULL,
    type VARCHAR(32) NOT NULL,
    label VARCHAR(128) NOT NULL,
    config LONGTEXT NOT NULL,
    sort_order INT NOT NULL,
    is_primary TINYINT(1) NOT NULL DEFAULT 0,
    hidden TINYINT(1) NOT NULL DEFAULT 0,
    hint VARCHAR(255) NULL,
    PRIMARY KEY (user_id, id),
    CONSTRAINT fk_fields_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS tasks (
    user_id BIGINT NOT NULL,
    id VARCHAR(64) NOT NULL,
    sort_index INT NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (user_id, id),
    CONSTRAINT fk_tasks_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS task_values (
    user_id BIGINT NOT NULL,
    task_id VARCHAR(64) NOT NULL,
    field_id VARCHAR(64) NOT NULL,
    field_value LONGTEXT NULL,
    PRIMARY KEY (user_id, task_id, field_id),
    CONSTRAINT fk_values_task FOREIGN KEY (user_id, task_id) REFERENCES tasks(user_id, id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS preferences (
    user_id BIGINT PRIMARY KEY,
    data LONGTEXT NOT NULL,
    CONSTRAINT fk_pref_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS attachments (
    id CHAR(32) PRIMARY KEY,
    user_id BIGINT NOT NULL,
    name VARCHAR(255) NOT NULL,
    mime VARCHAR(127) NOT NULL,
    size INT NOT NULL,
    stored_path VARCHAR(255) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    INDEX idx_attachments_user (user_id),
    CONSTRAINT fk_attachments_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

export async function initSchema() {
  for (const statement of DDL) {
    await pool.query(statement);
  }
}

export async function findUserByUsername(username) {
  const [rows] = await pool.query(
    'SELECT id, username, password_hash, salt, seeded FROM users WHERE username = ? LIMIT 1',
    [username],
  );
  return rows[0] ?? null;
}

export async function createUser(username, passwordHash, salt) {
  const createdAt = new Date().toISOString();
  const [result] = await pool.query(
    'INSERT INTO users (username, password_hash, salt, seeded, created_at) VALUES (?, ?, ?, 0, ?)',
    [username, passwordHash, salt, createdAt],
  );
  return { id: result.insertId, username, seeded: 0 };
}

export async function createSession(token, userId, expiresAt) {
  await pool.query(
    'INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [token, userId, expiresAt, new Date().toISOString()],
  );
}

export async function findSession(token) {
  const [rows] = await pool.query(
    `SELECT s.token, s.expires_at, u.id, u.username, u.seeded
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? LIMIT 1`,
    [token],
  );
  const row = rows[0];
  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    await deleteSession(token);
    return null;
  }
  return { id: Number(row.id), username: row.username, seeded: Boolean(row.seeded) };
}

export async function deleteOtherUsers(username) {
  await pool.query('DELETE FROM users WHERE username <> ?', [username]);
}

export async function updateUserPassword(userId, passwordHash, salt) {
  await pool.query('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?', [
    passwordHash,
    salt,
    userId,
  ]);
}

export async function deleteOtherSessions(userId, keepToken) {
  await pool.query('DELETE FROM sessions WHERE user_id = ? AND token <> ?', [userId, keepToken]);
}

export async function deleteSession(token) {
  await pool.query('DELETE FROM sessions WHERE token = ?', [token]);
}

export async function readState(userId) {
  const [fieldRows] = await pool.query(
    'SELECT id, type, label, config, sort_order, is_primary, hidden, hint FROM fields WHERE user_id = ? ORDER BY sort_order, id',
    [userId],
  );
  const [taskRows] = await pool.query(
    'SELECT id, created_at, updated_at FROM tasks WHERE user_id = ? ORDER BY sort_index, id',
    [userId],
  );
  const [valueRows] = await pool.query(
    'SELECT task_id, field_id, field_value FROM task_values WHERE user_id = ?',
    [userId],
  );
  const [preferenceRows] = await pool.query('SELECT data FROM preferences WHERE user_id = ?', [userId]);
  const [userRows] = await pool.query('SELECT seeded FROM users WHERE id = ?', [userId]);

  const valuesByTask = new Map();
  for (const row of valueRows) {
    const list = valuesByTask.get(row.task_id) ?? {};
    try {
      list[row.field_id] = row.field_value === null ? null : JSON.parse(row.field_value);
    } catch {
      list[row.field_id] = row.field_value;
    }
    valuesByTask.set(row.task_id, list);
  }

  const fields = fieldRows.map((row) => {
    const field = {
      id: row.id,
      type: row.type,
      label: row.label,
      config: safeParse(row.config, {}),
      order: Number(row.sort_order),
    };
    if (row.is_primary) field.primary = true;
    if (row.hidden) field.hidden = true;
    if (row.hint) field.hint = row.hint;
    return field;
  });

  const tasks = taskRows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    values: valuesByTask.get(row.id) ?? {},
  }));

  return {
    seeded: Boolean(userRows[0]?.seeded),
    fields,
    tasks,
    preferences: preferenceRows.length ? safeParse(preferenceRows[0].data, {}) : {},
  };
}

export async function writeState(userId, state) {
  const fields = Array.isArray(state.fields) ? state.fields : [];
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const preferences = state.preferences && typeof state.preferences === 'object' ? state.preferences : {};

  if (fields.length > 200) throw new Error('字段数量过多');
  if (tasks.length > 5000) throw new Error('任务数量过多');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query('DELETE FROM task_values WHERE user_id = ?', [userId]);
    await connection.query('DELETE FROM tasks WHERE user_id = ?', [userId]);
    await connection.query('DELETE FROM fields WHERE user_id = ?', [userId]);

    for (const [index, field] of fields.entries()) {
      await connection.query(
        `INSERT INTO fields (user_id, id, type, label, config, sort_order, is_primary, hidden, hint)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          String(field.id).slice(0, 64),
          String(field.type).slice(0, 32),
          String(field.label ?? '').slice(0, 128),
          JSON.stringify(field.config ?? {}),
          Number(field.order ?? index),
          field.primary ? 1 : 0,
          field.hidden ? 1 : 0,
          field.hint ? String(field.hint).slice(0, 255) : null,
        ],
      );
    }

    for (const [index, task] of tasks.entries()) {
      const createdAt = String(task.createdAt ?? new Date().toISOString()).slice(0, 40);
      const updatedAt = String(task.updatedAt ?? createdAt).slice(0, 40);
      await connection.query(
        'INSERT INTO tasks (user_id, id, sort_index, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [userId, String(task.id).slice(0, 64), index, createdAt, updatedAt],
      );

      for (const [fieldId, value] of Object.entries(task.values ?? {})) {
        if (value === undefined) continue;
        const raw = value === null ? null : JSON.stringify(value);
        await connection.query(
          'INSERT INTO task_values (user_id, task_id, field_id, field_value) VALUES (?, ?, ?, ?)',
          [userId, String(task.id).slice(0, 64), String(fieldId).slice(0, 64), raw],
        );
      }
    }

    await connection.query(
      `INSERT INTO preferences (user_id, data) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE data = VALUES(data)`,
      [userId, JSON.stringify(preferences)],
    );
    await connection.query('UPDATE users SET seeded = 1 WHERE id = ?', [userId]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function insertAttachment(userId, { id, name, mime, size, storedPath }) {
  await pool.query(
    `INSERT INTO attachments (id, user_id, name, mime, size, stored_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, name.slice(0, 255), mime.slice(0, 127), size, storedPath, new Date().toISOString()],
  );
}

export async function findAttachment(userId, id) {
  const [rows] = await pool.query(
    'SELECT id, name, mime, size, stored_path FROM attachments WHERE id = ? AND user_id = ? LIMIT 1',
    [id, userId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    mime: row.mime,
    size: Number(row.size),
    storedPath: row.stored_path,
  };
}

function safeParse(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}
