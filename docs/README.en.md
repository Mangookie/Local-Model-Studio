# Local Model Studio

[Русский](../README.md) | English

A unified workspace for local and cloud AI models, featuring intelligent agents, multimedia generation, document analysis, and automation.

**Local AI Studio** is a personal neural-network studio that performs computations on your own computer. Its browser interface is accessible on a PC, laptop or phone; models run on the host rather than on each client.

## Features

- Chat, programming and analysis with streaming answers, conversation history and projects.
- A local Ollama model catalog and cloud-provider connections using your own keys.
- Image and video generation/enhancement, speech synthesis, transcription and OCR when their engines and model weights are installed.
- Agent workflows, task queue, statistics, file exchange, characters and visualizations.
- Responsive interface, light/dark themes and a Windows launcher.

Features depend on installed models, available memory and drivers. Some resource-intensive media tools are experimental.

## Quick start (Windows)

Git, Node.js 22+ (current LTS recommended), PowerShell and enough free space for selected models are required. The full media suite also requires 7-Zip, compatible drivers and engine dependencies.

    git clone https://github.com/Mangookie/Local-Model-Studio.git
    cd Local-Model-Studio
    .\scripts\install\Install-LocalAI.ps1 -RuntimeOnly

This mode installs only Ollama, without downloading heavy model weights. Launch the existing installation with:

    .\scripts\runtime\Open-LocalAI.ps1

or the graphical launcher: launcher\Launch-Studio.vbs. Open http://127.0.0.1:8787/ in a browser. On first startup, the server creates its own access keys in the local data directory. Copy your key via the launcher. Do not publish it, share it with strangers or save it in Git.

On the first authenticated owner visit, Studio asks you to choose English or Russian in an English-language welcome dialog. Confirm the choice once; Studio saves it for the installation and shares it with authenticated clients. The language badge displays the choice, and public documentation opens in the selected language. New automatically created, human-facing library categories use that language. Existing files are kept; technical paths and identifiers (including Project and Data) remain stable.

## Models

[Model storage, automatic routing and migration](MODEL-LAYOUT.en.md).

The initial install does not include model weights. For Ollama, use Studio or the terminal configured with the same model location:

    $env:OLLAMA_HOST='127.0.0.1:11434'
    $env:OLLAMA_MODELS=Join-Path $PWD 'local-ai\models\ollama'
    & .\local-ai\tools\ollama\ollama.exe pull qwen2.5-coder:1.5b

Under Models → Add local model, register discovered Ollama models or compatible SD 1.5 checkpoints. You can explicitly start, monitor and cancel a named Ollama pull; Studio limits size and requires free space. GGUF must first be imported through Ollama. Give added models a name and a free-RAM estimate.

Select models according to task, license and memory requirements. The default catalog contains recommended profiles, not the weights themselves. For media, separately run scripts/install/Install-LocalAI.ps1 after checking compatibility and download sizes. It downloads large models and third-party engines.

## Devices and privacy

On the Studio sign-in screen, Remember sign-in on this device enables a revocable 90-day HttpOnly Secure SameSite=Strict browser session. The server stores a session hash; the original key is not stored in local browser storage. Clear the checkbox for session-only mode, and use Sign out to revoke the session after work. PC control remains a separate credential and is not remembered long-term. Do not remember sign-in on a shared device.

On the host itself the application binds to loopback by default. To connect from another device, set up your own private network (for example Tailscale Serve), open the provided HTTPS address on a trusted device and sign in with a key. Do not expose Studio, Ollama or ComfyUI ports to the entire internet. Access to the local workspace implies trust in the device.

On the host, sign in with the primary key and open System → Devices. Create a separate key for your phone, laptop or other client and save it: it is displayed only once. Sign in with the new key on the other device. The key provides shared workspace access, not an individual private account. Device, secret storage and PC management stay with the owner. Revoke a key if the device is lost.

The launcher copy-address action can read your own HTTPS URL from data/remote-url.txt or LOCAL_AI_REMOTE_URL. The file is Git-ignored. Cloud-provider keys are entered in Online AI → API connection: choose the provider and enter your own key. It works in a protected server session, is not saved to Studio disk or the browser, and is not included in the repository. Check which provider will receive any data before forwarding it to a cloud model.

## Structure

| Path | Contents |
| --- | --- |
| app/ | Node.js API, model handlers, agent workflows |
| app/public/ | Web interface and assets |
| app/tests/ | Tests, including isolated HTTP and browser checks |
| launcher/ | Windows launcher source |
| local-ai/config/models/ | Versioned model definitions, without weights |
| scripts/ | Installation, startup, maintenance, networking and CLI |
| local-ai/ | Weights, engines and installer cache: models, tools, install-cache (not Git); public model definitions separately in config |
| Projects/Workspaces/ | Projects with separate Project and Data directories (not Git) |
| data/, logs/ | Service registry, general rules, history, settings and logs (not Git) |
| docs/ | Public usage guide, design and security guidance |
| docs/local/ | Personal rules, local notes and archives (not Git) |
| scripts/runtime/Local-AI.cmd | Quick Windows launch for Studio |

