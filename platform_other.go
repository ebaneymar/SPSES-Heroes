//go:build !windows

package main

import (
	"errors"
	"fmt"
	"net"
	"os"
)

func downloadsFolder() (string, error) {
	return "", errors.New("Choose the downloaded update ZIP in Settings.")
}
func openUpdateDownload() error { return errors.New("Choose the downloaded update ZIP in Settings.") }
func showProblem(string)        {}
func startPlatform() error {
	if len(os.Args) != 3 || os.Args[1] != "--serve" {
		return errors.New("Use --serve <data-directory> for a local development game or --pack <output.zip> to build an update.")
	}
	dir := os.Args[2]
	if e := os.MkdirAll(dir, 0700); e != nil {
		return e
	}
	key, e := localSecret(dir)
	if e != nil {
		return e
	}
	l, e := net.Listen("tcp4", desktopAddr)
	if e != nil {
		return e
	}
	a, e := newApp(dir, desktopOrigin, key)
	if e != nil {
		l.Close()
		return e
	}
	fmt.Println(launchURL(desktopOrigin, tokenFor(key)))
	return a.serve(l)
}
