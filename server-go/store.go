package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	username TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	salt TEXT NOT NULL,
	seeded INTEGER NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
	token TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL,
	created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fields (
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	id TEXT NOT NULL,
	type TEXT NOT NULL,
	label TEXT NOT NULL,
	config TEXT NOT NULL,
	sort_order INTEGER NOT NULL,
	is_primary INTEGER NOT NULL DEFAULT 0,
	hidden INTEGER NOT NULL DEFAULT 0,
	hint TEXT,
	PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS tasks (
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	id TEXT NOT NULL,
	sort_index INTEGER NOT NULL,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	PRIMARY KEY (user_id, id)
);

CREATE TABLE IF NOT EXISTS task_values (
	user_id INTEGER NOT NULL,
	task_id TEXT NOT NULL,
	field_id TEXT NOT NULL,
	field_value TEXT,
	PRIMARY KEY (user_id, task_id, field_id),
	FOREIGN KEY (user_id, task_id) REFERENCES tasks(user_id, id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS preferences (
	user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
	data TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
	id TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	mime TEXT NOT NULL,
	size INTEGER NOT NULL,
	stored_name TEXT NOT NULL,
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_attachments_user ON attachments(user_id);
`

type Field struct {
	ID      string          `json:"id"`
	Type    string          `json:"type"`
	Label   string          `json:"label"`
	Config  json.RawMessage `json:"config"`
	Order   int             `json:"order"`
	Primary bool            `json:"primary,omitempty"`
	Hidden  bool            `json:"hidden,omitempty"`
	Hint    string          `json:"hint,omitempty"`
}

type Task struct {
	ID        string         `json:"id"`
	CreatedAt string         `json:"createdAt"`
	UpdatedAt string         `json:"updatedAt"`
	Values    map[string]any `json:"values"`
}

type State struct {
	Seeded      bool           `json:"seeded"`
	Fields      []Field        `json:"fields"`
	Tasks       []Task         `json:"tasks"`
	Preferences map[string]any `json:"preferences"`
}

type User struct {
	ID       int64
	Username string
	Seeded   bool
}

type Attachment struct {
	ID         string
	Name       string
	Mime       string
	Size       int64
	StoredName string
}

type Store struct {
	db *sql.DB
}

func OpenStore(path string) (*Store, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	// 单用户场景，单连接足够，也能避免 SQLITE_BUSY。
	db.SetMaxOpenConns(1)
	for _, pragma := range []string{
		"PRAGMA foreign_keys = ON",
		"PRAGMA journal_mode = DELETE",
		"PRAGMA busy_timeout = 5000",
	} {
		if _, err := db.Exec(pragma); err != nil {
			db.Close()
			return nil, fmt.Errorf("%s: %w", pragma, err)
		}
	}
	for _, statement := range strings.Split(schema, ";") {
		if strings.TrimSpace(statement) == "" {
			continue
		}
		if _, err := db.Exec(statement); err != nil {
			db.Close()
			return nil, err
		}
	}
	return &Store{db: db}, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func nowISO() string {
	return time.Now().UTC().Format(time.RFC3339Nano)
}

// EnsurePrimaryUser 保证唯一账号存在，并清掉其它账号（含其任务/附件记录）。
func (s *Store) EnsurePrimaryUser(username, password string) error {
	var id int64
	err := s.db.QueryRow(`SELECT id FROM users WHERE username = ?`, username).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		hash, salt, hashErr := hashPassword(password)
		if hashErr != nil {
			return hashErr
		}
		_, err = s.db.Exec(
			`INSERT INTO users (username, password_hash, salt, seeded, created_at) VALUES (?, ?, ?, 0, ?)`,
			username, hash, salt, nowISO(),
		)
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	_, err = s.db.Exec(`DELETE FROM users WHERE username <> ?`, username)
	return err
}

func (s *Store) FindCredentials(username string) (id int64, hash, salt string, err error) {
	err = s.db.QueryRow(
		`SELECT id, password_hash, salt FROM users WHERE username = ?`, username,
	).Scan(&id, &hash, &salt)
	return
}

func (s *Store) CreateSession(token string, userID int64, expiresAt int64) error {
	_, err := s.db.Exec(
		`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
		token, userID, expiresAt, nowISO(),
	)
	return err
}

func (s *Store) FindSession(token string) (*User, error) {
	var expires int64
	var seeded int
	user := &User{}
	err := s.db.QueryRow(
		`SELECT s.expires_at, u.id, u.username, u.seeded
		   FROM sessions s JOIN users u ON u.id = s.user_id
		  WHERE s.token = ?`, token,
	).Scan(&expires, &user.ID, &user.Username, &seeded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if expires <= time.Now().UnixMilli() {
		_, _ = s.db.Exec(`DELETE FROM sessions WHERE token = ?`, token)
		return nil, nil
	}
	user.Seeded = seeded != 0
	return user, nil
}

func (s *Store) DeleteSession(token string) error {
	_, err := s.db.Exec(`DELETE FROM sessions WHERE token = ?`, token)
	return err
}

func (s *Store) DeleteOtherSessions(userID int64, keepToken string) error {
	_, err := s.db.Exec(`DELETE FROM sessions WHERE user_id = ? AND token <> ?`, userID, keepToken)
	return err
}

func (s *Store) UpdatePassword(userID int64, hash, salt string) error {
	_, err := s.db.Exec(`UPDATE users SET password_hash = ?, salt = ? WHERE id = ?`, hash, salt, userID)
	return err
}

func (s *Store) ReadState(userID int64) (*State, error) {
	state := &State{
		Fields:      []Field{},
		Tasks:       []Task{},
		Preferences: map[string]any{},
	}
	var seeded int
	if err := s.db.QueryRow(`SELECT seeded FROM users WHERE id = ?`, userID).Scan(&seeded); err != nil {
		return nil, err
	}
	state.Seeded = seeded != 0

	fieldRows, err := s.db.Query(
		`SELECT id, type, label, config, sort_order, is_primary, hidden, hint
		   FROM fields WHERE user_id = ? ORDER BY sort_order, id`, userID,
	)
	if err != nil {
		return nil, err
	}
	defer fieldRows.Close()
	for fieldRows.Next() {
		var f Field
		var config string
		var primary, hidden int
		var hint sql.NullString
		if err := fieldRows.Scan(&f.ID, &f.Type, &f.Label, &config, &f.Order, &primary, &hidden, &hint); err != nil {
			return nil, err
		}
		f.Config = json.RawMessage(config)
		if len(f.Config) == 0 || !json.Valid(f.Config) {
			f.Config = json.RawMessage(`{}`)
		}
		f.Primary = primary != 0
		f.Hidden = hidden != 0
		if hint.Valid {
			f.Hint = hint.String
		}
		state.Fields = append(state.Fields, f)
	}

	valueRows, err := s.db.Query(
		`SELECT task_id, field_id, field_value FROM task_values WHERE user_id = ?`, userID,
	)
	if err != nil {
		return nil, err
	}
	values := map[string]map[string]any{}
	for valueRows.Next() {
		var taskID, fieldID string
		var raw sql.NullString
		if err := valueRows.Scan(&taskID, &fieldID, &raw); err != nil {
			valueRows.Close()
			return nil, err
		}
		if values[taskID] == nil {
			values[taskID] = map[string]any{}
		}
		if !raw.Valid {
			values[taskID][fieldID] = nil
			continue
		}
		var value any
		if err := json.Unmarshal([]byte(raw.String), &value); err != nil {
			value = raw.String
		}
		values[taskID][fieldID] = value
	}
	valueRows.Close()

	taskRows, err := s.db.Query(
		`SELECT id, created_at, updated_at FROM tasks WHERE user_id = ? ORDER BY sort_index, id`, userID,
	)
	if err != nil {
		return nil, err
	}
	defer taskRows.Close()
	for taskRows.Next() {
		var task Task
		if err := taskRows.Scan(&task.ID, &task.CreatedAt, &task.UpdatedAt); err != nil {
			return nil, err
		}
		task.Values = values[task.ID]
		if task.Values == nil {
			task.Values = map[string]any{}
		}
		state.Tasks = append(state.Tasks, task)
	}

	var preferences string
	err = s.db.QueryRow(`SELECT data FROM preferences WHERE user_id = ?`, userID).Scan(&preferences)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if preferences != "" {
		if err := json.Unmarshal([]byte(preferences), &state.Preferences); err != nil {
			state.Preferences = map[string]any{}
		}
	}
	return state, nil
}

func (s *Store) WriteState(userID int64, state *State) error {
	if len(state.Fields) > 200 {
		return errors.New("字段数量过多")
	}
	if len(state.Tasks) > 5000 {
		return errors.New("任务数量过多")
	}

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.Exec(`DELETE FROM task_values WHERE user_id = ?`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM tasks WHERE user_id = ?`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM fields WHERE user_id = ?`, userID); err != nil {
		return err
	}

	fieldStmt, err := tx.Prepare(
		`INSERT INTO fields (user_id, id, type, label, config, sort_order, is_primary, hidden, hint)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	)
	if err != nil {
		return err
	}
	defer fieldStmt.Close()
	for _, field := range state.Fields {
		if field.ID == "" {
			return errors.New("字段 id 不能为空")
		}
		config := field.Config
		if len(config) == 0 || !json.Valid(config) {
			config = json.RawMessage(`{}`)
		}
		hint := any(nil)
		if field.Hint != "" {
			hint = field.Hint
		}
		if _, err := fieldStmt.Exec(
			userID, field.ID, field.Type, field.Label, string(config), field.Order,
			boolInt(field.Primary), boolInt(field.Hidden), hint,
		); err != nil {
			return err
		}
	}

	taskStmt, err := tx.Prepare(
		`INSERT INTO tasks (user_id, id, sort_index, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`,
	)
	if err != nil {
		return err
	}
	defer taskStmt.Close()

	valueStmt, err := tx.Prepare(
		`INSERT INTO task_values (user_id, task_id, field_id, field_value) VALUES (?, ?, ?, ?)`,
	)
	if err != nil {
		return err
	}
	defer valueStmt.Close()

	for i, task := range state.Tasks {
		if task.ID == "" {
			return errors.New("任务 id 不能为空")
		}
		created := task.CreatedAt
		if created == "" {
			created = nowISO()
		}
		updated := task.UpdatedAt
		if updated == "" {
			updated = created
		}
		if _, err := taskStmt.Exec(userID, task.ID, i, created, updated); err != nil {
			return err
		}
		for fieldID, value := range task.Values {
			raw, err := json.Marshal(value)
			if err != nil {
				return err
			}
			if _, err := valueStmt.Exec(userID, task.ID, fieldID, string(raw)); err != nil {
				return err
			}
		}
	}

	preferences := state.Preferences
	if preferences == nil {
		preferences = map[string]any{}
	}
	rawPreferences, err := json.Marshal(preferences)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(
		`INSERT INTO preferences (user_id, data) VALUES (?, ?)
		 ON CONFLICT(user_id) DO UPDATE SET data = excluded.data`,
		userID, string(rawPreferences),
	); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE users SET seeded = 1 WHERE id = ?`, userID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) InsertAttachment(userID int64, a Attachment) error {
	_, err := s.db.Exec(
		`INSERT INTO attachments (id, user_id, name, mime, size, stored_name, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`,
		a.ID, userID, a.Name, a.Mime, a.Size, a.StoredName, nowISO(),
	)
	return err
}

func (s *Store) FindAttachment(userID int64, id string) (*Attachment, error) {
	a := &Attachment{}
	err := s.db.QueryRow(
		`SELECT id, name, mime, size, stored_name FROM attachments WHERE id = ? AND user_id = ?`,
		id, userID,
	).Scan(&a.ID, &a.Name, &a.Mime, &a.Size, &a.StoredName)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return a, nil
}

func boolInt(value bool) int {
	if value {
		return 1
	}
	return 0
}
