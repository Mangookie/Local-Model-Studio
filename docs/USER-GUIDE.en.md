# Local AI Studio — User Guide

[Русский](USER-GUIDE.md) | English

**Version: December 2026**

Local AI Studio is a personal workspace for local AI models, files, projects, coding, analysis and multimedia. It follows a similar idea to ChatGPT and Codex, except the computation runs on your home PC. A laptop or phone acts as a client: it does not need to download model weights or have a powerful graphics card.

## Install the Chrome extension — Studio Companion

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

More: [Chrome companion and scheduled tasks](BROWSER-COMPANION.en.md).

## 1. How the Studio host works

The entire installation lives in the folder selected on the host computer. It has three main components.

| Component | Purpose |
|---|---|
| Studio, port 8787 | Website, sign-in, history, projects, queue, files and task control |
| Ollama, port 11434 | Local text models, coding, image processing with supported models and embeddings |
| ComfyUI, port 8188 | Image generation and editing, short video scenes |

Studio works on a compute-on-demand basis. When there are no tasks, only the web server runs. Ollama and ComfyUI start automatically when a matching operation is required and stop when it finishes. The first request can take extra time because the engine and model need a cold start. This is normal: the system does not tie up resources while idle.

Models live on disk and need not be loaded in RAM or GPU memory. A catalog indicator such as 20/20 means that 20 models and tools are available to choose from, not that 20 neural networks run simultaneously. Some models may not yet have passed a successful test on your hardware; pay attention to the validation indicator.

## 2. Starting Studio on the computer

1. Open **Local AI Studio** using the shortcut on the Studio host.
2. If the panel says Studio is stopped, press **Start**.
3. Press **Open site** or open http://127.0.0.1:8787 in the host's browser.
4. To authorize, press **Copy key** in the application and paste the key on the sign-in page. Never send it to anyone or put it in a URL.
5. The first time the owner signs in to an unconfigured installation, the English language chooser offers English or Russian. This choice is saved once for the server. Confirm it carefully: other connected devices inherit it. The language pill beside **System** indicates the configured language.
6. If the site is already open and has been updated, reload it with Ctrl+F5.

The minus button minimizes the window; another button hides it into the system tray. Closing the management window does not necessarily stop the server. To stop Studio itself, press **Stop**. To start it again, use the normal shortcut rather than obsolete test scripts.

The **Web server**, **Text and code** and **Media** cards are interactive. Clicking one opens an activity center showing which tasks are running, queued or completed, and which text models are actually loaded. It shows the share of GPU memory occupied by the loaded model's weights and the computer's overall utilization. Overall memory usage includes Windows, browsers, games and other software, not just Studio.

## 3. Connecting from a laptop or iPhone

Studio must be running on the host, and your devices must be connected to your private Tailscale network.

- On the Studio host: http://127.0.0.1:8787
- On a laptop or iPhone using Tailscale: **your server's HTTPS address from Tailscale Serve**.

On a laptop, open that HTTPS address. On iPhone, launch Tailscale, check the connection, and open the address in Safari. If desired, choose Share → Add to Home Screen for a dedicated shortcut. It is a web application, not a separate native iOS program.

Get the sign-in key from the application on the Studio host. Do not enter it into third-party websites or send it in a shared chat. An active session may remain on a given device; sign in with the key again after signing out or closing that session. The installation language applies to the shared Studio on every device.

If the host is off, has no internet connection, or Tailscale is disconnected, the phone cannot perform new computation. Dot also cannot use the local models without access to the PC. Never directly expose Ollama and ComfyUI ports externally: the website already provides a single entry point.

## 4. Home page and navigation

The overview presents host specifications and the main tools. On large screens, navigation is in the sidebar; on small screens it is available through compact navigation. Switch between dark, light and system themes in the header; the site respects system appearance and reduced-motion preferences. The language pill beside System displays the selected installation language; it is not a switch for changing the installation once configured.

The interactive neural universe on the home screen responds to movement and touch. The center triggers an explosion and reassembly, the edge compresses it, irregular satellites break apart into facets, and orbital labels trigger a pulse. Drag the sphere with the mouse or a finger on any axis: it gently continues rotating by inertia when released. Orbits, labels and satellites smoothly follow the entire system's rotation. Dragging an individual satellite rotates only that satellite, not the planet. Arrow keys rotate the sphere; Space triggers an explosion, Enter compresses it. Repeated touches intensify the current effect without resetting it, and different satellites can break apart and assemble simultaneously. Scroll the page outside the interactive area. With reduced motion enabled, the visualization is static. The model catalog updates RAM readings inside existing cards without resetting filters, focus or scroll position.

Main areas:

- **Chat and code** — conversations, programming and attachments.
- **Charts** appear directly in model responses in chat. The separate manual editor tab has been removed.
- **Analytics** — automatic model selection or a sequence of tasks.
- **Agent** — tool and web-source use within explicitly authorized limits.
- **Files** — exchange with the host and a shared library of documents, photos, video and other files.
- **Projects** — workspaces, file trees, chats, local rules and skills.
- **Media** — specialized tools for images, video, speech and OCR; each area has its own history and result recovery.
- **Models** and **Queue** — model selection, task status, filters, time and diagnostics.
- **Online AI** — official cloud APIs, including free models where the provider offers them.
- **ChatGPT / Codex** — links to official web services and the transfer of a task, rules and selected project files.

On iPhone, the site does not require horizontal scrolling: controls adapt to narrow screens. If the panel is hidden, open it using the menu button; for files use the system photo picker or Files app.

When the page reloads, Studio restores the most recent area, drafts and selected tasks in the current authorized tab. If a submission response has not yet arrived, Studio checks the queue by unique identifier and does not automatically start a second request. After a temporary connection loss, nothing is submitted again without your action.

## 5. Chats: five working modes

Open Chat and code. Use **New chat** to create a conversation; go back to an old chat through the history. The message field includes the working-mode selector. Attached material belongs to the current conversation; you can also work in a particular project.

Ordinary chat automatically recognizes explicit compound requests: for example, write a poem, narrate its parts with different voices, and illustrate the poem. It executes dependent stages using local specialists without an unnecessary planner. In Model team mode a coordinator additionally checks the allocation; actual stage execution and constraints are shown with the result. Large images may use a supported native size and a separate upscale stage. A failed stage does not remove completed outputs. If Windows policy blocks Silero, a request for two unspecified Russian voices can use two verified installed Windows WinRT voices; explicitly selected voices or engines are not substituted. Total time includes preparation, computation and saving; text generation time is identified separately. Image and video show measured engine progress when available; otherwise the animation remains indeterminate. When RAM headroom is sufficient, a light text model may stay loaded for up to 45 seconds; a different job or memory pressure releases it.

| Mode | What happens | When to use it |
|---|---|---|
| Chat | The manually selected model answers the task | Explanations, code, questions about material |
| Quick analysis | Studio chooses a suitable tested model | Solve a task quickly without selecting a model manually |
| Model team | The planner splits the task into steps, selects specialists and connects the results | Multiple sequential actions, mathematics with visualization, complex explanations |
| Image | The request is routed to a suitable image creation pipeline | An illustration, visual idea or project image |
| Visualization | Requests an interactive result directly in the chat response | Charts, formulas, parameters, diagrams and learning resources |

Do not confuse **Deep analysis** (a reasoning or quality switch) and **Model team**. Deep analysis means more thorough reasoning by the selected text model, if supported by its mode. A model team plans and performs several separate steps. It does not launch every neural network at once: steps are sequential to avoid overloading memory. Watch the actual planner, executors and verification step: each has its own status and selected model. A different model is used wherever appropriate and available; if memory is insufficient, one model may perform several roles. Self-checking is not a guarantee of mathematical correctness. Numeric linear and quadratic equations in one variable that are explicitly written in the request are additionally checked by the built-in algebra calculator: it calculates exact coefficients, the number of real roots and solutions. It does not execute generated code. Problems with parameters, a variable in the denominator, ambiguous wording, or a condition given only in an attachment are not yet guaranteed to be checked; check them manually.

If an ordinary chat produces a response that is too generic, make the request more specific or select a stronger model. For a complex result, choose the team. If you only need to decide which model to use, the separate Analytics section can produce a plan without executing it.

### Example: a mathematics problem

1. Create a project called Mathematics.
2. Open its associated chat.
3. Select Model team.
4. Paste the problem statement or a screenshot.
5. Write: “Interpret the problem, show a step-by-step solution, verify the answer and build an interactive chart using the formula.”
6. Check the steps and answer. You can adjust the chart with sliders and save the underlying data.

