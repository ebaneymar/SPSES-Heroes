//go:build windows

package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var shellDLL = syscall.NewLazyDLL("shell32.dll")

func showProblem(msg string) {
	title, _ := syscall.UTF16PtrFromString("SPSES Heroes")
	message, _ := syscall.UTF16PtrFromString(msg)
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), 0x10)
}
func browserPath() (string, error) {
	roots := []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramW6432"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")}
	for _, relative := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
		for _, root := range roots {
			if root == "" {
				continue
			}
			p := filepath.Join(root, relative)
			if st, e := os.Stat(p); e == nil && !st.IsDir() {
				return p, nil
			}
		}
	}
	return "", errors.New("Install Microsoft Edge or Google Chrome, then open SPSES Heroes again.")
}
func installDesktop(exe, dir string) error {
	game := embeddedGame()
	target := filepath.Join(dir, "bin", game.version, "SPSES-Heroes.exe")
	b, e := os.ReadFile(exe)
	if e != nil {
		return e
	}
	old, _ := os.ReadFile(target)
	if sha256.Sum256(old) != sha256.Sum256(b) {
		if e = atomicWrite(target, b); e != nil {
			return e
		}
	}
	icon, e := builtIn.ReadFile("docs/icons/app.ico")
	if e != nil {
		return e
	}
	ico := filepath.Join(dir, "app.ico")
	if e = atomicWrite(ico, icon); e != nil {
		return e
	}
	// Older launchers on this PC can pick up the new game data immediately.
	if e = writeGamePack(filepath.Join(dir, "updates", game.version+".zip")); e != nil {
		return e
	}
	ps := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	script := `$ErrorActionPreference='Stop'; $menu=[Environment]::GetFolderPath('Programs'); $ws=New-Object -ComObject WScript.Shell; $lnk=$ws.CreateShortcut((Join-Path $menu 'SPSES Heroes.lnk')); $lnk.TargetPath=$env:SPSES_LAUNCHER; $lnk.Arguments='--play'; $lnk.WorkingDirectory=(Split-Path $env:SPSES_LAUNCHER); $lnk.IconLocation=$env:SPSES_ICON+',0'; $lnk.Description='SPSES Heroes classroom basketball'; $lnk.Save()`
	c := exec.Command(ps, "-NoProfile", "-NonInteractive", "-Command", script)
	c.Env = append(os.Environ(), "SPSES_LAUNCHER="+target, "SPSES_ICON="+ico)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true}
	if e = c.Run(); e != nil {
		return errors.New("Windows could not create the SPSES Heroes Start menu shortcut.")
	}
	return exec.Command(target, "--play").Start()
}
func openGame(browser, dir, key string) error {
	token := tokenFor(key)
	target := launchURL(desktopOrigin, token)
	old := filepath.Join(filepath.Dir(dir), "index.html")
	if _, e := os.Stat(filepath.Join(dir, "legacy-imported")); os.IsNotExist(e) {
		if html, e := os.ReadFile(old); e == nil && len(html) < 4<<20 && strings.Contains(string(html), "SPSES Heroes") && strings.Contains(string(html), "<head>") {
			bridgeName := "heroes-transfer.js"
			script := `(()=>{const t=location.hash.match(/^#spses-import=([0-9]+\.[a-f0-9]{64})$/);if(!t)return;
              document.addEventListener('DOMContentLoaded',()=>{const f=document.createElement('form');f.method='post';f.action='` + desktopOrigin + `/desktop/migrate';
                const field=(k,v)=>{const i=document.createElement('input');i.type='hidden';i.name=k;i.value=v;f.append(i)};field('t',t[1]);
                for(const k of ['hoopHeroTwoQuestions','hoopHeroV7Race','spses_quiz_timer_v7']){try{const v=localStorage.getItem(k);if(v!==null)field(k,v)}catch{}}
                document.body.append(f);f.submit()},{once:true});})();`
			if e = atomicWrite(filepath.Join(filepath.Dir(old), bridgeName), []byte(script)); e != nil {
				return e
			}
			if !strings.Contains(string(html), `src="./heroes-transfer.js"`) {
				updated := strings.Replace(string(html), "<head>", `<head><script src="./heroes-transfer.js"></script>`, 1)
				if e = atomicWrite(old, []byte(updated)); e != nil {
					return e
				}
			}
			u := url.URL{Scheme: "file", Path: "/" + filepath.ToSlash(old), Fragment: "spses-import=" + token}
			target = u.String()
		}
	}
	return exec.Command(browser, "--app="+target).Start()
}
func startPlatform() error {
	if len(os.Args) > 1 && os.Args[1] != "--play" {
		return errors.New("Open SPSES Heroes from the Start menu.")
	}
	root := os.Getenv("LOCALAPPDATA")
	if root == "" {
		return errors.New("Windows could not find your local app folder.")
	}
	dir := filepath.Join(root, "SPSES Heroes", "Desktop")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return err
	}
	browser, err := browserPath()
	if err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	if len(os.Args) == 1 {
		return installDesktop(exe, dir)
	}
	key, err := localSecret(dir)
	if err != nil {
		return err
	}
	l, err := net.Listen("tcp4", desktopAddr)
	if err != nil {
		challenge, e := randomKey()
		if e != nil {
			return e
		}
		client := http.Client{Timeout: 2 * time.Second, Transport: &http.Transport{Proxy: nil}}
		res, e := client.Get(desktopOrigin + "/desktop/ping?c=" + challenge)
		if e != nil {
			return fmt.Errorf("Could not open the local game window. Close SPSES Heroes and try again.")
		}
		defer res.Body.Close()
		v, _ := io.ReadAll(io.LimitReader(res.Body, 100))
		if !same(string(v), sign(key, "ping:"+challenge)) {
			return errors.New("The local game port is already in use. Close the other program and reopen SPSES Heroes.")
		}
		return openGame(browser, dir, key)
	}
	a, e := newApp(dir, desktopOrigin, key)
	if e != nil {
		l.Close()
		return e
	}
	if e = openGame(browser, dir, key); e != nil {
		l.Close()
		return e
	}
	return a.serve(l)
}

