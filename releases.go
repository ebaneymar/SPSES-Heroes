package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const repoPath = "repos/ebaneymar/SPSES-Heroes"
const releasePage = "https://github.com/ebaneymar/SPSES-Heroes/releases/latest"

var needAccess = errors.New("GitHub needs permission to read this private game repository.")
var githubClient = &http.Client{Timeout: 45 * time.Second, CheckRedirect: func(req *http.Request, via []*http.Request) error {
	host := req.URL.Hostname()
	if len(via) > 5 || req.URL.Scheme != "https" || (host != "api.github.com" && host != "github.com" && !strings.HasSuffix(host, ".githubusercontent.com")) {
		return errors.New("unexpected download redirect")
	}
	if host != "api.github.com" {
		req.Header.Del("Authorization")
	}
	return nil
}}

type releaseAsset struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Digest string `json:"digest"`
	Size   int64  `json:"size"`
}
type gameRelease struct {
	Tag        string         `json:"tag_name"`
	Draft      bool           `json:"draft"`
	Prerelease bool           `json:"prerelease"`
	Assets     []releaseAsset `json:"assets"`
}
type githubSource struct {
	client *http.Client
	base   string
}

func (g githubSource) get(ctx context.Context, part, accept string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.base+"/"+repoPath+"/"+part, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "SPSES-Heroes-Updater")
	req.Header.Set("Accept", accept)
	res, err := g.client.Do(req)
	if err != nil {
		return nil, errors.New("Could not reach GitHub. Check your internet connection and try again.")
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 200:
	case 401, 404:
		return nil, needAccess
	case 403:
		if res.Header.Get("X-RateLimit-Remaining") == "0" {
			return nil, errors.New("GitHub's request limit was reached. Try again later or choose an update ZIP.")
		}
		return nil, needAccess
	default:
		return nil, fmt.Errorf("GitHub returned HTTP %d. Try again later.", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil || int64(len(data)) > limit {
		return nil, errors.New("The download was incomplete or too large. Try again.")
	}
	return data, nil
}
func (g githubSource) latest(ctx context.Context) (gameRelease, error) {
	var r gameRelease
	data, err := g.get(ctx, "releases/latest", "application/vnd.github+json", 1<<20)
	if err != nil {
		return r, err
	}
	if json.Unmarshal(data, &r) != nil || !strings.HasPrefix(r.Tag, "v") || !versionPattern.MatchString(strings.TrimPrefix(r.Tag, "v")) || r.Draft || r.Prerelease {
		return r, errors.New("GitHub did not return a stable game release.")
	}
	return r, nil
}
func (g githubSource) download(ctx context.Context, r gameRelease) ([]byte, error) {
	for _, a := range r.Assets {
		if a.Name != updateAsset {
			continue
		}
		digest, err := hex.DecodeString(strings.TrimPrefix(a.Digest, "sha256:"))
		if a.ID <= 0 || a.Size <= 0 || a.Size > maxPack || !strings.HasPrefix(a.Digest, "sha256:") || err != nil || len(digest) != sha256.Size {
			return nil, errors.New("The release is missing a valid download checksum.")
		}
		data, err := g.get(ctx, fmt.Sprintf("releases/assets/%d", a.ID), "application/octet-stream", maxPack)
		if err != nil {
			return nil, err
		}
		sum := sha256.Sum256(data)
		if int64(len(data)) != a.Size || hex.EncodeToString(sum[:]) != hex.EncodeToString(digest) {
			return nil, errors.New("The download did not match the GitHub release. Your current game is still installed.")
		}
		return data, nil
	}
	return nil, errors.New("The latest release has no SPSES-Heroes-Update.zip yet.")
}

// Escape the browser token for use only as a local launch parameter.
func launchURL(base, token string) string {
	return base + "/desktop/launch?t=" + url.QueryEscape(token)
}