AI can make mistakes: check the numbers, problem statement, domain and signs. For exact charts, Studio uses its own evaluator when the formula is given explicitly. If a model cannot generate the correct description of a complex chart, clarify the formula in chat and ask it to build the chart again.

## 6. Adding and saving files, photos and videos

In chat, choose a file with the File button, select one from the host, paste a copied image with Ctrl+V or Cmd+V, or drag files onto the chat area. Windows normally allows pasting a screenshot, copied image and files exposed to the browser through the clipboard. Ordinary text pasting into the message field behaves as before.

A message can include **up to four files, including at most one video**, up to a total of 100 MB. Per-file limits: images up to 20 MB, video up to 100 MB, text up to 128 KB (up to 32,000 characters per text file). The model's context limit also applies. PNG, JPEG, WebP, HEIC/HEIF, GIF, BMP, MP4, MOV, WebM, TXT, MD, CSV and JSON are supported to the extent that the browser can decode them.

On iPhone, the file picker is more convenient: choose a photo, video or document from the system Files app. If Safari allows access to an image on the clipboard, you can use the system Paste command; if the file is not sent to the browser as a File, select it directly. The website does not read the entire clipboard or scan arbitrary folders on your phone.

An attachment card appears after selection. Remove a file using its close button before sending. Selecting a file does not start a model; the original is copied onto the Studio host when you send the message. The original on the laptop or iPhone is neither removed nor moved.

**Where the original goes:**
- In a project chat, a supported file up to 20 MB is saved in the project's physical folder, in the Attachments subfolder.
- In an ordinary chat, and for large videos or formats outside the project's supported binary formats, the original is saved into Shared files under a type-based category.
- The original filename becomes part of a new unique filename so that existing files with the same name are not overwritten.
- The message retains a saved-file card with download and preview where supported by the browser.
- Deleting a chat does not destroy a physical original. This deliberately prevents accidental loss of material.

For model vision, an image is converted into a size-limited visual frame; multiple images are combined in a contact sheet. The original files remain unchanged. For video, Studio tries to extract two frames from different times, **without audio**. This permits discussion of approximate content but not complete analysis of every frame or the entire speech. To examine dialogue or a soundtrack, use Speech to text. If the browser cannot open HEIC or a video codec, the original is saved but the model request is not sent: Studio explains that the file needs conversion to avoid a false analysis.

Vision-capable models receive the image; text-only models receive recognized text if local OCR can read it. Studio shows what was actually sent. OCR is not image understanding and does not guarantee accurate mathematical formulas. For photos and formulas, prefer a model marked vision or Analytics.

## 7. History and synchronization

Chat history automatically synchronizes between authorized devices once signed into Studio. Shared history is kept encrypted on the Studio server; revisions are protected against accidental overwrites, and conflicting conversations are kept as separate copies. Drafts, local draft attachments and task identifiers are restored in the browser. During connection loss, data stays local and synchronization resumes after reconnecting.

Synchronization stores text, conversation metadata, selected context and attachment references. Every chat has its own server directory chat-<ID> containing an encrypted chat.enc file and an Attachments subfolder with new originals and copies of available results. Older images without a saved reference remain in their original archive; Studio does not guess the lost association. Existing history and attachment size limits still apply. When switching devices, open a file card directly from the message. Restoring history attempts to reload attachments for up to two recent messages from the server. If a historical attachment is unavailable, the UI says so explicitly; attach the required file again for analysis.

Open a history context menu with the right mouse button, Shift+F10, or a long press on a touchscreen. It allows pinning, renaming, moving into a project, archiving, restoring, exporting and deleting a conversation. Pinned chats and archive expand independently and are hidden if empty. Ordinary chats appear above projects, and the archive is at the bottom. Searching titles and messages opens the relevant group or project; clearing the search restores the previous navigation state. Archived chats are not duplicated among pinned chats. On mobile, open history with the icon beside the chat title. First make sure any important result is saved as a separate file if you want to keep it independently of the conversation.

## 8. Projects and physical folders

A project is a workspace on the Studio host: chats, selected materials, context, a file tree and global rules. Even when created from a laptop or iPhone, its physical folder appears on the host at <Studio folder>\Projects\Workspaces\<project name>. Inside it, Project contains only working files while Data holds Skills and Chats. The service registry and shared rules are separate under data/project-registry and data/project-knowledge so they do not clutter the workspace list. These technical directory names stay stable in either interface language. A project is marked with the registered device that created it. Authorized clients open and edit the same server files. In chat history and the library, expand Devices to hide projects for specific devices or all devices. This selection affects only the current browser and does not delete files or chats or restrict access for other devices. A laptop's client-side folder is not automatically exposed to the server. To transfer a local project, import the selected files or folder on the website; a source folder outside Studio is not automatically mirrored.

You can also link an existing authorized folder on the PC. This lets you edit its files directly without copying the project. Verify that you chose the intended directory. Do not grant the project the entire drive.

Inside a project:

1. Select it in Projects or in the collapsible host-projects list in the Chat and code sidebar. Projects come from the host server, so the list is independent of the current device and chat-sync settings.
2. Open the file tree. You can create subfolders and files, import or drag materials onto it and download them.
3. Select relevant text files (up to six per request) so the model accounts for them. Large documents may be passed in fragments; Studio warns when the selected material does not fit.
4. Open the associated chat or directly select quick mode or model team. You can request images and other media operations using ordinary text.
5. Save results using **To project** when available. For other results, use **Save to PC** or download and then upload them to the project.

Project limits: up to 250 files and 50 MiB per project; text files up to 1 MiB, supported binary documents, images and video up to 20 MiB. Hidden or system files, links and sensitive configurations must not automatically enter model context. The model receives a small relevant selection of text fragments, not the entire disk or every large file in full. You can inspect the used files in the response. Semantic search runs separately and shows its coverage.

The text editor compares the original checksum and does not overwrite a file that has changed on another device. Before saving, choose Compare to inspect added and deleted lines. This is especially helpful with code. The model does not execute generated code or apply it to a project without user action.

Projects can be pinned, renamed, sorted into sections and moved into the trash. Deleting a project record does not delete its physical files. To access an archived project, restore its record first. Opening a folder in Explorer on the host uses a separate PC-control key.

## 9. Global rules, skills and sources

In Rules and skills, shared rules apply to the entire Studio, while skills are saved separately for the selected project. Studio rules are stored at <Studio folder>\data\project-knowledge; project skills live at <project folder>\Data\Skills. Markdown files do not get a newly nested folder on each save: protected editor state and the previous revision remain alongside them. Text and coding models receive shared rules plus appropriate skills for their own project only. Previously stored global skills are available as templates to move explicitly into a project but are no longer automatically inserted into every request. Specialized image or speech models get a quality prompt in their own format rather than a long system instruction.

These are Studio-specific settings, not ChatGPT's internal instructions. They help different models work consistently, for example following coding style, avoiding invented facts and maintaining compatibility.

Hooks and web lets you find and attach current public sources. In Agent mode, users can explicitly enable web access, authorize a search and allow reading found pages. Webpages are treated as data, not trusted commands. Arbitrary access to the computer, remote command execution from a webpage and unlimited visiting of arbitrary sites are not allowed.

A model team uses attached web sources and working context but does not automatically become a browser agent. To get up-to-date information, first find sources or use Agent mode, then pass the findings into the project task.

## 10. Visualization: charts, diagrams, cards and code

The separate chart editor is gone. Open Chat and code and write, for example, “Build an interactive chart of y=a*x^2+b*x+c, with X from -10 to 10 and parameters a, b, c.” The model produces a visual artifact directly in its response. Function parameters remain sliders. Zoom using the wheel or pinch, and pan by dragging. You can edit equations, add/remove functions, and toggle lines in the legend. Hovering shows coordinates. Approximate roots and intersections are marked in the visible range; discontinuities are not counted as roots. Through + → Charts, you can select a 2D chart or 3D surface. For example, request “Build a 3D chart of z=x^2+y^2.” In 3D, dragging rotates, Shift+dragging pans, and the wheel zooms. Edited formulas are saved with the message.

Explicit arithmetic operations +, -, *, /, ^, parentheses and common functions such as sin, cos, tan, sqrt, abs, exp and ln are supported, along with other allowed functions. This is a bounded evaluator, not a JavaScript or Python interpreter. Write explicit multiplication, 2*x instead of 2x.

For a table, paste CSV/TSV, for example:

