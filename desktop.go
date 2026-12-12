package main

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const desktopAddr = "127.0.0.1:39571"
const desktopOrigin = "http://" + desktopAddr
const cookieName = "spses_desktop"

type desktopApp struct {
	dir, origin, secret, session string
	source                       githubSource
	buildMu                      sync.RWMutex
	current                      gameBuild
	builds                       map[string]gameBuild
	updateMu                     sync.Mutex
	pending                      *downloadWatch
	windows                      atomic.Int64
	lastActivity                 atomic.Int64
}

func randomKey() (string, error) {
	var b [32]byte
	_, err := rand.Read(b[:])
	return hex.EncodeToString(b[:]), err
}
func sign(key, value string) string {
	m := hmac.New(sha256.New, []byte(key))
	m.Write([]byte(value))
	return hex.EncodeToString(m.Sum(nil))
}
func same(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }
func tokenFor(key string) string {
	stamp := strconv.FormatInt(time.Now().Unix(), 10)
	return stamp + "." + sign(key, "launch:"+stamp)
}
func validToken(key, token string) bool {
	stamp, mac, ok := strings.Cut(token, ".")
	when, e := strconv.ParseInt(stamp, 10, 64)
	age := time.Now().Unix() - when
	return ok && e == nil && age >= -10 && age < 300 && same(mac, sign(key, "launch:"+stamp))
}
func localSecret(dir string) (string, error) {
	filename := filepath.Join(dir, "launch.key")
	for i := 0; i < 20; i++ {
		if b, e := os.ReadFile(filename); e == nil && len(b) == 64 {
			return string(b), nil
		}
		key, e := randomKey()
		if e != nil {
			return "", e
		}
		f, e := os.OpenFile(filename, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if e == nil {
			_, e = f.WriteString(key)
			ce := f.Close()
			if e == nil {
				e = ce
			}
			return key, e
		}
		if !errors.Is(e, os.ErrExist) {
			return "", e
		}
		time.Sleep(50 * time.Millisecond)
	}
	return "", errors.New("The desktop launcher could not read its local configuration.")
}
func newApp(dir, origin, key string) (*desktopApp, error) {
	session, err := randomKey()
	if err != nil {
		return nil, err
	}
	base := embeddedGame()
	a := &desktopApp{dir: dir, origin: origin, secret: key, session: session, current: base, builds: map[string]gameBuild{base.version: base}, source: githubSource{githubClient, "https://api.github.com"}}
	a.refresh()
	a.lastActivity.Store(time.Now().Unix())
	return a, nil
}
func (a *desktopApp) refresh() {
	a.buildMu.Lock()
	defer a.buildMu.Unlock()
	entries, _ := os.ReadDir(filepath.Join(a.dir, "updates"))
	var versions []string
	for _, e := range entries {
		v := strings.TrimSuffix(e.Name(), ".zip")
		if !e.IsDir() && e.Name() == v+".zip" && versionPattern.MatchString(v) && compare(v, a.current.version) > 0 {
			versions = append(versions, v)
		}
	}
	sort.Slice(versions, func(i, j int) bool { return compare(versions[i], versions[j]) > 0 })
	for _, v := range versions {
		b, e := a.loadDisk(v)
		if e == nil {
			a.current = b
			a.builds[v] = b
			break
		}
	}
}
func (a *desktopApp) loadDisk(v string) (gameBuild, error) {
	f, e := os.Open(filepath.Join(a.dir, "updates", v+".zip"))
	if e != nil {
		return gameBuild{}, e
	}
	defer f.Close()
	data, e := io.ReadAll(io.LimitReader(f, maxPack+1))
	if e != nil {
		return gameBuild{}, e
	}
	b, e := readPack(data)
	if e == nil && b.version != v {
		e = errors.New("Package version mismatch.")
	}
	return b, e
}
func (a *desktopApp) version() string {
	a.buildMu.RLock()
	defer a.buildMu.RUnlock()
	return a.current.version
}
func (a *desktopApp) install(data []byte, expected string) (string, error) {
	b, err := readPack(data)
	if err != nil {
		return "", err
	}
	if expected != "" && b.version != expected {
		return "", errors.New("The version in the package does not match the release.")
	}
	a.buildMu.Lock()
	defer a.buildMu.Unlock()
	if compare(b.version, a.current.version) <= 0 {
		return "current", nil
	}
	if err = atomicWrite(filepath.Join(a.dir, "updates", b.version+".zip"), data); err != nil {
		return "", errors.New("Windows could not save the update. Check that the drive has free space.")
	}
	a.builds[b.version] = b
	a.current = b
	return "updated", nil
}
func (a *desktopApp) gameFor(v string) (gameBuild, bool) {
	a.buildMu.RLock()
	b, ok := a.builds[v]
	a.buildMu.RUnlock()
	if ok {
		return b, true
	}
	if !versionPattern.MatchString(v) {
		return b, false
	}
	b, e := a.loadDisk(v)
	if e != nil {
		return b, false
	}
	a.buildMu.Lock()
	a.builds[v] = b
	a.buildMu.Unlock()
	return b, true
}
func (a *desktopApp) setCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: a.session, Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode})
}
func (a *desktopApp) handler(w http.ResponseWriter, r *http.Request) {
	if "http://"+r.Host != a.origin {
		http.Error(w, "Unknown host", 403)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "same-origin")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	switch r.URL.Path {
	case "/desktop/ping":
		challenge := r.URL.Query().Get("c")
		if len(challenge) != 64 {
			http.NotFound(w, r)
			return
		}
		io.WriteString(w, sign(a.secret, "ping:"+challenge))
		return
	case "/desktop/launch":
		if r.Method != http.MethodGet || !validToken(a.secret, r.URL.Query().Get("t")) {
			http.Error(w, "Open SPSES Heroes from Start.", 403)
			return
		}
		a.refresh()
		a.setCookie(w)
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	case "/desktop/migrate":
		a.migrate(w, r)
		return
	}
	cookie, e := r.Cookie(cookieName)
	if e != nil || !same(cookie.Value, a.session) {
		http.Error(w, "Open SPSES Heroes from the Windows Start menu.", 403)
		return
	}
	a.lastActivity.Store(time.Now().Unix())
	if r.URL.Path == "/desktop/presence" && r.Method == http.MethodGet {
		a.presence(w, r)
		return
	}
	if strings.HasPrefix(r.URL.Path, "/desktop/") {
		if r.Method != http.MethodPost || r.Header.Get("Origin") != a.origin || r.Header.Get("X-SPSES-Desktop") != "1" {
			http.Error(w, "Open Settings in SPSES Heroes.", 403)
			return
		}
		a.settings(w, r)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.WriteHeader(405)
		return
	}
	if r.URL.Path == "/" {
		http.Redirect(w, r, "/play/"+a.version()+"/", http.StatusFound)
		return
	}
	v, file, ok := strings.Cut(strings.TrimPrefix(r.URL.Path, "/play/"), "/")
	if !strings.HasPrefix(r.URL.Path, "/play/") || !ok {
		http.NotFound(w, r)
		return
	}
	b, ok := a.gameFor(v)
	if !ok {
		http.NotFound(w, r)
		return
	}
	if file == "" {
		file = "index.html"
	}
	if !fs.ValidPath(file) {
		http.NotFound(w, r)
		return
	}
	blob, err := fs.ReadFile(b.files, file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	types := map[string]string{".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".webmanifest": "application/manifest+json", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".ico": "image/x-icon", ".wasm": "application/wasm"}
	mime := types[path.Ext(file)]
	if mime == "" {
		mime = http.DetectContentType(blob)
	}
	w.Header().Set("Content-Type", mime)
	if r.Method != http.MethodHead {
		w.Write(blob)
	}
}

type outcome struct {
	State   string `json:"state"`
	Version string `json:"version"`
	Message string `json:"message,omitempty"`
}

func (a *desktopApp) reply(w http.ResponseWriter, state string, e error) {
	result := outcome{State: state, Version: a.version()}
	if e != nil {
		result.Message = e.Error()
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(result)
}
func (a *desktopApp) settings(w http.ResponseWriter, r *http.Request) {

	if r.URL.Path == "/desktop/migration-done" {
		_ = atomicWrite(filepath.Join(a.dir, "legacy-imported"), []byte("ok"))
		a.reply(w, "ready", nil)
		return
	}
	if !a.updateMu.TryLock() {
		a.reply(w, "error", errors.New("An update is already in progress. Try again when it finishes."))
		return
	}
	defer a.updateMu.Unlock()
	switch r.URL.Path {
	case "/desktop/info":
		if a.pending != nil {
			a.reply(w, "waiting", nil)
		} else {
			a.reply(w, "ready", nil)
		}

	case "/desktop/import":
		body := http.MaxBytesReader(w, r.Body, maxPack)
		data, err := io.ReadAll(body)
		if err != nil {
			a.reply(w, "error", errors.New("The ZIP is too large or the file could not be read."))
			return
		}
		state, err := a.install(data, "")
		if err != nil {
			state = "error"
		} else {
			a.pending = nil
		}
		a.reply(w, state, err)
	case "/desktop/update":
		if a.pending != nil && time.Since(a.pending.started) < 5*time.Minute {
			a.reply(w, "waiting", nil)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 80*time.Second)
		defer cancel()
		release, e := a.source.latest(ctx)
		if errors.Is(e, needAccess) {
			a.pending, e = beginDownload()
			if e != nil {
				a.reply(w, "choose", e)
				return
			}
			a.reply(w, "waiting", nil)
			return
		}
		if e != nil {
			a.reply(w, "error", e)
			return
		}
		v := strings.TrimPrefix(release.Tag, "v")
		if compare(v, a.version()) <= 0 {
			a.reply(w, "current", nil)
			return
		}
		data, e := a.source.download(ctx, release)
		if e != nil {
			a.reply(w, "error", e)
			return
		}
		state, e := a.install(data, v)
		if e != nil {
			state = "error"
		}
		a.reply(w, state, e)
	case "/desktop/poll":
		if a.pending == nil {
			a.reply(w, "ready", nil)
			return
		}
		state, e := a.pending.poll(a)
		if state != "waiting" {
			a.pending = nil
		}
		a.reply(w, state, e)
	case "/desktop/cancel":
		a.pending = nil
		a.reply(w, "ready", nil)
	default:
		http.NotFound(w, r)
	}
}

var savedKeys = []string{"hoopHeroTwoQuestions", "hoopHeroV7Race", "spses_quiz_timer_v7"}

func (a *desktopApp) migrate(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.NotFound(w, r)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 3<<20)
	if e := r.ParseForm(); e != nil || !validToken(a.secret, r.PostForm.Get("t")) {
		http.Error(w, "Open the game from Start to finish upgrading.", 403)
		return
	}
	values := map[string]string{}
	for _, k := range savedKeys {
		if s := r.PostForm.Get(k); s != "" {
			values[k] = s
		}
	}
	data, _ := json.Marshal(values)
	a.setCookie(w)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `<!doctype html><title>SPSES Heroes</title><p>Opening SPSES Heroes…</p><script>
    (async()=>{try{for(const [k,v] of Object.entries(%s)){if(localStorage.getItem(k)===null)localStorage.setItem(k,v)}
    await fetch('/desktop/migration-done',{method:'POST',headers:{'X-SPSES-Desktop':'1'}})}finally{location.replace('/')}})()</script>`, data)
}
func (a *desktopApp) presence(w http.ResponseWriter, r *http.Request) {
	a.windows.Add(1)
	defer func() { a.lastActivity.Store(time.Now().Unix()); a.windows.Add(-1) }()
	ctl := http.NewResponseController(w)
	_ = ctl.SetWriteDeadline(time.Time{})
	w.Header().Set("Content-Type", "text/event-stream")
	timer := time.NewTicker(20 * time.Second)
	defer timer.Stop()
	for {
		if _, e := io.WriteString(w, ": connected\n\n"); e != nil {
			return
		}
		if ctl.Flush() != nil {
			return
		}
		select {
		case <-r.Context().Done():
			return
		case <-timer.C:
		}
	}
}
func (a *desktopApp) serve(l net.Listener) error {
	server := http.Server{Handler: http.HandlerFunc(a.handler), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 2 * time.Minute, WriteTimeout: 2 * time.Minute, IdleTimeout: 60 * time.Second}
	done := make(chan struct{})
	defer close(done)
	go func() {
		timer := time.NewTicker(20 * time.Second)
		defer timer.Stop()
		for {
			select {
			case <-done:
				return
			case <-timer.C:
				if a.windows.Load() == 0 && time.Now().Unix()-a.lastActivity.Load() > 120 {
					server.Close()
					return
				}
			}
		}
	}()
	e := server.Serve(l)
	if errors.Is(e, http.ErrServerClosed) {
		return nil
	}
	return e
}
