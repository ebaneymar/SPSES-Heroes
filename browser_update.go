package main

import (
	"errors"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const downloadPage = releasePage + "/download/" + updateAsset

// GitHub Actions supplies its immutable numeric repository ID at build time.
var repositoryID string
var downloadName = regexp.MustCompile(`(?i)^SPSES-Heroes-Update(?: \([0-9]+\))?\.zip$`)
var bucket = regexp.MustCompile(`^github-production-release-asset(?:-[a-z0-9]+)?$`)

type fileStamp struct {
	size     int64
	modified int64
}
type downloadWatch struct {
	folder  string
	before  map[string]fileStamp
	started time.Time
}

func candidates(folder string) (map[string]fileStamp, error) {
	entries, e := os.ReadDir(folder)
	if e != nil {
		return nil, e
	}
	out := map[string]fileStamp{}
	for _, d := range entries {
		if d.IsDir() || !downloadName.MatchString(d.Name()) {
			continue
		}
		st, e := d.Info()
		if e == nil && st.Mode().IsRegular() {
			out[d.Name()] = fileStamp{st.Size(), st.ModTime().UnixNano()}
		}
	}
	return out, nil
}
func beginDownload() (*downloadWatch, error) {
	dir, e := downloadsFolder()
	if e != nil {
		return nil, e
	}
	before, e := candidates(dir)
	if e != nil {
		return nil, errors.New("Choose the downloaded update ZIP in Settings.")
	}
	if e = openUpdateDownload(); e != nil {
		return nil, errors.New("Use Download the update ZIP below, then choose the file here.")
	}
	return &downloadWatch{dir, before, time.Now()}, nil
}

// Windows records the final download source in the file's Zone.Identifier.
// A filename or the package's own version information is never proof of origin.
func officialOrigin(zone, id string) bool {
	for _, line := range strings.Split(zone, "\n") {
		k, v, ok := strings.Cut(strings.TrimSpace(line), "=")
		if !ok || !strings.EqualFold(k, "HostUrl") {
			continue
		}
		u, e := url.Parse(v)
		if e != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" {
			return false
		}
		seg := strings.Split(strings.Trim(u.Path, "/"), "/")
		switch strings.ToLower(u.Hostname()) {
		case "github.com":
			if len(seg) != 6 || !strings.EqualFold(seg[0], "ebaneymar") || !strings.EqualFold(seg[1], "SPSES-Heroes") || seg[2] != "releases" || seg[5] != updateAsset {
				return false
			}
			return (seg[3] == "download" && strings.HasPrefix(seg[4], "v") && versionPattern.MatchString(strings.TrimPrefix(seg[4], "v"))) || (seg[3] == "latest" && seg[4] == "download")
		case "release-assets.githubusercontent.com", "objects.githubusercontent.com":
			return id != "" && len(seg) >= 3 && bucket.MatchString(seg[0]) && seg[1] == id
		}
	}
	return false
}
func (w *downloadWatch) poll(a *desktopApp) (string, error) {
	if time.Since(w.started) > 5*time.Minute {
		return "choose", errors.New("If your download is ready, choose its ZIP here.")
	}
	files, e := candidates(w.folder)
	if e != nil {
		return "choose", errors.New("Choose the downloaded ZIP here to continue.")
	}
	for name, stamp := range files {
		if prev, ok := w.before[name]; ok && prev == stamp {
			continue
		}
		if stamp.size <= 0 || stamp.size > maxPack {
			continue
		}
		full := filepath.Join(w.folder, name)
		zone, e := os.Open(full + ":Zone.Identifier")
		if e != nil {
			continue
		}
		meta, e := io.ReadAll(io.LimitReader(zone, 32768))
		zone.Close()
		if e != nil || !officialOrigin(string(meta), repositoryID) {
			continue
		}
		f, e := os.Open(full)
		if e != nil {
			continue
		}
		data, e := io.ReadAll(io.LimitReader(f, maxPack+1))
		f.Close()
		if e != nil || int64(len(data)) != stamp.size {
			continue
		}
		result, e := a.install(data, "")
		if e != nil {
			return "error", e
		}
		return result, nil
	}
	return "waiting", nil
}