Month;Plan;Actual
January;12;10
February;15;17
March;18;16

Send the table into chat and request a line, bar, pie or another supported chart. Studio calculates statistics from numeric values, displays the table and exports SVG, CSV and JSON. JSON retains the chart description, CSV retains the values, and SVG provides a vector graphic.

In ordinary chat, agent, quick analysis and model team, you can get interactive results straight in replies without switching to an editor. Models receive a shared instruction to add a suitable visualization independently when it explains the task. For example, ask it to solve an equation with a parameter or compare numeric values. The chat menu has only three modes. Studio selects charts, photo, video, speech and other supported tools on explicit request; there is no separate manual tab. If you want an answer without a chart, say so. Number of chart points and permitted formulas are bounded, and third-party code is not executed. When a formula is explicit, the local evaluator validates its schema and plots it accurately. When reading a mathematics problem from a photo, Studio independently compares OCR and vision-model text. A second available vision model may verify discrepancies; if the condition remains ambiguous, Studio presents the alternatives instead of guessing. Confirm or correct the problem statement in text. A chart with sliders, study cards, action list or comparison of two texts can appear directly in a response. LaTeX formulas display as mathematical notation (MathML), rather than command sequences; unsupported commands remain readable. For an equation with parameters, the evaluator can plot the difference between the two sides and y=0 to study intersections as a parameter changes. A chart is not proof of the number of roots. Cards help prepare for an assessment, a checklist marks completed items, and a comparison identifies real code differences. If a complex artifact cannot be generated, Studio shows the original text rather than hiding the error.

## 11. Media: images, video and audio

