# SPSES Heroes

A basketball quiz for San Pablo Suha Elementary School. Pupils shoot at the A or B hoop in Quiz Mode, time their release in Free Shoot, or race to answer every question in Team Mode. The teacher can edit question decks in full screen.

## Play on Windows

1. Extract the entire ZIP.
2. Double-click **Install-Windows.cmd**. Setup copies the game into your Windows profile and adds **SPSES Heroes** to your Start menu.
3. Open it from Start on game day. It runs in its own Microsoft Edge or Google Chrome window. You can also open **docs/index.html** directly.

To update the local installation, run setup from the new version. To remove it, delete the SPSES Heroes Start menu shortcut and the **SPSES Heroes** folder in **%LOCALAPPDATA%**.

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

The **docs** directory is a static Progressive Web App. To host it on GitHub Pages, select **Settings → Pages → Deploy from a branch**, choose **main** and **/docs**, and save. Open the HTTPS address GitHub provides. Choose **Install SPSES Heroes** on the game menu when available, or use the browser’s install command.

The web app caches its game files on the first successful online visit. Reopen the installed app to play offline. A web installation and the local Windows copy store their game data separately.

## Run from source

From the repository root, run the following command and open **http://127.0.0.1:8080**.

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

Game logic lives in **docs/game.js**, presentation in **docs/index.html** and **docs/game.css**, and artwork in **docs/assets**. When changing cached web files, update the cache version in **docs/sw.js**. A web update takes effect after the previous game windows close.
