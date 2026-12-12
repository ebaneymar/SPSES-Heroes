package main

import (
	"fmt"
	"os"
)

func main() {
	var err error
	if len(os.Args) == 3 && os.Args[1] == "--pack" {
		err = writeGamePack(os.Args[2])
	} else {
		err = startPlatform()
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		showProblem(err.Error())
		os.Exit(1)
	}
}