When upgrading an older installation, stop Studio and its engines. The startup or installer script safely moves existing models, tools and install-cache (or downloads) directories into local-ai without downloading them again. If names conflict, nothing is overwritten.

## Security and recovery

Do not publish local data, projects, logs or keys. Chat history has an encrypted backup; if corruption occurs the original is preserved and recovery is manual. An independent protected backup on a different physical device is needed to protect against disk failure. Report vulnerabilities privately to the repository maintainer without including secrets or personal data.

## Development

    npm test

Node.js tests use synthetic data and temporary workspaces; separate browser-smoke scenarios are for manual Windows checks. The full [Studio user guide](USER-GUIDE.en.md) is also available in the application. See [architecture and design](DESIGN.en.md) and [security](SECURITY.md).

Source is published for collaborative development. A redistribution license has not been chosen; third-party engine, model and font licenses apply separately.


## Custom character voices (optional)

Local Chatterbox Multilingual ONNX (CPU) synthesizes speech in Russian and English conditioned on an audio sample, without training new weights. On the host, run the optional installer from the repository root:

    pwsh -NoProfile -File ./scripts/install/Install-VoiceCloning.ps1

It verifies pinned source and SHA-256 model assets (approximately 1.26 GB of weights). After download, synthesis is local when compatible dependencies are available. Windows security is not changed. Add `-VerifyOnly` to validate existing files without downloading.

In Studio: **Characters → Character voice → Custom voices**. Name a profile, upload WAV/OGG/MP3/M4A/FLAC/WebM/AAC up to 15 MB and 3–180 s (prefer 5–20 s of clean speech from one person), confirm consent, save and select it. Listen to both sample phrases in Russian and English, then save the character voice. Speed depends on CPU; the voice is unavailable without a working engine.

To preview an arbitrary phrase, open Characters → Character voice → Custom voices, select the profile and sample language button, enter up to 1500 characters, then synthesize. For ordinary custom speech, open **Media → Speech**, choose the custom voice profile and language, and enter up to 3600 characters. WAV output is size-limited and generation may take time; split long text into shorter requests.

CLI on the host (replace the example with the name or ID of your existing profile):

```powershell
pwsh -NoProfile -File ./scripts/cli/Invoke-LocalAI.ps1 -Task voice-profiles
pwsh -NoProfile -File ./scripts/cli/Invoke-LocalAI.ps1 -Task speech -VoiceProfile '<profile-name-or-ID>' -SpeechLanguage en -Prompt 'A sample phrase.' -Wait
```

The original and selected segment up to 12 seconds are encrypted in `data/custom-voices/`; models reside in `local-ai/models/speech-synthesis/chatterbox/`, and engine files in `local-ai/tools/chatterbox/`. Recordings, weights, engines and keys must not be published or committed to Git. Deleting a profile removes the encrypted recordings; the assigned voice becomes unavailable without a silent substitute.

