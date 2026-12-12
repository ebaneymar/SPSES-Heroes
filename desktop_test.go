package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func fixture(t *testing.T, v string) []byte {
	t.Helper()
	base := embeddedGame()
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	e := fs.WalkDir(base.files, ".", func(p string, d fs.DirEntry, e error) error {
		if e != nil || d.IsDir() {
			return e
		}
		data, e := fs.ReadFile(base.files, p)
		if e != nil {
			return e
		}
		if p == "version.json" {
			data, _ = json.Marshal(manifest{gameName, v, 1})
		}
		w, e := z.Create(p)
		if e != nil {
			return e
		}
		_, e = w.Write(data)
		return e
	})
	if e != nil {
		t.Fatal(e)
	}
	if e = z.Close(); e != nil {
		t.Fatal(e)
	}
	return b.Bytes()
}
func testApp(t *testing.T) *desktopApp {
	t.Helper()
	app, e := newApp(t.TempDir(), desktopOrigin, "test-launch-key")
	if e != nil {
		t.Fatal(e)
	}
	return app
}
func action(t *testing.T, a *desktopApp, name string, data []byte) outcome {
	t.Helper()
	r := httptest.NewRequest("POST", a.origin+"/desktop/"+name, bytes.NewReader(data))
	r.Header.Set("Origin", a.origin)
	r.Header.Set("X-SPSES-Desktop", "1")
	r.AddCookie(&http.Cookie{Name: cookieName, Value: a.session})
	w := httptest.NewRecorder()
	a.handler(w, r)
	var result outcome
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil {
		t.Fatalf("%s HTTP %d %s", name, w.Code, w.Body.String())
	}
	return result
}
func TestOnlineUpdateSurvivesRestart(t *testing.T) {
	a := testApp(t)
	data := fixture(t, "90.2.0")
	sum := sha256.Sum256(data)
	digest := "sha256:" + hex.EncodeToString(sum[:])
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/" + repoPath + "/releases/latest":
			json.NewEncoder(w).Encode(gameRelease{Tag: "v90.2.0", Assets: []releaseAsset{{ID: 7, Name: updateAsset, Digest: digest, Size: int64(len(data))}}})
		case "/" + repoPath + "/releases/assets/7":
			if r.Header.Get("Accept") != "application/octet-stream" {
				t.Error("missing asset headers")
			}
			w.Write(data)
		default:
			t.Error(r.URL.Path)
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	a.source = githubSource{server.Client(), server.URL}
	good := digest
	digest = "sha256:" + strings.Repeat("0", 64)
	if v := action(t, a, "update", nil); v.State != "error" || v.Version != embeddedGame().version {
		t.Fatal(v)
	}
	digest = good
	if v := action(t, a, "update", nil); v.State != "updated" || v.Version != "90.2.0" {
		t.Fatal(v)
	}
	if v := action(t, a, "update", nil); v.State != "current" {
		t.Fatal(v)
	}
	if v := action(t, a, "import", fixture(t, "89.9.9")); v.State != "current" || v.Version != "90.2.0" {
		t.Fatal(v)
	}
	if v := action(t, a, "import", []byte("incomplete")); v.State != "error" || v.Version != "90.2.0" {
		t.Fatal(v)
	}
	if e := atomicWrite(filepath.Join(a.dir, "updates", "91.0.0.zip"), []byte("interrupted")); e != nil {
		t.Fatal(e)
	}
	restarted, e := newApp(a.dir, a.origin, a.secret)
	if e != nil || restarted.version() != "90.2.0" {
		t.Fatal(restarted, e)
	}
	if _, ok := restarted.gameFor(embeddedGame().version); !ok {
		t.Fatal("previous version unavailable to an open window")
	}
}
func TestPrivateBrowserUpdateAndOrigin(t *testing.T) {
	const repoID = "123"
	old := repositoryID
	repositoryID = repoID
	defer func() { repositoryID = old }()
	for src, ok := range map[string]bool{
		"https://github.com/ebaneymar/SPSES-Heroes/releases/download/v8.0.0/" + updateAsset:                           true,
		"https://release-assets.githubusercontent.com/github-production-release-asset-2e65be/123/abc?query=temporary": true,
		"https://release-assets.githubusercontent.com/github-production-release-asset/124/abc":                        false,
		"https://github.com/someone/SPSES-Heroes/releases/download/v8.0.0/" + updateAsset:                             false,
		"https://github.com.example/ebaneymar/SPSES-Heroes/releases/download/v8.0.0/" + updateAsset:                   false,
	} {
		if officialOrigin("[ZoneTransfer]\r\nHostUrl="+src+"\r\n", repoID) != ok {
			t.Fatal(src)
		}
	}
	folder := t.TempDir()
	file := filepath.Join(folder, "SPSES-Heroes-Update (1).zip")
	a := testApp(t)
	data := fixture(t, "91.0.0")
	if e := os.WriteFile(file, data, 0600); e != nil {
		t.Fatal(e)
	}
	before, e := candidates(folder)
	if e != nil {
		t.Fatal(e)
	}
	watch := &downloadWatch{folder, before, time.Now()}
	if got, _ := watch.poll(a); got != "waiting" {
		t.Fatal("preexisting file was accepted")
	}
	file = filepath.Join(folder, updateAsset)
	if e = os.WriteFile(file, data, 0600); e != nil {
		t.Fatal(e)
	}
	if got, _ := watch.poll(a); got != "waiting" {
		t.Fatal("missing Windows download source was accepted")
	}
	if e = os.WriteFile(file+":Zone.Identifier", []byte("[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://release-assets.githubusercontent.com/github-production-release-asset-2e65be/123/abc"), 0600); e != nil {
		t.Fatal(e)
	}
	got, e := watch.poll(a)
	if e != nil || got != "updated" || a.version() != "91.0.0" {
		t.Fatal(got, e)
	}
}
func TestLaunchAndMigration(t *testing.T) {
	a := testApp(t)
	r := httptest.NewRequest("GET", launchURL(a.origin, tokenFor(a.secret)), nil)
	w := httptest.NewRecorder()
	a.handler(w, r)
	if w.Code != 303 || len(w.Result().Cookies()) != 1 {
		t.Fatal(w.Code)
	}
	bad := httptest.NewRequest("POST", a.origin+"/desktop/import", nil)
	bad.AddCookie(w.Result().Cookies()[0])
	bad.Header.Set("Origin", "https://example.com")
	w = httptest.NewRecorder()
	a.handler(w, bad)
	if w.Code != 403 {
		t.Fatal("foreign origin accepted")
	}
	r = httptest.NewRequest("POST", a.origin+"/desktop/migrate", strings.NewReader("t="+tokenFor(a.secret)+"&hoopHeroTwoQuestions=%3C%2Fscript%3E&unrelated=SHOULD_NOT_COPY"))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	w = httptest.NewRecorder()
	a.handler(w, r)
	if w.Code != 200 || strings.Contains(w.Body.String(), "SHOULD_NOT_COPY") || strings.Contains(w.Body.String(), `:"</script>`) || !strings.Contains(w.Body.String(), "hoopHeroTwoQuestions") {
		t.Fatal(fmt.Sprint(w.Code, w.Body.String()))
	}
}