func downloadsFolder() (string, error) {
	// FOLDERID_Downloads also resolves a Downloads folder moved by the user.
	id := syscall.GUID{Data1: 0x374DE290, Data2: 0x123F, Data3: 0x4565, Data4: [8]byte{0x91, 0x64, 0x39, 0xC4, 0x92, 0x5E, 0x46, 0x7B}}
	var ptr *uint16
	ret, _, _ := shellDLL.NewProc("SHGetKnownFolderPath").Call(uintptr(unsafe.Pointer(&id)), 0, 0, uintptr(unsafe.Pointer(&ptr)))
	if ret == 0 && ptr != nil {
		defer syscall.NewLazyDLL("ole32.dll").NewProc("CoTaskMemFree").Call(uintptr(unsafe.Pointer(ptr)))
		// The shell returns a NUL-terminated UTF-16 path.
		var chars []uint16
		for p := unsafe.Pointer(ptr); len(chars) < 32768; p = unsafe.Add(p, 2) {
			v := *(*uint16)(p)
			if v == 0 {
				break
			}
			chars = append(chars, v)
		}
		if len(chars) > 0 {
			return syscall.UTF16ToString(chars), nil
		}
	}
	home, e := os.UserHomeDir()
	if e != nil {
		return "", e
	}
	return filepath.Join(home, "Downloads"), nil
}
func openUpdateDownload() error {
	verb, _ := syscall.UTF16PtrFromString("open")
	link, _ := syscall.UTF16PtrFromString(downloadPage)
	status, _, _ := shellDLL.NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(link)), 0, 0, 1)
	if status <= 32 {
		return errors.New("Windows could not open GitHub.")
	}
	return nil
}