[Full guide: installation, profile creation, privacy and deletion](USER-GUIDE.en.md#custom-voices-local-voice-matching).

## Browser and desktop companion

**Install the Chrome extension (116+)** — 0.1.9 (locally tested build), 28 runtime files.

1. Open your own Studio → Guide → Chrome extension → Download extension (.zip).
2. Extract into a permanent folder containing manifest.json.
3. Open `chrome://extensions`, enable Developer mode, select Load unpacked and select that folder. Open the puzzle-piece menu and pin Studio Companion.

![Download the ZIP in Guide](../app/public/guide-chrome-download-en.png)

![Chrome Developer mode and Load unpacked](../app/public/guide-chrome-load-en.png)

### Connect the extension to Studio

On the computer where Chrome is installed, open Studio and sign in using a previously issued Studio or workspace device key. Open **Studio → Devices → Companion key on this device → Create extension key**. Use the trusted private HTTPS Studio origin (or loopback on the host). Click Copy key and paste it into extension Settings.

Each browser receives its own restricted key. The server stores only a hash; the issued key is encrypted in IndexedDB within that browser and can be explicitly shown or copied again. To use the shared agent dialogue, explicitly enable **Allow shared agent** in the same card and confirm the permission. You can also confirm or decline this permission when creating a key. Ordinary and previously issued keys and other devices are not automatically elevated. Remove the permission from the same card without rotating the key. Rotate key disables only the old key of the current browser; Revoke disconnects that companion. If both the local copy and browser identifier are lost, the owner can revoke the unused key from the host device list. Never use an owner key, PC control key or provider API token.

Click the extension icon, then Settings. Enter only the Studio origin: `http://127.0.0.1:8787` when Chrome runs on the host, or your trusted private HTTPS Studio origin on another computer (127.0.0.1 on a laptop means that laptop). Paste the dedicated 64-character hexadecimal companion key, choose whether to remember it or keep it only for the Chrome session, and click Connect. Verify the origin and confirm the browser permission prompt.

A remembered extension key is encrypted with AES-GCM using a non-extractable CryptoKey in IndexedDB of the current Chrome profile. It survives browser restarts; with remembering off, the key lasts only for the Chrome session. Forget key clears the local connection; revoking the key in Studio invalidates it on the server. This is separate from Studio login: Remember sign-in on this device creates a revocable 90-day HttpOnly Secure SameSite=Strict session, and Sign out revokes it. The Studio owner key and PC control key are not shared with the extension.

![Create a scoped companion key under Devices, translated illustration](../app/public/guide-chrome-device-en.png)

![Connection settings with address and key fields, without secrets; English translation of an earlier interface](../app/public/guide-chrome-settings-en.png)

**Important:** Use only a separate scoped companion key and a trusted Studio origin. Do not paste credentials into chats, public files or Git. The 0.1.6 screenshots illustrate an earlier UI; the instructions below describe locally tested 0.1.9.

### Enable the companion across the browser

1. In the popup select **Разрешить все сайты** (Allow all sites), also available in Settings under Допуск к сайтам (Site access).
2. Chrome asks for permission explicitly. Confirm only if you intend to see the companion on all supported sites. The button then becomes **Отключить общий доступ** (Disable all-sites access).
3. Open a normal HTTP/HTTPS website and refresh if necessary. The companion appears and moves across eligible browser tabs. If missing, click **Показать помощника** (Show companion).
4. To exclude only the current site, select **Запретить здесь** (Block here). Restore an exception from Settings → Site access by pressing Разрешить (Allow). With all-sites access off, select **Разрешить здесь** (Allow here) on individual websites instead.
5. Full-screen video hides the companion until you exit full-screen mode. Chrome protects internal pages such as chrome://extensions, the Chrome Web Store and other restricted surfaces. Studio itself displays its native companion without an extension duplicate.

![Companion menu on an authorized demo page, translated illustration](../app/public/guide-chrome-menu-en.png)

On an approved HTTP/HTTPS page, click the companion avatar and choose Dialogue, or open the companion from the pinned Chrome toolbar icon. The side panel stays alongside the current site and displays the dialogue without a top grid of modes; its single Open Studio button takes you to the Studio app. With explicit shared-agent permission, the panel uses the shared Studio agent dialogue and settings; calls and media state are independent per device. An ordinary restricted key keeps its isolated mini-dialogue; general files, projects and PC control remain unavailable.

Call/Hang up, Camera and Screen are controlled through the avatar’s circular sectors; status badges and the timer reflect the actual call and active sources. Calling does not open the side panel. Memory opens a separate compact settings popup; the panel remains dialogue-only. Choosing a sector is not itself permission to capture. On the protected chrome://newtab system page, the pinned extension icon provides the same compact circular menu and an Open Studio button. The extension does not inject into or read the system page, and does not replace Chrome’s native New Tab page.

The microphone activates only after an explicit call start and Chrome permission. A separate extension-origin offscreen context owns the call, not the side panel. Switching tabs or focus, closing the dialogue or closing the side panel does not end an explicitly started call while Chrome permits capture and the extension remains active. Mute, interrupt speech and hang up are available. Closing Chrome or disabling the extension stops capture and releases devices; an interrupted conversation can be explicitly resumed within 15 minutes of inactivity, otherwise a summary is generated. Capture never resumes automatically.

On the first microphone or camera request, a visible extension permission-setup page opens. The browser permission belongs to the extension origin, not each website; a retained grant does not need to be requested on every site. If denied, capture does not start; permissions can be changed in Chrome. Screen sharing uses optional desktopCapture: Chrome asks for access at first use, and on every sharing start the user selects a window, tab or screen in Chrome’s chooser. Code cannot select a source on the user’s behalf. Frames are sent to the model only when requested; selected text and visible-tab screenshots are previewed and sent only after a separate submission. There is no automatic page or private-message reading, cookie or browsing-history access, or analytics. Keep the Studio server running; its own browser tab need not stay open.

### Update the extension

To update to **0.1.9**, download the archive from Guide (the 28-runtime-file package), extract into the same permanent folder and replace the old extension files. Open `chrome://extensions`, click Reload on the Studio Companion card, verify version 0.1.9, and refresh relevant tabs. Do not install a second copy: the original directory preserves the extension ID. A valid remembered key persists; if you chose session-only storage or cleared extension data, reconnect with the same valid key. Create a new key only if the previous one was lost or revoked. This is a local unpacked installation, not a confirmed Chrome Web Store publication.

**[Full illustrated installation guide and troubleshooting](BROWSER-COMPANION.en.md#chrome-installation)**

Download from your own Studio, or build from public source using `pwsh -NoProfile -File ./scripts/maintenance/Build-ChromeExtension.ps1`. Not yet published in Chrome Web Store.

[Install the Chrome extension and configure scheduled tasks](BROWSER-COMPANION.en.md) · [Extension source](../browser-extension/) · [Privacy policy](CHROME-STORE-PRIVACY.md).
