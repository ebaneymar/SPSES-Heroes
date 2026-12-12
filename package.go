package main

import (
	"archive/zip"
	"bytes"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
)

const gameName = "SPSES-Heroes"
const updateAsset = "SPSES-Heroes-Update.zip"
const maxPack = 32 << 20
const maxExpanded = 64 << 20

//go:embed docs
var builtIn embed.FS
var versionPattern = regexp.MustCompile(`^(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})\.(0|[1-9][0-9]{0,7})$`)

type manifest struct {
	Game     string `json:"game"`
	Version  string `json:"version"`
	Protocol int    `json:"desktopProtocol"`
}
type gameBuild struct {
	version string
	files   fs.FS
}

func compare(a, b string) int {
	aa, bb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < 3; i++ {
		x, _ := strconv.Atoi(aa[i])
		y, _ := strconv.Atoi(bb[i])
		if x < y {
			return -1
		}
		if x > y {
			return 1
		}
	}
	return 0
}
func inspect(files fs.FS) (gameBuild, error) {
	var m manifest
	data, err := fs.ReadFile(files, "version.json")
	if err != nil || len(data) > 2048 || json.Unmarshal(data, &m) != nil || m.Game != gameName || !versionPattern.MatchString(m.Version) {
		return gameBuild{}, errors.New("Choose the SPSES-Heroes-Update.zip from the game release.")
	}
	if m.Protocol != 1 {
		return gameBuild{}, errors.New("This release needs a newer Windows setup. Open the game release to install it.")
	}
	for _, name := range []string{"index.html", "game.js", "game.css", "install.js", "assets/arena.jpg", "assets/banner.jpg", "assets/quiz.jpg", "icons/app-192.png", "icons/app.ico", "manifest.webmanifest", "sw.js"} {
		st, e := fs.Stat(files, name)
		if e != nil || !st.Mode().IsRegular() || st.Size() == 0 {
			return gameBuild{}, fmt.Errorf("The update is missing %s. Download the ZIP again.", name)
		}
	}
	return gameBuild{m.Version, files}, nil
}
func embeddedGame() gameBuild {
	dir, err := fs.Sub(builtIn, "docs")
	if err != nil {
		panic(err)
	}
	b, err := inspect(dir)
	if err != nil {
		panic(err)
	}
	return b
}
func readPack(data []byte) (gameBuild, error) {
	if len(data) > maxPack {
		return gameBuild{}, errors.New("The update ZIP is too large.")
	}
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil || len(z.File) > 240 {
		return gameBuild{}, errors.New("The update ZIP is incomplete or invalid.")
	}
	var total uint64
	names := make(map[string]bool)
	for _, f := range z.File {
		if f.FileInfo().IsDir() {
			continue
		}
		key := strings.ToLower(f.Name)
		if !fs.ValidPath(f.Name) || strings.ContainsAny(f.Name, ":\\") || names[key] || !f.Mode().IsRegular() || f.UncompressedSize64 > maxPack {
			return gameBuild{}, errors.New("The update contains an invalid file.")
		}
		names[key] = true
		total += f.UncompressedSize64
		if total > maxExpanded {
			return gameBuild{}, errors.New("The update ZIP is too large.")
		}
		switch path.Ext(key) {
		case ".html", ".js", ".css", ".json", ".webmanifest", ".jpg", ".jpeg", ".png", ".svg", ".ico", ".webp", ".woff2", ".mp3", ".wav", ".wasm":
		default:
			return gameBuild{}, errors.New("The update contains an unsupported file type.")
		}
		r, e := f.Open()
		if e != nil {
			return gameBuild{}, errors.New("The update ZIP is damaged.")
		}
		n, e := io.Copy(io.Discard, io.LimitReader(r, int64(f.UncompressedSize64)+1))
		r.Close()
		if e != nil || n != int64(f.UncompressedSize64) {
			return gameBuild{}, errors.New("The update ZIP is damaged. Download it again.")
		}
	}
	return inspect(z)
}
func writeGamePack(dest string) error {
	game := embeddedGame()
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	err := fs.WalkDir(game.files, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || strings.HasPrefix(path.Base(name), ".") {
			return err
		}
		w, e := z.Create(name)
		if e != nil {
			return e
		}
		r, e := game.files.Open(name)
		if e != nil {
			return e
		}
		defer r.Close()
		_, e = io.Copy(w, r)
		return e
	})
	if err != nil {
		return err
	}
	if err = z.Close(); err != nil {
		return err
	}
	if _, err = readPack(out.Bytes()); err != nil {
		return err
	}
	return atomicWrite(dest, out.Bytes())
}
func atomicWrite(dest string, data []byte) error {
	dir := filepath.Dir(dest)
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".heroes-*")
	if err != nil {
		return err
	}
	name := f.Name()
	defer os.Remove(name)
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(name, dest)
}