**Stable Diffusion 1.5 · DirectML** is an additional local 512×512 text-to-image engine if ONNX Runtime DirectML and the Microsoft model weights are installed and verified. It does not use PyTorch. For an automatically routed 2048×2048 request, Studio generates a 512×512 base image and applies Real-ESRGAN 4×. An explicitly chosen existing model is never substituted. This DirectML implementation does not support image editing or video and requires at least 7 GiB of free RAM. Output safety checking is mandatory. Packages and weights remain local and excluded from Git. [Microsoft model](https://huggingface.co/microsoft/stable-diffusion-v1.5-webnn) · [ONNX Runtime DirectML](https://onnxruntime.ai/docs/execution-providers/DirectML-ExecutionProvider.html).

- **Images:** describe the desired picture. Choose an available model and quick mode if needed. If you add an original image, you can edit it and adjust the transformation strength.
- **Photo enhancement:** choose a photo for local processing.
- **Text from photo:** OCR recognizes text in an image; the result can be copied.
- **Speech:** enter text to generate local speech.
- **Speech to text:** upload an audio/video file or choose Start recording and authorize the browser microphone. A timer displays duration and an indicator reacts to voice. Press Stop, listen to or remove the recording, and then separately press Recognize speech. Until that last action, audio remains in the browser; recordings are limited to 10 minutes and 20 MB. Leaving the area stops any active recording and keeps the finished file in the current tab until it is refreshed. Remote recording requires HTTPS; browsers with MediaRecorder support WebM/Opus or MP4/M4A. Recognition is performed by local Whisper, not an external service.
- **Video:** generates short scenes. Complex video operations are limited on a system with 3 GB VRAM and 16 GB RAM.
- **Video smoothness:** increases the smoothness of a supported video.

Choose an original with a button, drag it or paste it where the browser provides a file. In creative tools, originals are task inputs. For longer-term storage, copy originals into Shared files or into a project. Originals sent in chat are saved automatically.

When complete, you can open, download or save it to the results folder. For a long clip, large image or heavy model, use lighter parameters: quality and time depend on the hardware.

## 12. Files: where everything is physically stored

The Files section has two modes.

| Folder on the Studio host | Purpose |
|---|---|
| <Studio folder>\Files To(or)Frow Local Model\Files | Shared file and category library. Saved originals from ordinary chats and large/special project attachments go here. |
| <Studio folder>\Files To(or)Frow Local Model\To Local Model | Incoming files for models and Dot |
| <Studio folder>\Files To(or)Frow Local Model\From Local Model | Task results you explicitly saved to the host |
| <Studio folder>\Projects\Workspaces | Physical workspace folders for projects |
| <Studio folder>\local-ai\models | Local weights for text and speech models |
| <Studio folder>\local-ai\config\models | Public model definitions, without local weights or keys |
| <Studio folder>\local-ai\tools | Ollama, ComfyUI, OCR and media-processing engines |
| <Studio folder>\local-ai\install-cache | Installer cache, without user files |
| <Studio folder>\docs | Public guide, design and security information in English and Russian |
| <Studio folder>\docs\local | Personal instructions and local documentation, outside Git |
| <Studio folder>\data\project-knowledge | Global rules and archive of the former skill library |
| <Studio folder>\data\project-registry | Project registry and service-metadata history; new workspace files live only in Workspaces |
| <project folder>\Data\Skills | Skills for the selected project |
| <project folder>\Data\Chats\chat-<ID> | Encrypted chat and attachments |
| <Studio folder>\data\Chats | Folders for ordinary chats outside projects |

Through the shared library, upload a file from a phone and later download it on a laptop or the host. Choose a category or automatic type-based classification, drag multiple files or use the system file picker. In a newly configured installation, the selected language governs automatic human-readable library category names. Existing files are retained and are not deleted simply because a language was selected. Internal storage paths and project folders such as Project and Data remain stable. The shared library accepts supported files up to 100 MB. For larger files, use a conventional PC transfer method.

Do not confuse saving an original and the result history. To keep an answer or generated image independently of the chat and task, save it using the project button or to From Local Model, or download it. New media, Agent and Analytics results are stored in a protected archive on the host, but it is still more reliable to save a significant file separately. Older records created before this version may contain statistics only.

## 13. Performance, security and working with Dot

Performance depends on the available RAM, GPU memory and specifications of your host. Larger models may be noticeably slower. For automatic operation, Studio selects tested options according to free memory and task type. When memory usage is high, a heavy model may be unavailable, and the planner chooses a lighter one. The catalog and model chooser show estimated required free RAM and current availability. An overly demanding manually selected model is not silently replaced: Studio explains why it cannot be started. Estimates are approximate; actual load depends on context and vision mode. Do not start many demanding tasks simultaneously: the queue helps maintain stability.

Dot can use the installed Studio if it has access to the host and its local tool. You can say, “Use a local model on the Studio host, process this file and save the result.” You cannot automatically convert a local model into cloud ChatGPT or merge their hidden histories: they are different systems.

Website permissions are limited to authorized folders and tools. Files remain on the PC by default. Remote access uses the private Tailscale network and the application key. Do not publish keys or disable protection. Do not give secrets to rules, chats or web requests unnecessarily. Never trust unfamiliar model-generated code: check changes before applying and running them manually.

The Queue shows wait and execution times, input and output tokens, generation rate (tokens per minute), total throughput and statistics for individual team steps. If an engine did not provide the data or execution was interrupted, the reading is marked unknown or incomplete. History shows the latest 100 tasks. New completed workspace tasks (Analytics, Agent, Media and quick router) are kept on the host in an encrypted archive: bounded request text, result data, metrics and file references. Media files are not duplicated in the archive itself. Ordinary chats automatically synchronize with shared encrypted history, while older records may contain statistics alone.

## 14. Troubleshooting

| Symptom | What to check |
|---|---|
| Phone does not open the site | Make sure the host is on, Studio is available, Tailscale is connected and you are using the HTTPS address. |
| Key is not accepted | Copy a fresh key only from the Studio application. |
| Ollama and ComfyUI say On demand | This is normal idle behavior. |
| First response is slow to start | The engine is starting from cold, particularly after idle time. |
| Request is queued | Check the activity center or Queue. |
| Memory shortage or timeout | Check available RAM in the model chooser, use a lighter model, shorten the request or disable deep reasoning. |
| Ctrl+V does not paste a photo on iPhone | Use the system photo/video picker or Files; Safari might not expose a copied file to the web clipboard. |
| Chat history is absent on another device | Check that it connects to the same server, is authorized and has a synchronized history. |
| Task after reload | Open the same tool. Studio restores the most recent task; choose another from history if needed. If submission was not confirmed, do not resend it blindly. |
| Media original after reload | Select the original again or explicitly select Without source if the tool permits text-only execution. |
| Online model rejected the request | Check the model, rate limit and your API key. Free web access does not mean unlimited API access. |
| File cannot upload | Check extension, size and folder/project limit; send large videos to the shared library. |
| Model did not understand a screenshot | Use a vision model or OCR; explicitly request a transcription of the problem. |
| AI result is incorrect | Request verification, another model or a deterministic chart; check the underlying data. |
| Old buttons after updating | Press Ctrl+F5 on the PC or reload the tab or reopen the shortcut on iPhone. |
| Language chooser is not available after configuration | This is deliberate: the owner chooses the language once for the installation. Authorized devices display the saved choice rather than selecting separate languages. |

## 15. What to use next

For everyday questions, ordinary chat or Quick analysis is enough. For study, programming and tasks with several outputs, a project and Model team are recommended. For an exact chart use the visualizer, for up-to-date information use Agent or hooks, and for exchange between devices use the shared library.

Studio already combines conversations, local tools, artifacts and real project folders but is not a full copy of Codex: arbitrary execution of generated code, individual Git worktrees and automatic access to the entire PC are not included. That is an intentional security boundary, not a bug.

## 16. Secret data

After signing in to Studio, open Secret data in the top panel. The window has two buttons, Studio key and PC-control key. Select the key and enter the configured four-digit PIN. Copying works only when opening the website directly on the host through the local address, not through the remote network. The key is never printed on screen: press Copy key. The PIN field masks even the number of characters entered. Closing the window or leaving the page clears the entered PIN. Do not leave a key in the clipboard after using it.

The PIN is not stored in sources or the browser's storage; the server keeps a salt and strong hash. Several incorrect attempts disable local copying for 30 minutes, and restarting does not reset that block. Do not disclose keys and PIN to other people. For remote sign-in, use a key previously obtained on your own PC. If a key has been published or given to an untrusted recipient, change it. Four digits are not a replacement for a strong password, which is why this interface deliberately works only locally.

## 17. Online AI: cloud models and limits

Open Online AI. It provides official providers, a custom model list, text chat, token counts and response timing. The integrated cloud text interface does not require downloading weights to the Studio host.

- **OpenRouter:** the free router openrouter/free and models suffixed :free. Press Refresh catalog: Studio retains only models with a confirmed zero price. Requests are sent with a zero-price cap and no paid substitution. Free quota depends on the account and load.
- **Groq:** fast models, for example GPT-OSS. Access and prices depend on the key and plan. Calls require explicit confirmation of possible charges.
- **Gemini API:** Google's official integration. The free tier and available models depend on the account; free requests may be used for service improvement. Studio cannot promise zero charges on a paid account.
- **ChatGPT, Codex and Claude:** official website tabs with their own sign-in. Free plans have limits. A ChatGPT subscription does not automatically include API credits, and free Claude website access is not equivalent to free Claude API access.

Getting started:

1. Select the provider and model. If the model is absent from the list, add its exact official ID.
2. Create an API key in the provider's console and enter it **in Online AI itself**, not in a chat. The key resides only in server memory for up to two hours. It is not written into the source, browser storage, archive or logs; reconnect it after a page refresh or restart.
3. Write a prompt. Before sending, Studio displays a confirmation: the text and only explicitly selected context can be sent to the provider. Do not send personal data, keys or private documents without permission.
4. On OpenRouter, select free models; confirm Groq/Gemini calls only after checking the plan and accepting possible charges. On a limit or error, Studio does not secretly retry or switch to a paid option.

Official links: [OpenRouter Free](https://openrouter.ai/collections/free-models), [Groq limits](https://console.groq.com/docs/rate-limits), [Gemini API](https://aistudio.google.com/docs/pricing), [ChatGPT Free](https://help.openai.com/en/articles/9275245-chatgpt-free-tier-faq), [Claude pricing](https://claude.com/pricing). A guaranteed unlimited free API does not exist.

## 18. ChatGPT / Codex: exchanging tasks, projects and rules

In ChatGPT / Codex, you can switch between official ChatGPT, Codex and other web services. Studio does not read their cookies, copy other people's history or bypass account limits.

1. Choose a service and a project on the host.
2. Mark **only** the files you need. Write the task and agent rules/instructions.
3. Build a local ZIP archive or transfer the selected text into Online AI. Download the ZIP and manually attach it in official ChatGPT/Codex. You can copy text separately. Nothing is automatically uploaded to an external service.
4. Open the official website and sign into your own account. When using Online AI, confirmation of the external text transfer is separate.
5. To return a result, import the text into the project as a new file. Studio does not overwrite existing files without a separate action.

Local and cloud models have different capabilities and limits. Projects, local rules and archives remain on the host; only the material you selected and confirmed is sent externally.


### Quick access to online services

Online AI has direct links above the API settings to ChatGPT, Codex, Claude, Gemini, Qwen, Kimi, DeepSeek, Perplexity, Groq and OpenRouter. They open in separate tabs. Sign-in and limits are determined by each service; an API key is not needed to follow a link. Following a link does not send any request or files. ChatGPT / Codex can assemble a local package to upload manually to the chosen service. Direct cloud requests within Studio use separate API connections; free website access is not the same as a free API quota.

### Clearing tool history

In media-tool and analytics history, select one or several entries, select all completed entries, or clear the selection. Choose “Remove from history” (created files remain) or “Remove from Studio as well” (only the exact output files in outputs for the selected jobs are permanently deleted after separate confirmation). Project files, originals, exported copies and downloads on other devices are unaffected: a browser cannot delete them without explicit access. Supported browsers offer “Delete downloaded copies”; select the folder on the current device and confirm the exact filenames. This does not change Studio history or files. In browsers without filesystem access, including iPhone, delete downloads in the Files app. Active jobs cannot be selected or deleted. While a tool works, dots orbiting its icon indicate activity, not completion percentage. When animations are disabled the dots stay still.

### Safe mode for local tools

Safe mode is enabled by default. The “Protection” switch is only in chats, next to the composer. It applies to subsequent local requests globally. Internal instructions at submission restrict explicit, sexual, frightening and graphically violent content. For photo and video generation, positive and negative prompts are added and ordinary generation is used instead of fast LCM when protection is enabled. For speech synthesis the text itself is filtered; internal instructions are not read aloud. ASR and OCR preserve their input; potentially unsuitable generated answers can be hidden. Photo enhancement and video-frame enhancement do not check visual content using a separate model. Local models may disregard restrictions, so this mode cannot guarantee complete filtering of images, video or text. The standalone Online AI section has no switch; the online chat mode displays only the local setting, which is not sent to cloud providers. Direct image/video generation does not run a language model to analyze the prompt; complex pipelines remain a separate mode.

### Automatic translation of descriptions

Realistic Vision, DreamShaper and AnimateDiff work better with English descriptions. If a prompt for these models contains Russian text, Studio starts the installed lightweight Qwen 3.5 · 0.8B locally, without internet, translates only the description and negative prompt when needed, unloads the text model and starts the media engine. English requests go directly to the engine. Text deliberately enclosed in quotation marks retains its original language; letter rendering depends on the graphic model. The translation is not added to the message or history: the original request remains. Russian speech synthesis, OCR, transcription, ordinary chat and Online AI are not automatically translated. If the translator is unavailable, Studio asks for an English description rather than silently switching to a larger model.

On desktop, the file picker puts folders with full labels in a sidebar. On phones, a dropdown selects the folder to leave more room for files.

On phones, PC resources are collapsed by default in all work sections except chat, where they are hidden. Tap the compact “PC resources” row to expand metrics and leave room for the task.

### Format and reproducible generation parameters

For images choose square, portrait, landscape, economical size or a larger frame up to 512×768. Start with 384×384 when memory is limited. Additional parameters for images/video include a seed (integer 0–2147483647; blank means random) and a negative description. Safe mode works independently of the description. Results show actual size, seed and steps. “Use parameters” copies the seed, size and available model into settings without automatically running a job. Reproducibility depends on model, hardware, engine version and identical parameters; exact equality is not guaranteed. For video, specify an integer duration of 1–10 seconds, 4–24 FPS, and sides of 128, 192, 256, 320 or 384 px (area at most 384×256) in the ordinary prompt. The media engine generates at most eight new frames per second in small sequential batches; the actual output frame rate is verified. For higher FPS the encoder repeats frames rather than claiming new AI-generated frames. Long sequences may have visible cuts.

**Narrated video from ordinary chat.** For example: “Create a 6-second video, 256×256, 8 FPS, about a winter observatory. Use DreamShaper for video and Baya for narration: ‘The core begins to glow.’” Studio automatically identifies steps and selected models, drafts narration if absent, generates WAV audio, video and an additional illustration if requested, then assembles a verified MP4. No separate user-facing mode is required. If the narration is longer than the requested duration, it is not truncated: Studio reports the mismatch and retains the generated audio. Explicitly selected voices and models are not silently substituted. Failed media stages retain completed artifacts and report the cause without claiming the video exists. If Windows blocks unsigned libraries, a trusted compatible build is required; disabling security protections is not necessary.

Video smoothing interpolates sources below 24 FPS to 24 FPS, retaining the first-ten-seconds limit. Small sources are no longer artificially enlarged. Larger videos are limited on the long side to 640 px due to VRAM. Sources already at 24 FPS or above are not downsampled in that mode. Temporary frames generated by the media engine for new tasks are cleaned after completion; source and final files are retained.

Photo enhancement offers 2× (smaller output file) or 4× (more detail). Both use the native 4× model; for 2× the enhanced image is resized using Lanczos. Results show actual resolution. Video smoothing displays input and output FPS, dimensions and frame count.

### Waiting for results and restoring output

After computation, “Saving result…” may briefly appear while Studio writes history and the protected archive. Wait for “Ready” before stopping the server. A normal page refresh is fine: the job continues on the Studio host and the interface restores it by identifier. Active or saving jobs cannot be deleted from history. Cancellation frees the queue so the next job starts. History shows actual runtime and wait time; token speed is shown only when the engine reports reliable data.

### Large histories and reconnecting

History is paginated in groups of 20 jobs per tool. On the first page only the latest eight are shown compactly; “Show page” expands the rest. Back and Next navigate pages; a selected result may stay open separately. Select-all-completed applies to the current page. If an entry is deleted from another device, Studio reports it unavailable rather than showing stale results. When a submission response is lost, Studio searches for the exact request identifier even in older archived entries. Resending that same identifier does not create another computation for archived jobs. New jobs require a separate user action.

The shared Queue and History searches all archived jobs, not just recent visible rows. Status, tool and search filters apply before pagination. In Chat and Code, the list of Studio projects retains its expanded/collapsed state on reload, remains visible when history refreshes and updates with Refresh. The library remembers the last-open project within the current browser session.

### Speech synthesis in pipelines

For straightforward speech, paste the finished text into Speech. In quick analytics, “Read aloud: text” or a command with explicit quoted text sends only those words to Silero without language analysis. To write text then speak it, select deep mode and state both tasks. Studio prepares the text using a separate executor and gives it to the narrator without internal instructions. The result contains text and audio; attached media files are included when deleting the selected chain from Studio. Reusing image parameters retains saved seed, size, model, negative description and transformation strength if specified; the currently selected safe mode is never automatically disabled.

### Reading computation phases

Expand “Computation phases” in job history to see where time went. Engine preparation and model loading are separate from prompt processing, output-token generation, intervals between stages and resource release. Speech synthesis and recognition show local audio-engine import, model loading, decoding if applicable, synthesis/recognition and result writing. Not all engines report every measurement; unknown phases are not replaced with invented numbers. Tokens per minute during generation differ from tokens per minute for the entire job.

Safe mode also applies to semantic search in projects: potentially unsuitable result excerpts can be hidden. Composite messages, pipeline results and textual transcripts are checked locally. Studio does not have a separate classifier for every generated pixel or frame; instructions and negative descriptions reduce risk but cannot guarantee complete image/video protection. Always inspect the output before using it. Online AI follows the chosen provider’s rules; the local shield is not sent externally.

A standalone short arithmetic expression in a new ordinary chat, such as 17 + 25, is calculated by the built-in exact calculator rather than a language model. The answer identifies the actual tool. Disable Calculator in the “+” menu to test the model itself. Dialogues with context, files, projects, reasoning and ambiguous requests stay with the selected model.

When a local engine reports a token-limit stop, Studio saves the received portion and explicitly labels the answer, including after reload and synchronization. You may write “Continue from where you stopped.” This is not a network error or a full answer; the API returns finish_reason: length. For OpenRouter, Groq and Gemini, online chat and the separate Online AI section accept visible text as it arrives through the local gateway; hidden reasoning fields are not displayed. Confirming text transfer and possible charges remains mandatory, and paid OpenRouter fallback is prohibited. Stopping closes the local connection to the provider but does not guarantee cancellation of already performed cloud work or refund of quota. If the stream closes, the shown portion is marked incomplete; no automatic retry is made. If Stop generation is pressed after text appears or the engine interrupts the stream, the visible safe portion of an ordinary answer is saved with a separate incomplete marker. Hidden reasoning, intermediate steps, filtered output and incomplete structured JSON are not saved.

For an interactive chart with an explicit formula, Studio constructs the curve and sliders itself: the model explains the task rather than wasting tokens recreating JSON or external code. Speech diagnostics show PyTorch import, audio-library import and thread configuration separately. After recognizing an image in a workspace, expand the OCR text to review numbers and symbols the model received; this is not a guarantee of correct reading.

If an English-language media model needs auto-translation, actual translator time and tokens are accounted for in job history. Translated text is not shown and does not replace the original request. Translator time is part of the media stage, so do not sum it with the entire media duration twice.

For short programming jobs in Deep analysis with speed priority, Studio tries to distribute work between a lightweight planner, specialized code executor and separate reviewer. If a plan already contains routine checks of examples, they are assigned to the reviewer to avoid doing them twice. Requested tests and code are not omitted. If memory prevents different suitable models being used, selection details explain it; a separate review is not a guarantee of correctness. Model-generated code is not automatically executed.

For media, actual phases show preparation, auto-translation if needed, cold engine startup, generation and output preparation. Cold startup can take several minutes on the Studio host, before generation begins. ComfyUI startup has a five-minute timeout, and cancellation works during startup. History shows startup duration and translation tokens separately, without invented percentages or exposing the hidden translated text.

On phones, the top button with the current section's name opens a menu of all 19 tools grouped by work, media and system. It closes when you select an item, tap outside, or press Escape, and does not shift page content. Desktop keeps the sidebar. On narrow or short screens, the menu scrolls independently.

In the desktop control center, “Phone address” copies the existing private HTTPS Studio address for your phone. Do not send it to unknown people. Access still requires your own Tailscale network and the Studio key. This button does not alter network settings or expose Studio publicly.

For interactive graphs, a coefficient can be changed with a slider (comfortable decimal steps) or entered exactly in the adjacent field, for example 1.2345. The slider and graph synchronize immediately. Arrow keys move by one step, Home/End set the boundaries, and Reset restores the initial value. Outside the allowed range the field is highlighted; on confirmation its value is clamped.

The model picker shows the number of models and how many fit the currently available RAM. Resources update automatically while the picker is open, without rebuilding the list or losing your position. “Launch tested” means a verified local run, not a quality guarantee. Search understands name, identifier and description; Down moves focus to results and Enter selects a sole result. Mobile search does not open the keyboard until touched.

Secrets: the window adjusts height to its contents and scrolls on short screens. When typing, only a brief neutral “Input accepted” animation appears, not character count. Both keys can be copied only from the local Studio address; the key is not displayed in the window. The entered PIN is cleared after verification, when closing or losing focus. When the phone keyboard reduces the viewport, chat retains its draft and condenses secondary headings so that the composer and send action remain accessible; the full view returns when the keyboard closes.

On phones Enter inserts a new line; send with the arrow button (or Ctrl/⌘+Enter on a keyboard). On PC Enter sends, Shift+Enter inserts a line. On tablets up to 900px, chat history and projects expand by button instead of a second permanent sidebar. Graph labels adapt to actual width rather than shrinking with a desktop-sized image. For simple explicitly specified linear/quadratic graphs, Studio gives an exact explanation of parameters based on the formula itself, labeled separately from model inference.

The Restore action in media history copies text and available parameters from a selected completed, canceled or failed task into the form without starting it. If another draft or file is selected, replacement must be confirmed. Select the historical source file again to avoid processing the wrong input. Safe mode is retained.

### Fast exact graphs and transparent checks

In Analytics, a simple unambiguous graph request such as y=a*x or y=a*x²+b with defined parameters and speed/balanced priority uses Studio’s exact local tool. It constructs the interactive graph immediately without launching a language model or consuming tokens. Complex tasks with proofs, additional instructions, attached files and project context, quality mode and deep pipelines use normal model selection and stages. The exact tool does not solve arbitrary equations. In chat it is labeled separately from language models.

Expand the analytics validation badge: it distinguishes an exact formula, review by another model and confirmation that media files were created. Model review does not guarantee correctness; presence of a file does not prove that every pixel matches the prompt. Team answers show the actual route of available stages rather than just the first model’s name.

Public UI assets (styles, scripts, fonts and icon) are compressed during transmission and revalidated by browsers when loading the page. Updated versions are fetched after a change; unchanged resources do not download in full again. This is especially helpful on phones. API, secrets, history, chats, projects, user files and generated results still have HTTP headers preventing browser caching.

If a response is already in chat on another device or restored after restart, “Save to PC” saves that exact visible text as .md/.txt in From Local Model after selecting a filename. It does not need a running model or old job ID. An existing file is not overwritten; a media file is separately saved using the action beside the image, audio or video while the original result remains available.

When prompting local image generation, describe each object, color, shape and placement separately; for example one object on the left, another on the right, both fully in frame. This may help composition but cannot guarantee exact counts, shapes or object correspondence. Realistic Vision and DreamShaper with the current weights may omit an object or substitute a similar one. Inspect the result, refine the description and try another seed if necessary. Successful file generation is not the same as perfect prompt interpretation.

The old scripts/runtime/Local-AI.cmd launcher waits for server readiness before opening the page and no longer automatically copies the key to the clipboard. Copy a key only explicitly in the launcher or protected control panel on the Studio host.

For an agent given a separately approved exact public HTTPS link, Studio first retrieves that page and passes a bounded excerpt to the local model, saving an unnecessary planning cycle. For an explicit search request the agent can choose an allowed source; if the model never calls a tool, Studio performs the original approved search once without expanding it. The trace shows actual reading/search. If a public source was unavailable or empty, the answer is explicitly marked as not verified by a web source. There is no hidden search without an approved query or link.

## Chat and media commands update — December 24 (morning)

### Chat and navigation
- In ordinary chat, select text with the mouse or keyboard. Rounded selection and a gentle Ctrl+C pulse are visual effects only; selection is native browser selection and the clipboard receives the original text. Touch devices, input fields and high-contrast mode retain system selections and handles.
- A request navigator appears to the right of the conversation. Hover on a tick for a preview; click to go to a message. The active section changes when scrolling. On small screens, use the “Conversation sections” icon in the chat panel for the complete list.
- Work, Media and System groups collapse independently, with state remembered on the device. Select lists use Studio styling in browsers supporting customizable select; other browsers use the native accessible select.

### Model team, media and online
- Choose Model team or Quick analytics in the chat-mode dropdown. A new chat remembers the last explicitly selected mode. Explicit commands to create a picture/video, read text aloud, recognize speech/text, improve or process one suitable file go straight to the relevant local tool without unnecessary language planning. Complex mixed tasks still use pipelines. Chat shows the actual tool and artifact. File existence is checked; generated content accuracy is not guaranteed. If multiple inputs exist or the format is unsuitable, Studio asks for clarification instead of silently taking the first.
- Original attachments are stored in the project or common library. Processing gets the selected original, not its compressed preview. Audio is stored in the shared library. Formats and sizes depend on available engines; limit recordings to 20 MB for transcription.
- In ordinary chat, the common model list can select a local or connected online model. Set up a connection first in Online AI, then use ordinary chat. Each request requires separate confirmation of transfer and possible cost. Only the current text is sent; history, attachments, project files and rules are not sent automatically. A free website account does not itself provide API access or unlimited usage. Unconnected providers are not used. Cancellation preserves the draft. Online media generation is not implemented in this mode.

### Voice and Russian
- Press Microphone in the composer, grant browser permission, record a phrase and stop. Listen or delete it before sending. Choose Russian (default), English or automatic language detection. “Recognize text” inserts transcription into the draft. “Recognize and send” sends the locally recognized text to the chosen model. When recovering an unfinished task after refresh, the result enters the draft without automatic resubmission. Online AI additionally asks for consent to transfer the text.
- The Speech to text page also allows explicit language selection. Multilingual Whisper-small recognizes speech without translating and uses more robust decoding settings; quality depends on recording, noise and accent. Explicitly choosing Russian is best for short Russian phrases.
- Speech retains the original language: Russian uses Silero by default, English uses the installed local Windows voice. In Speech select language and ordinary (natural Silero voice) or fast mode (installed Russian Windows voice, no lengthy neural-model load). The actual voice is identified in the result. No internet or translation is required. Mixed languages and pronunciation depend on the engine.

### Rules, skills and files
- For local models: Projects → Rules and skills. General rules are saved separately. Choose a project in Project skills and save skills. Agent has a direct button; chat has “…” → Rules and files. The server selects suitable Markdown skills and rules for text context within the available context window; these are not new permissions, tools or Dot system rules.
- Create a project and add relevant files; other chats in that project may use its available materials. Link a chat via “Move to project,” then select up to six text files per request in Rules and files. Without explicit selection, Studio chooses relevant material from the project. Other computer folders and unrelated chats are not opened automatically. Binary files are available as attachments or for a compatible tool, not as text. Rules in ChatGPT / Codex are for separate manual exchange with external agents.

### Quick navigation and request actions
- Quickly pressing menu items in sequence switches Studio to the last selected section; pressing the active item does not recreate the screen. Short transitions do not block navigation.
- Next to Copy for a sent request is an arrow. “Edit and resend” transfers text into the draft without destroying the original message. “Delete request and answer” requires confirmation and only deletes the selected pair from the current conversation, not files, computation history or later messages.
- Rounded selection retains the normal letter color in both themes; gentle highlighting does not obscure text.
- Photo to text uses Windows OCR for Russian and English. Mixed-language line merging no longer replaces an entire Russian-English line with English output. Handwritten and blurred recognition remains limited.

## Compact chat and characters — December 24

- **Composer:** the “+” opens upload, PC selection, web sources and deep-analysis parameters. Protection is beside the composer in every chat mode. A microphone is available while no request runs. Typing adds the ordinary send arrow. Collapse hides the composer while preserving draft, files and mode. Stop remains available during an active job. Press “Show composer” to return.
- **Built-in dictation:** the microphone opens recording in place of the composer. The cross cancels without transferring to PC; pause pauses/resumes. The round square button stops dictation and inserts text into the draft without sending; the arrow stops, recognizes and sends. Choose RU/EN/Auto beside the recording. Online AI still requires confirmation of text transfer.
- **Reading:** the common top panel is hidden in chat for more height. Secrets, appearance and server availability are on Home (formerly Overview). Safe mode switches only within chats, not Home or standalone tools. Scrolling history upward shows an arrow back to the latest message; three dots indicate active work or a new answer without forcing a jump. Navigator ticks have a smooth size gradient around the active/hovered section.
- **Context cleanup:** right-click a tick on the right, or use Shift+F10 when keyboard-focused, for actions on the selected request: navigate, copy, place in draft for resubmission, or delete its message pair from the current context. Deletion requires confirmation and does not delete PC files or other requests. Mutating actions are unavailable during a job.
- **Characters:** open System → Characters. Enable and select a character, set name, built-in appearance and size; place beside the edge, in the center, or drag with mouse/touch. Hide it or reset position. Make separate profiles (up to 8), upload custom PNG, JPEG, GIF or WebP for Idle, Thinking, Working, Success, Error and Recording. Each state uses its built-in reaction until a file is uploaded. Preview tests reactions without launching a model. Each animation has a 2 MiB limit, total 20 MiB; unsafe formats are rejected. Settings and approved images are stored on the Studio host, authorization-protected and encrypted on disk. On first entry, a roaming pixel question mark appears instead of a configured character. Images are not sent to external services. A profile changes appearance and reaction, not intelligence, access or model selection.

New user messages show the registered device’s name. With the primary key, Studio displays the local PC or detected platform type; older messages without a source do not have a guessed device.

### Spelling and clean results
- Local Windows dictionaries check Russian and English words in the composer. Typos get wavy underlines. A separate “!” drop on the left of the composer (top left on narrow screens) opens a compact panel without shifting buttons. Right-clicking an underlined word shows that word’s suggestions; select one, ignore it, or explicitly apply the first suggestions to all detected words. Previously detected unchanged typos stay visible while typing. Neither correction nor sending happens automatically. Code, links and many formulas are excluded; up to 6000 characters and 220 distinct words are checked, not full grammar. Drafts are not transferred to external services or saved by this check.
- In team mode, the finished result appears at the top without automatically repeated headings and summaries of internal review. “How it was done” expands the actual route, stages, notes and verification type. Copy and follow-up use the main answer, not the technical trace. Older saved results are displayed more compactly without altering history; the complete trace remains in the queue and saved records.
- Safe poems, fictional stories and creative writing are allowed as artistic requests, rather than facts about the world. A straightforward creative request should not need project files or external sources. Team mode keeps the separate review without duplicated drafts.

## December 25 update: live chat and characters

- Ordinary local chat displays Ollama output as it arrives, not just at completion. New text gently appears; scrolling follows it only near the end. Status appears in the conversation, with real token counts and time under the corresponding answer. Disabled animations update instantly. Model Team and Quick analytics show the draft-stage stream; review and final can refine it. Internal model reasoning is not presented as the final answer.
- When switching sections, reloading or briefly losing connectivity, chat restores the current task by ID. The result is saved exactly once and cancellation stays available. Auto-scroll does not interrupt earlier-message reading. Online providers currently use their ordinary separate response.
- Characters includes built-in designs, imported reactions, and the AI designer. The active character represents Studio’s existing Agent visually, not a separate AI model. It autonomously roams through free areas of Studio along smooth paths, favoring open areas toward the left and top, with gentle changes in size, avoiding obstacles and active controls even while typing. It pauses when the pointer approaches so it is easy to click. If an active control appears underneath, it shrinks or quickly moves into a free area. Dragging finishes at the release point; when dropped on occupied content, it glides out. The ring opens in place; only at the edge of the screen does the companion glide the necessary distance and return along an available path after closing. Dragging defines a preferred position. In full-screen scenes, modal dialogs or crowded layouts it avoids blocking work. Small signs reflect actual activity rather than invented actions.
- Collapsed sidebar groups no longer display clipped letters of selected items; the active section is still highlighted.

## Live agent: chat, voice and camera

Click the character to reveal its annular action menu. On first entry, the question mark offers agent setup, character setup, or the guide. A configured character provides chat, voice call, a call with camera, and settings. Choosing a sector opens the corresponding panel controls without automatically starting microphone or camera. Write a request, attach an image, audio or a small text file, obtain a local tool result and open generated attachments. The Agent button uses the local agent with web access disabled. Ordinary prompts also identify supported media operations. Choose the model, reply voice and speech-recognition language independently, and optionally read answers aloud.

- **Voice:** start the call explicitly and grant microphone access. Local ASR, model response and TTS run in turns, not continuous real-time streaming; you can mute, interrupt spoken output or hang up. The active call may continue when switching tabs/focus or in the background while browser permissions and capture remain active. Closing the side panel or browser stops physical capture and releases devices. An interrupted call can be explicitly resumed within 15 minutes of inactivity, otherwise Studio saves a summary. Microphone starts only after explicit action.
- **Camera and screen:** use separate source buttons and browser permissions. Preview is local; send a snapshot or request current-view analysis explicitly. Observe updates the latest local frame (browser throttling may slow it), never continuously uploads frames. Stopping a source or ending the call releases capture.
- **Privacy:** vision frames are processed locally in memory and not archived as photographs. Voice input/output and ASR intermediate files are bounded temporary data, removed after use or bounded cleanup. Call summaries and encrypted full transcripts are stored separately from raw temporary media; open Full conversation explicitly. A shared-dialogue companion key needs explicit permission and cannot access other devices’ calls or general workspaces, files or PC control.
- **Models:** Gemma 4 E2B has verified vision capability, but on this configuration it requires approximately 9 GiB of free RAM for visual analysis. Automatic selection chooses it only when memory is available; otherwise it selects a verified available vision model such as Qwen 3.5. An explicitly selected unavailable model is not silently substituted. Camera analysis never claims OCR-only output is native vision.
- Install the Chrome extension as described above to use the companion on other websites.

Workspace, Media, and System sidebar sections collapse independently; Media starts collapsed on first use, and explicit choices are remembered in the browser.

## AI character builder

In Characters, open “Create character with AI.” Enter name, shape (including custom), style, two colors, screen size and preferences. Select an installed local text model or a specific already-connected online model in the builder. Online connections retain existing confirmation for external transfer and possible cost: only the new design description is sent, not history or files.

The model designs a transparent 16×16 pixel grid, details, palette marks and separate motion for each of six states. For eight standard shapes (cat, fox, rabbit, robot, slime, ghost, bird, dragon), Studio preserves recognizable outline, eyes and transparent edges even if the model is inaccurate; select a strong model for a custom free-form silhouette. Automatic shape selection is assigned to the model. The Studio engine executes only preapproved movements, with amplitude 1–3 and duration 600–2200 ms, companion size 48–112 px. No generated code, links or provider SVGs are executed. This is generative pixel artwork with parametric animations, not generation of six video clips. Colors, style, size and name can be changed in the preview without rerunning the model; a new shape needs a regenerated design. Test all six reactions before choosing Save new character. Existing profiles are not overwritten; maximum 8; encrypted storage. Custom reaction images can still be uploaded separately; with reduced motion, the AI design remains visible without animation.

### Connecting your own models, devices and keys

- Models → Add local model discovers installed Ollama models and compatible SD 1.5 checkpoints. Confirm compatibility, name and RAM estimate. Ollama can pull by name after confirmation, with progress and cancellation; GGUF is imported through Ollama first. Models are not sent to Git.
- System → Devices: on the host using the primary key, create a separate key for a trusted laptop, phone or tablet. It is issued once, and last access appears after connection. Revocation ends access. Network and HTTPS address are configured separately; Studio does not automatically open ports. On the Studio sign-in screen, Remember sign-in on this device enables a revocable 90-day HttpOnly Secure SameSite=Strict browser session. The server stores a session hash; the original key is not stored in local browser storage. Clear the checkbox for session-only mode, and use Sign out to revoke the session after work. PC control remains a separate credential and is not remembered long-term. Do not remember sign-in on a shared device.
- Online AI → API connection: choose a provider, enter your own key and connect. The key is not stored on Studio disk or in the browser; reconnect after the session ends.
- Initial local-access keys are created automatically at startup. Copy the primary key via the launcher or use the protected panel on the host itself.

### Command line for local assistants

On the computer running Studio, open PowerShell and change to the project folder. The standard script `scripts/cli/Invoke-LocalAI.ps1` gets its key from the protected local directory; do not enter or include it manually. For example:

```powershell
.\scripts\cli\Invoke-LocalAI.ps1 -Task plan -Intent code -Prompt "Write a Python function that adds two integers"
.\scripts\cli\Invoke-LocalAI.ps1 -Task chat -Model "qwen2.5-coder:1.5b" -Prompt "Hello" -Wait
```

If built-in Windows PowerShell 5.1 reports script execution disabled, use the same process-scope `RemoteSigned` policy as the standard launcher for an already reviewed local file:

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\cli\Invoke-LocalAI.ps1 -Task plan -Intent code -Prompt "Write a Python function"
```

There is no need to change global script execution policy; if an administrative restriction exists or the file comes from an unverified source, do not disable protection. `-Task plan` only selects a model; `-Wait` waits for the actual job completion.

On token limits in ordinary local chat, Studio automatically continues the same answer without resending the original request, in up to four parts and 270 seconds total, with a shared Stop action and loop protection. If the budget is exhausted or the answer is interrupted, the visible portion is saved. Continue answer prepares text; if a draft already exists it offers to append with explicit confirmation. Online AI does not automatically continue without consent. Previous online chat context is not automatically resent; add any necessary excerpt manually.


### Project library and uploading
Choose Create to make a workspace folder or Link to register an existing permitted folder without copying it. Right-click, Shift+F10 or long-press opens project actions. Removing from the library preserves the folder; linking it again restores the project. Removing from the computer requires owner confirmation and moves the registered workspace and its local data to the Windows Recycle Bin; the separate encrypted shared chat-history index is retained. Links, system objects and paths outside Projects/Workspaces cannot be deleted through Studio.

Upload folder contents copies supported files into the selected destination, preserving relative paths and skipping duplicates rather than overwriting them. Empty folders can be created separately. The project root is the workspace's Project folder (or the linked folder itself for a legacy project). Select a subfolder in the tree to upload into it. Semantic search is available beneath the working context and in Chat & Code; it searches authorized text files of one selected project locally and never changes files.

Click a folder name to select it as the destination and open it; its arrow independently expands or collapses children. Breadcrumbs and the Root button navigate back. A newly created folder becomes the destination. Select files and folders is a separate operation mode, not the model-context priority selection. Download selected objects as a ZIP preserving relative paths. Recycle requires owner confirmation and validated paths; hidden, unsupported, linked or changed objects are rejected. Only the file index and view state are cached in browser memory and refreshed in the background; file contents and shared history are not cached by this feature.

Project sections are virtual groups: choose an existing section or the last New section option, enter a name and save. No section clears grouping without moving any project folder. Sections and project chats expand independently in Chat & Code, and their expand/collapse preference is remembered. Searching by section name finds its projects and chats.
The PC resources panel can be expanded or collapsed on any Studio page; the browser remembers the choice across pages. When collapsed, only a compact model and queue summary remains. It temporarily hides while typing with a mobile keyboard.

## Persistent agent conversation

Agent has project context, model, live work status and collapsible PC resources on the left, and the same conversation UI as Chat & Code on the right, with formatted messages, semantic search, message navigation, media markers, spelling and a collapsible composer. Its conversation is encrypted separately from ordinary chat history. Say “Open project Mathematics” or “Without a project” to switch context. Memory and archived conversations open in a separate dialog without replacing resources. Image files are attached only as snapshots; small text files are inserted into the draft without silent truncation. Conversation context and generation are constrained by local hardware.

A single click on the ring's conversation sector opens a compact chat beside the companion; a double click or Expand opens the full tab. Memory settings open in the full workspace. Standalone task retains the previous tool-enabled tasks and history.

Call from the composer or companion ring. A pause in speech triggers local transcription and automatically sends the turn; microphone capture pauses during generation and speech playback. The red control ends the call and the mic can be muted. Camera and screen require explicit permission through their buttons; a selected source sends a snapshot on a spoken request to look or an explicit snapshot action, not a continuous stream. Leaving the page or ending a call releases devices. The character's voice is configured per character using supported local voices. Response speed depends on local transcription, generation and synthesis.
## Character workshop

Select an existing profile, choose a visual avatar from the gallery and inspect its reactions in the preview. The Character voice button opens a separate dialog for supported local voices; each character has independent saved settings.

Create with AI combines ready-made animations and an external technical prompt with Studio creation. Describe the desired character and copy the prompt or choose actual files for the six states `idle`, `thinking`, `working`, `success`, `error`, `recording`. Supported image formats are PNG/APNG, GIF, WebP and JPEG, with a 2 MiB limit per asset, dimensions up to 1024×1024, up to 120 frames, and 48 Mi decoded pixel bound. A single `.studio-persona-package.json` has `format: "studio-persona-package-v1"`, `name`, `size` (48–112 CSS px on screen), and `assets` containing the six exact base64-encoded binary images. The workshop previews locally, checks the package and creates the profile atomically. Invalid packages cannot overwrite or partially create profiles.

Create in Studio uses the existing local text-model generator for a 16×16 pixel design and six bounded procedural motions, with preview and explicit saving. It does not claim to generate six GIFs from a text model or contact external providers automatically.
The default external prompt now requests one complete `character.studio-persona-design.json` (`format: "studio-persona-design-v1"`), with `name`, `size`, and a full `design` (16×16 character grid, two HEX colors, style, shape and six bounded motion definitions). Importing it previews every motion and saves the ready character without running a model. This is declarative data, not executable JavaScript or HTML. The alternate image package with six real binary animations remains available for custom frame-by-frame artwork.
The call provides quiet short tones for ringing, connection, hang-up and microphone state changes; recognition pauses during the tones. If automatic detection misses quiet speech, use the manual record/finish control. WebM/Opus recordings use a compatible upload format and temporary audio is removed after local transcription.

## Custom voices: local voice matching

Studio supports user voice profiles using **Chatterbox Multilingual ONNX (CPU)** for Russian and English. This is zero-shot speech synthesis conditioned on a short voice sample: no additional training or modification of model weights is required. The profile stores a sample, not a newly trained model. Speed depends on CPU, text length and system load; the first request can take longer than ordinary speech synthesis.

### Install the optional engine

On the host with an existing Studio installation, open PowerShell 7 at the project root and run:

```powershell
pwsh -NoProfile -File ./scripts/install/Install-VoiceCloning.ps1
```

The installer downloads a pinned source revision and model assets, verifies SHA-256 and file sizes (approximately 1.26 GB of weights, plus installation space). Internet access is needed for the initial download; sample processing and synthesis run locally afterward. To check already downloaded source and weights without downloading, run:

```powershell
pwsh -NoProfile -File ./scripts/install/Install-VoiceCloning.ps1 -VerifyOnly
```

The models reside in `local-ai/models/speech-synthesis/chatterbox/`; engine components reside in `local-ai/tools/chatterbox/`. Inference uses compatible components of the existing Studio installation. If the engine is absent or unavailable, Studio reports this explicitly; file verification alone is not proof of working dependencies. Do not disable Windows security or signature checks to install it.

### Create your own voice

1. Open **Characters → Character voice → Custom voices** (Russian UI: «Персонажи → Голос персонажа → Свои голоса»). Create a voice profile with a recognizable name; gender is optional.
2. Choose a WAV, OGG, MP3, M4A, FLAC, WebM or AAC audio file. Maximum 15 MB, duration 3–180 seconds. Prefer 5–20 seconds of clean speech from one person, with no music, background noise, other speakers or strong echo. Use your own voice or a recording of someone who explicitly consented to synthesis of their voice.
3. Confirm that you have consent from the owner of the voice and save the profile. Studio validates the recording locally and selects the most suitable contiguous segment of up to 12 seconds.
4. Select the new profile and listen to both sample phrases for the desired language. Check Russian and English separately by selecting each response language. A failed preview must not be presented as a sample of another voice: fix the reference or engine installation instead.
5. Save the character voice. This profile will be used for spoken responses by the selected character in Russian or English when the engine is available; other characters can have their own settings.

To preview an arbitrary phrase, open Characters → Character voice → Custom voices, select the profile and sample language button, enter up to 1500 characters, then synthesize. For ordinary custom speech, open **Media → Speech**, choose the custom voice profile and language, and enter up to 3600 characters. WAV output is size-limited and generation may take time; split long text into shorter requests.

CLI on the host (replace the example with the name or ID of your existing profile):

```powershell
pwsh -NoProfile -File ./scripts/cli/Invoke-LocalAI.ps1 -Task voice-profiles
pwsh -NoProfile -File ./scripts/cli/Invoke-LocalAI.ps1 -Task speech -VoiceProfile '<profile-name-or-ID>' -SpeechLanguage en -Prompt 'A sample phrase.' -Wait
```

### Data, withdrawal of consent and deletion

The original audio file and selected reference segment are encrypted in `data/custom-voices/`. They are never sent to an external model or committed to Git, along with weights, keys and local tools. Do not publish recordings, encryption keys or runtime data. The synthesized voice resembles the reference but is not guaranteed to reproduce timbre and intonation exactly and does not establish identity.

To delete a voice or withdraw consent, delete its profile in Custom voices. Studio removes the encrypted original and reference. If that voice is selected by a character, the selected voice becomes unavailable until another voice is chosen; Studio does not silently substitute another voice. Separate backups are controlled by the installation owner.

## Automatic routing and model storage

See [model categories and setup](MODEL-LAYOUT.en.md). Automatic mode selects a compatible model by task and complexity; manual choices remain manual. Short calls use Base with Small fallback. Call summaries contain key points; a full encrypted transcript is opened only through an explicit action.

The agent message Actions menu supports jumping to the request/reply, copying, editing into a new request and removing one message or the pair from active context. Removed messages stay in encrypted history and can be restored in Memory & settings. No host files are deleted. The full call transcript opens only on an explicit action.

## Browser companion and planner

See [Chrome and desktop installation](BROWSER-COMPANION.en.md). Scheduled tasks, notes, calendar and run history have a dedicated local page. The Date from text action preserves the original fragment as a note and creates a calendar event only for one real explicit ISO or DD.MM.YYYY date; optional time requires an unambiguous timezone. Date-only entries are all-day. Ambiguous or invalid dates do not create an event.

An unambiguous farewell ends a call. Interrupt reply or Esc stops speech playback; selected screen sharing remains active across application focus changes. Observation updates a local in-memory frame roughly every two seconds, subject to browser throttling; no continuous automatic model upload. On-demand analysis and explicit browser sensor permission remain required. Summary progress is shown in the message log, with Full conversation opening the encrypted transcript only on click.

### Character rules

Open Rules in the character studio. The base system instructions follow the current profile name and are applied automatically in agent dialogue, calls, tasks and companion requests. Each profile may store up to 800 characters of additional preferences independently. Renaming updates the base rules without editing them manually. Scoped companion requests receive base rules and name only, not private individual additions. Rules do not broaden permissions or replace general/project rules.
