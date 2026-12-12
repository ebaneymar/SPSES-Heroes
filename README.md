# SPSES Heroes

A basketball quiz for San Pablo Suha Elementary School. Pupils shoot at the A or B hoop in Quiz Mode, time their release in Free Shoot, or race to answer every question in Team Mode. The teacher can edit question decks in full screen.

## Windows app

Download **SPSES-Heroes-Setup.exe** from the [latest release](https://github.com/ebaneymar/SPSES-Heroes/releases/latest) and run it once on each Windows 10/11 x64 laptop. It updates the **SPSES Heroes** Start menu shortcut and opens the game in an Edge or Chrome app window. An existing v7.0 or v7.1 installation needs this setup once to receive the updater. Setup carries over saved questions, team results, and the quiz timer from that installation when opened with the same browser.

Choose **Start Game** to pick Quiz, Free Shoot, or Team Mode. For a game update, use **Settings → Update Game**.

For this private repository, your browser opens the latest update download. Sign in to GitHub if asked. Return to Settings while the app checks the completed file in your Windows Downloads folder and installs it. If you save downloads elsewhere, choose **Install an update from a file → Choose update ZIP** in Settings. Select **SPSES-Heroes-Update.zip** exactly as downloaded. The game opens the installed version after a successful update.

Your decks and team records stay on this Windows account, using the same browser profile. The desktop app keeps its game files under **%LOCALAPPDATA%\SPSES Heroes\Desktop**. It serves them only on this laptop and works offline between updates.

## Classroom controls

| Action | Control |
| --- | --- |
| Start, pause, or resume | Space or the on-screen button |
| Enter full screen after choosing a mode | F or the full-screen button |
| Return to classroom controls | Esc, F, or the exit icon in the camera preview |
| Aim at A or B | A/B, left/right arrow, or select an answer |
| Shoot in Quiz or Team Mode | Enter, Shoot, or the camera gesture |
| Shoot in Free Shoot | Hold and release Enter or Shoot in the green zone |
| Edit, import, or export a question deck | Pencil button in Quiz Mode, or E in full screen |

**Free Shoot in full screen.** Press **F**, allow camera access when prompted, then press **Space** to start. The basketball court fills the screen. One live camera preview in the lower-left corner shows your shooting motion. Release when the shooting bar on the right reaches green and watch the ball travel to the hoop. You can also shoot by holding and releasing **Enter** or pressing and releasing the court.

**Quiz and Team Race in full screen.** The question appears above the court and the answers appear on the backboards. The camera stays in the lower-left corner. Hover over or tap the camera preview to show its controls.

Keyboard and touch play work offline. Allow camera access to use gestures. Full pose tracking loads an online model. If it cannot load, the game uses its built-in motion detector. Custom decks and team times are stored by the browser on each device. Use **Export .txt** and **Import .txt** to move a deck between laptops.

## Install from the web

The **docs** directory is a static Progressive Web App. To host it on GitHub Pages, select **Settings → Pages → Deploy from a branch**, choose **main** and **/docs**, and save. Open the HTTPS address GitHub provides. Choose **Install SPSES Heroes** in Settings when available, or use the browser’s install command.

The web app caches its game files on the first successful online visit. Reopen the installed app to play offline. A web installation and the local Windows copy store their game data separately.

## Build a release

The Windows launcher uses Go 1.22 or later and the standard library. It embeds the contents of **docs**. Set the new version in **docs/version.json**, update the displayed fallback version in **docs/index.html**, and bump the offline cache in **docs/sw.js**. Keep desktopProtocol at 1 for compatible game updates.

Publish a stable GitHub release with a tag matching the game version (for example, **v7.2.0**). The **Windows game** workflow tests the launcher, builds the setup and update ZIP, and attaches them to the release. The updater uses the stable filenames **SPSES-Heroes-Setup.exe** and **SPSES-Heroes-Update.zip**.

To build them locally in PowerShell, set **GITHUB_REPOSITORY_ID** to the numeric ID of this repository, then run the following from the repository root.

```powershell
go test ./...
go build -trimpath -ldflags "-s -w -H=windowsgui -X main.repositoryID=$env:GITHUB_REPOSITORY_ID" -o SPSES-Heroes-Setup.exe .
go run . --pack SPSES-Heroes-Update.zip
```

For a static web development session, run **python -m http.server 8080 --bind 127.0.0.1 --directory docs** and open **http://127.0.0.1:8080**. For a desktop development session on Linux or macOS, run **go run . --serve ./dev-data** and open the launch URL it prints.
