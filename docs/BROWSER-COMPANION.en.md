# Chrome and Windows companion

[Русский](BROWSER-COMPANION.md) | English

[Chrome extension source](../browser-extension/)

## Chrome installation

Use Chrome 116 or newer on a computer, and your own running Local AI Studio. There is no Chrome Web Store listing yet. Screenshots are from a disposable test profile, with no private tabs or access keys; Chrome's colors may differ.

### 1. Download the ZIP

Open **Guide → Chrome extension → Download extension (.zip)**. Save the 0.1.9 archive or the latest available build. The package contains 28 runtime files (including call-host.html/.mjs and permission-setup.html/.mjs), including extension code, UI assets and icons, never models, keys or user data. Illustrated 0.1.6 screenshots show an earlier UI; follow the current written instructions. Version 0.1.9 is under development and validation.

![Click the highlighted Download extension (.zip) button in Guide](../app/public/guide-chrome-download-en.png)

Alternatively, build the package from the public repository using `pwsh -NoProfile -File ./scripts/maintenance/Build-ChromeExtension.ps1`. The output is in `release`. The download from your own Studio does not require a prebuilt archive.

### 2. Extract the archive

On Windows, right-click the ZIP and choose **Extract All**. On macOS, double-click it; on Linux, use the archive manager. Choose a permanent folder, such as Documents/StudioCompanion. It must contain `manifest.json`, `background.mjs`, `content.js` and the `icons` folder.

Select the extracted folder containing manifest.json, not the ZIP or an outer folder with only another directory. Do not delete or relocate this folder after installation.

### 3. Open Chrome Extensions

Type `chrome://extensions` into the Chrome address bar and press Enter. Enable **Developer mode** in the top-right corner.

![Actual Chrome Extensions page with the Developer mode switch on the top right](../app/public/guide-chrome-developer-en.png)

### 4. Load the extracted folder

Click **Load unpacked** at the top. Select the directory containing manifest.json and confirm. The **Local Model Studio Companion** extension card should appear, showing version 0.1.9.

![After enabling Developer mode, the Load unpacked button appears on the left](../app/public/guide-chrome-load-en.png)

Open the Extensions menu (puzzle-piece icon on the toolbar). Click the pin next to Studio Companion to keep its icon on the toolbar.

### 5. Get a dedicated companion key

On the computer where Chrome is installed, open Studio and sign in using a previously issued Studio or workspace device key. Open **Studio → Devices → Companion key on this device → Create extension key**. Use the trusted private HTTPS Studio origin (or loopback on the host). Click Copy key and paste it into extension Settings.

Each browser receives its own restricted key. The server stores only a hash; the issued key is encrypted in IndexedDB within that browser and can be explicitly shown or copied again. To use the shared agent dialogue, explicitly enable **Allow shared agent** in the same card and confirm the permission. You can also confirm or decline this permission when creating a key. Ordinary and previously issued keys and other devices are not automatically elevated. Remove the permission from the same card without rotating the key. Rotate key disables only the old key of the current browser; Revoke disconnects that companion. If both the local copy and browser identifier are lost, the owner can revoke the unused key from the host device list. Never use an owner key, PC control key or provider API token.

![Create an extension key in the current browser. Translated illustration; no real key shown.](../app/public/guide-chrome-device-en.png)

### 6. Connect to your own Studio

Click the extension icon, then Settings. Enter only the Studio origin: `http://127.0.0.1:8787` when Chrome runs on the host, or your trusted private HTTPS Studio origin on another computer (127.0.0.1 on a laptop means that laptop). Paste the dedicated 64-character hexadecimal companion key, choose whether to remember it or keep it only for the Chrome session, and click Connect. Verify the origin and confirm the browser permission prompt.

A remembered extension key is encrypted with AES-GCM using a non-extractable CryptoKey in IndexedDB of the current Chrome profile. It survives browser restarts; with remembering off, the key lasts only for the Chrome session. Forget key clears the local connection; revoking the key in Studio invalidates it on the server. This is separate from Studio login: Remember sign-in on this device creates a revocable 90-day HttpOnly Secure SameSite=Strict session, and Sign out revokes it. The Studio owner key and PC control key are not shared with the extension.

![Connection settings with Studio address and key fields; English translation of an earlier interface, without secrets](../app/public/guide-chrome-settings-en.png)

