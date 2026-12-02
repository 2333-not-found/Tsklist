package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	maxAttachmentSize = 25 << 20 // 25MB
	maxStateSize      = 12 << 20 // 12MB
)

func writeJSON(w http.ResponseWriter, status int, value any) {
	body, err := json.Marshal(value)
	if err != nil {
		http.Error(w, "服务器错误", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func decodeJSON(w http.ResponseWriter, r *http.Request, limit int64, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	return json.NewDecoder(r.Body).Decode(dst)
}

func (a *App) currentUser(r *http.Request) *User {
	token := requestToken(r)
	if token == "" {
		return nil
	}
	user, err := a.store.FindSession(token)
	if err != nil {
		log.Printf("session lookup: %v", err)
		return nil
	}
	return user
}

func (a *App) requireUser(w http.ResponseWriter, r *http.Request) *User {
	user := a.currentUser(r)
	if user == nil {
		writeError(w, http.StatusUnauthorized, "未登录")
	}
	return user
}

func (a *App) handleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(w, r, 64<<10, &body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式不正确")
		return
	}
	username := strings.TrimSpace(body.Username)
	if username != a.cfg.PrimaryUser {
		writeError(w, http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	id, hash, salt, err := a.store.FindCredentials(username)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !verifyPassword(body.Password, salt, hash)) {
		writeError(w, http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	token, err := sessionToken()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	expiresAt := time.Now().Add(a.cfg.SessionTTL).UnixMilli()
	if err := a.store.CreateSession(token, id, expiresAt); err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	setSessionCookie(w, token, a.cfg.SessionTTL, a.cfg.CookieSecure)
	writeJSON(w, http.StatusOK, map[string]any{"user": map[string]string{"username": username}})
}

func (a *App) handleRegisterDisabled(w http.ResponseWriter, _ *http.Request) {
	writeError(w, http.StatusForbidden, "注册已关闭")
}

func (a *App) handleLogout(w http.ResponseWriter, r *http.Request) {
	if token := requestToken(r); token != "" {
		_ = a.store.DeleteSession(token)
	}
	clearSessionCookie(w)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *App) handleMe(w http.ResponseWriter, r *http.Request) {
	user := a.requireUser(w, r)
	if user == nil {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": map[string]string{"username": user.Username}})
}

func (a *App) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	user := a.requireUser(w, r)
	if user == nil {
		return
	}
	var body struct {
		CurrentPassword string `json:"currentPassword"`
		NewPassword     string `json:"newPassword"`
	}
	if err := decodeJSON(w, r, 64<<10, &body); err != nil {
		writeError(w, http.StatusBadRequest, "请求格式不正确")
		return
	}
	_, hash, salt, err := a.store.FindCredentials(user.Username)
	if err != nil || !verifyPassword(body.CurrentPassword, salt, hash) {
		writeError(w, http.StatusBadRequest, "当前密码不正确")
		return
	}
	if len(body.NewPassword) < 6 || len(body.NewPassword) > 128 {
		writeError(w, http.StatusBadRequest, "新密码长度需在 6-128 位之间")
		return
	}
	if body.NewPassword == body.CurrentPassword {
		writeError(w, http.StatusBadRequest, "新密码不能与当前密码相同")
		return
	}
	newHash, newSalt, err := hashPassword(body.NewPassword)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	if err := a.store.UpdatePassword(user.ID, newHash, newSalt); err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	if token := requestToken(r); token != "" {
		_ = a.store.DeleteOtherSessions(user.ID, token)
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *App) handleGetState(w http.ResponseWriter, r *http.Request) {
	user := a.requireUser(w, r)
	if user == nil {
		return
	}
	state, err := a.store.ReadState(user.ID)
	if err != nil {
		log.Printf("read state: %v", err)
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	response := struct {
		User map[string]string `json:"user"`
		*State
	}{
		User:  map[string]string{"username": user.Username},
		State: state,
	}
	writeJSON(w, http.StatusOK, response)
}

func (a *App) handlePutState(w http.ResponseWriter, r *http.Request) {
	user := a.requireUser(w, r)
	if user == nil {
		return
	}
	var state State
	if err := decodeJSON(w, r, maxStateSize, &state); err != nil {
		writeError(w, http.StatusBadRequest, "数据格式不正确")
		return
	}
	if err := a.store.WriteState(user.ID, &state); err != nil {
		log.Printf("write state: %v", err)
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (a *App) handleUpload(w http.ResponseWriter, r *http.Request) {
	user := a.requireUser(w, r)
	if user == nil {
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAttachmentSize+1<<20)
	if err := r.ParseMultipartForm(maxAttachmentSize + 1<<20); err != nil {
		writeError(w, http.StatusBadRequest, "上传失败：文件过大或格式不正确")
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "没有收到文件")
		return
	}
	defer file.Close()

	data, err := io.ReadAll(io.LimitReader(file, maxAttachmentSize+1))
	if err != nil {
		writeError(w, http.StatusBadRequest, "读取文件失败")
		return
	}
	if len(data) > maxAttachmentSize {
		writeError(w, http.StatusRequestEntityTooLarge, "文件超过 25MB")
		return
	}

	id, err := randomHex(16)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	name := filepath.Base(strings.ReplaceAll(header.Filename, "\\", "/"))
	if name == "" || name == "." || name == "/" {
		name = "file"
	}
	contentType := header.Header.Get("Content-Type")
	if contentType == "" || contentType == "application/octet-stream" {
		contentType = http.DetectContentType(data)
	}

	storedName := id // 磁盘名用 id，原始文件名可能重复，放在数据库里
	storedPath := filepath.Join(a.filesDir, storedName)
	if err := os.WriteFile(storedPath, data, 0o600); err != nil {
		log.Printf("write attachment: %v", err)
		writeError(w, http.StatusInternalServerError, "保存附件失败")
		return
	}
	if err := a.store.InsertAttachment(user.ID, Attachment{
		ID:         id,
		Name:       name,
		Mime:       contentType,
		Size:       int64(len(data)),
		StoredName: storedName,
	}); err != nil {
		_ = os.Remove(storedPath)
		log.Printf("insert attachment: %v", err)
		writeError(w, http.StatusInternalServerError, "保存附件失败")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":   id,
		"name": name,
		"size": len(data),
		"mime": contentType,
	})
}

func (a *App) handleAttachment(w http.ResponseWriter, r *http.Request) {
	user := a.requireUser(w, r)
	if user == nil {
		return
	}
	id := r.PathValue("id")
	if len(id) != 32 {
		writeError(w, http.StatusNotFound, "附件不存在")
		return
	}
	attachment, err := a.store.FindAttachment(user.ID, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}
	if attachment == nil {
		writeError(w, http.StatusNotFound, "附件不存在")
		return
	}
	if filepath.Base(attachment.StoredName) != attachment.StoredName {
		writeError(w, http.StatusNotFound, "附件不存在")
		return
	}
	file, err := os.Open(filepath.Join(a.filesDir, attachment.StoredName))
	if err != nil {
		writeError(w, http.StatusNotFound, "附件不存在")
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "服务器错误")
		return
	}

	w.Header().Set("Content-Type", attachment.Mime)
	w.Header().Set("Cache-Control", "private, max-age=3600")
	if disposition := mime.FormatMediaType("inline", map[string]string{"filename": attachment.Name}); disposition != "" {
		w.Header().Set("Content-Disposition", disposition)
	}
	http.ServeContent(w, r, attachment.Name, info.ModTime(), file)
}
