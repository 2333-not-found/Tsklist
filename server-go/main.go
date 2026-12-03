package main

import (
	"context"
	"embed"
	"errors"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"
)

//go:embed all:web/dist
var webAssets embed.FS

var version = "dev"

type Config struct {
	Host            string
	Port            string
	DataDir         string
	PrimaryUser     string
	PrimaryPassword string
	SessionTTL      time.Duration
	CookieSecure    bool
}

type App struct {
	store    *Store
	cfg      Config
	filesDir string
	staticFS fs.FS
}

func main() {
	exePath, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	exeDir := filepath.Dir(exePath)
	loadDotEnv(filepath.Join(exeDir, ".env"))
	cfg := loadConfig(exeDir)

	if err := os.MkdirAll(cfg.DataDir, 0o755); err != nil {
		log.Fatalf("创建数据目录失败: %v", err)
	}
	filesDir := filepath.Join(cfg.DataDir, "files")
	if err := os.MkdirAll(filesDir, 0o755); err != nil {
		log.Fatalf("创建附件目录失败: %v", err)
	}

	store, err := OpenStore(filepath.Join(cfg.DataDir, "data.db"))
	if err != nil {
		log.Fatalf("打开数据库失败: %v", err)
	}
	defer store.Close()

	if err := store.EnsurePrimaryUser(cfg.PrimaryUser, cfg.PrimaryPassword); err != nil {
		log.Fatalf("初始化账号失败: %v", err)
	}

	webRoot, err := fs.Sub(webAssets, "web/dist")
	if err != nil {
		log.Fatalf("读取内置前端失败: %v", err)
	}

	app := &App{store: store, cfg: cfg, filesDir: filesDir, staticFS: webRoot}
	mux := app.routes()
	handler := withSecurityHeaders(mux)

	address := net.JoinHostPort(cfg.Host, cfg.Port)
	server := &http.Server{
		Addr:              address,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}

	go func() {
		signals := make(chan os.Signal, 1)
		signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
		<-signals
		log.Println("正在关闭…")
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(ctx)
	}()

	log.Printf("Tsklist %s: http://%s/", version, address)
	log.Printf("数据目录: %s", cfg.DataDir)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func (a *App) routes() *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/auth/login", a.handleLogin)
	mux.HandleFunc("POST /api/auth/register", a.handleRegisterDisabled)
	mux.HandleFunc("POST /api/auth/logout", a.handleLogout)
	mux.HandleFunc("GET /api/auth/me", a.handleMe)
	mux.HandleFunc("POST /api/auth/password", a.handleChangePassword)
	mux.HandleFunc("GET /api/state", a.handleGetState)
	mux.HandleFunc("PUT /api/state", a.handlePutState)
	mux.HandleFunc("POST /api/attachments", a.handleUpload)
	mux.HandleFunc("GET /api/attachments/{id}", a.handleAttachment)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeError(w, http.StatusNotFound, "接口不存在")
	})
	mux.Handle("/", a.staticHandler())
	return mux
}

func (a *App) staticHandler() http.Handler {
	fileServer := http.FileServer(http.FS(a.staticFS))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "Method Not Allowed", http.StatusMethodNotAllowed)
			return
		}
		requestPath := r.URL.Path
		if requestPath == "/" {
			requestPath = "/git.html"
			r.URL.Path = requestPath
		}
		if strings.HasPrefix(requestPath, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if requestPath == "/git.html" {
			data, err := fs.ReadFile(a.staticFS, "git.html")
			if err != nil {
				http.Error(w, "Not found", http.StatusNotFound)
				return
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Header().Set("Content-Length", strconv.Itoa(len(data)))
			if r.Method == http.MethodHead {
				return
			}
			_, _ = w.Write(data)
			return
		}
		fileServer.ServeHTTP(w, r)
	})
}

func withSecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

func loadConfig(exeDir string) Config {
	dataDir := os.Getenv("DATA_DIR")
	if dataDir == "" {
		dataDir = filepath.Join(exeDir, "data")
	} else if !filepath.IsAbs(dataDir) {
		dataDir = filepath.Join(exeDir, dataDir)
	}
	days, err := strconv.Atoi(envOr("SESSION_DAYS", "30"))
	if err != nil || days <= 0 {
		days = 30
	}
	return Config{
		Host:            envOr("HOST", "127.0.0.1"),
		Port:            envOr("PORT", "3000"),
		DataDir:         dataDir,
		PrimaryUser:     envOr("PRIMARY_USERNAME", "2333"),
		PrimaryPassword: envOr("PRIMARY_PASSWORD", "123456"),
		SessionTTL:      time.Duration(days) * 24 * time.Hour,
		CookieSecure:    os.Getenv("COOKIE_SECURE") == "1",
	}
}

func envOr(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}

// loadDotEnv 读取可执行文件旁边的 .env；已存在的环境变量优先。
func loadDotEnv(path string) {
	data, err := os.ReadFile(path)
	if err != nil {
		return
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), `"'`)
		if key == "" || os.Getenv(key) != "" {
			continue
		}
		_ = os.Setenv(key, value)
	}
}