Never send your key to others, paste it into chats, public files or Git, or enter it on unknown sites. A valid key you already copied can be reused. Revoke the key from Devices if necessary.

### 7. Choose where the companion appears

Visit a website, click the extension icon and select «Разрешить здесь» (Allow here). For all eligible sites, select «Разрешить все сайты» (Allow all sites) and explicitly approve the optional Chrome permission; exclude individual sites whenever needed. The button changes to «Отключить общий доступ» (Disable all-sites access). Refresh an eligible tab or use «Показать помощника» (Show companion) if needed. Exclude the current site with «Запретить здесь» (Block here) and restore the exception with «Разрешить» (Allow) under Settings → Site access. Full-screen video hides the companion until you exit; Chrome system pages (including chrome://newtab and chrome://extensions), protected surfaces and the Chrome Web Store cannot host it. Studio retains a single native companion. Permissions and position belong to the current browser; connect other devices separately.

![Companion and circular menu on a synthetic page, translated illustration](../app/public/guide-chrome-menu-en.png)

On an approved HTTP/HTTPS page, click the companion avatar and choose Dialogue, or open the companion from the pinned Chrome toolbar icon. The side panel stays alongside the current site and displays the dialogue without a top grid of modes; its single Open Studio button takes you to the Studio app. With explicit shared-agent permission, the panel uses the shared Studio agent dialogue and settings; calls and media state are independent per device. An ordinary restricted key keeps its isolated mini-dialogue; general files, projects and PC control remain unavailable.

Call/Hang up, Camera and Screen are controlled through the avatar’s circular sectors; status badges and the timer reflect the actual call and active sources. Calling does not open the side panel. Memory opens a separate compact settings popup; the panel remains dialogue-only. Choosing a sector is not itself permission to capture. On the protected chrome://newtab system page, the pinned extension icon provides the same compact circular menu and an Open Studio button. The extension does not inject into or read the system page, and does not replace Chrome’s native New Tab page.

The microphone activates only after an explicit call start and Chrome permission. A separate extension-origin offscreen context owns the call, not the side panel. Switching tabs or focus, closing the dialogue or closing the side panel does not end an explicitly started call while Chrome permits capture and the extension remains active. Mute, interrupt speech and hang up are available. Closing Chrome or disabling the extension stops capture and releases devices; an interrupted conversation can be explicitly resumed within 15 minutes of inactivity, otherwise a summary is generated. Capture never resumes automatically.

On the first microphone or camera request, a visible extension permission-setup page opens. The browser permission belongs to the extension origin, not each website; a retained grant does not need to be requested on every site. If denied, capture does not start; permissions can be changed in Chrome. Screen sharing uses optional desktopCapture: Chrome asks for access at first use, and on every sharing start the user selects a window, tab or screen in Chrome’s chooser. Code cannot select a source on the user’s behalf. Frames are sent to the model only when requested; selected text and visible-tab screenshots are previewed and sent only after a separate submission. There is no automatic page or private-message reading, cookie or browsing-history access, or analytics. Keep the Studio server running; its own browser tab need not stay open.

![Preview selected text before sending it to the mini-chat](../app/public/guide-chrome-preview-en.png)

### 8. Update the installed extension

To update to **0.1.9**, download the archive from Guide (the 28-runtime-file package), extract into the same permanent folder and replace the old extension files. Open `chrome://extensions`, click Reload on the Studio Companion card, verify version 0.1.9, and refresh relevant tabs. Do not install a second copy: the original directory preserves the extension ID. A valid remembered key persists; if you chose session-only storage or cleared extension data, reconnect with the same valid key. Create a new key only if the previous one was lost or revoked. This is a local unpacked installation, not a confirmed Chrome Web Store publication.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| ZIP will not download | Make sure your Studio is running and you are signed in; try again from Guide. |
| Chrome cannot find a manifest | Extract the ZIP and choose the directory containing manifest.json, not the ZIP. |
| Load unpacked is missing | Enable Developer mode. On managed computers, an administrator may restrict installation. |
| Connection fails | Check the host Studio, address and correct key type. On a laptop, 127.0.0.1 refers to that laptop, not your host. Check the private HTTPS connection. |
| The companion is missing | Pin the icon, allow this site and refresh the tab. Chrome protects internal pages and the Web Store. |
| The old version still appears | Extract into the original folder, Reload on the extension card and refresh relevant tabs. |

[Official Chrome instructions for loading an unpacked extension](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked).

## Scheduled tasks and events

Under Agent → Scheduled tasks, create manual, interval, daily or exact-scope event tasks, notes and calendar entries. Tasks run only while the host server runs and store their data encrypted. They do not execute arbitrary code or communicate externally. To test a browser event, create and enable a Browser-trigger task, copy its opaque scope ID to the companion popup, preview the selected or pasted text, and send explicitly. The scope must match, duplicate events are idempotent and a companion cannot list planner data. Actual Telegram and other site notifications are not read automatically; Chrome's own notification API does not expose unrelated site/system notifications. Future connectors require explicit source-specific permissions.

For the optional Windows desktop prototype, launch manually from the project with a normally configured PowerShell 7:

```powershell
pwsh -NoProfile -STA -File .\launcher\Open-DesktopCompanion.ps1
```

The native avatar floats, moves, can be dragged, paused, hidden in the tray, closed and connected with an in-memory dedicated key. It does not autostart, monitor or capture the desktop, camera or microphone. No Windows security setting should be bypassed.

Official Chrome docs: [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [permissions](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions), [storage](https://developer.chrome.com/docs/extensions/reference/api/storage), [notifications](https://developer.chrome.com/docs/extensions/reference/api/notifications).

## Chrome Companion 0.1.1 (historical release)

The companion avoids visible video players and YouTube comments, moves to a free corner and returns when the obstacle disappears. Full-screen playback hides it until exit. The toolbar can show the companion or ask about selected text; the preview requires separate explicit submission. Reduced-motion preferences are respected. Distribution ZIPs remain local and ignored by Git.

## Chrome Companion 0.1.3 (historical release)

All-sites mode requires an explicit optional Chrome host grant and supports per-site exclusions. There is no background reading or upload. Normalized avatar anchors follow permitted tabs. The radial actions match Studio: voice, camera, screen and settings open the corresponding Studio interface without covert capture. The compact popup has separate dialogue and scheduler views.

## Chrome Companion 0.1.4 (historical release)

Only the native character appears in the configured Studio origin; the extension character appears on other permitted tabs. Tabs hand off normalized coordinates only, with local obstacle avoidance. The radial menu and chat use a muted palette on light backgrounds, inferred from computed CSS colors; no screenshots or page text are collected for this. Reload the unpacked extension in chrome://extensions, refresh existing Studio pages and reconnect the session key if needed.

## Chrome Companion 0.1.6 (historical release)

Previous local release: persistent Chrome side panel, explicit shared-agent permission per scoped key, locally encrypted remembered connection, independent calls per device and explicit resume after browser closure. The Studio server remains the only processing destination. No public Store publication has been confirmed.

## Chrome Companion 0.1.7 (historical release)

Dialogue-only side panel, circular controls and compact menu on protected New Tab; closing the panel previously stopped capture.

## Chrome Companion 0.1.9 (locally tested build)

Call/Hang up, Camera and Screen are controlled through the avatar’s circular sectors; status badges and the timer reflect the actual call and active sources. Calling does not open the side panel. Memory opens a separate compact settings popup; the panel remains dialogue-only. Choosing a sector is not itself permission to capture. The microphone activates only after an explicit call start and Chrome permission. A separate extension-origin offscreen context owns the call, not the side panel. Switching tabs or focus, closing the dialogue or closing the side panel does not end an explicitly started call while Chrome permits capture and the extension remains active. Mute, interrupt speech and hang up are available. Closing Chrome or disabling the extension stops capture and releases devices; an interrupted conversation can be explicitly resumed within 15 minutes of inactivity, otherwise a summary is generated. Capture never resumes automatically. On the first microphone or camera request, a visible extension permission-setup page opens. The browser permission belongs to the extension origin, not each website; a retained grant does not need to be requested on every site. If denied, capture does not start; permissions can be changed in Chrome. Screen sharing uses optional desktopCapture: Chrome asks for access at first use, and on every sharing start the user selects a window, tab or screen in Chrome’s chooser. Code cannot select a source on the user’s behalf. No public Store publication has been confirmed.
