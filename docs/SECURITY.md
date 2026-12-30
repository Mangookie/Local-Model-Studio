# Security

[Русский](SECURITY.ru.md) | English

- Bind Studio and local engines to loopback by default. Use a private HTTPS network for remote clients; never expose raw engine ports publicly.
- Local keys, encryption keys, device registrations, credentials, user files and models belong under ignored runtime directories. Never add them to commits or upload logs with secrets.
- Protect the host account and its filesystem. Do not copy the master key into a document or send it over an untrusted connection.
- Device access grants access to the shared Studio workspace, not a separate user account.
- Provider credentials are configured separately by each user. External API calls and web requests can transmit data; review the requested operation.
- Report security issues privately to the repository maintainer; do not include secret values or personal data in public issues.

## Chat storage integrity and recovery

- The encrypted history index is written to a unique temporary file, flushed, checked, and atomically replaced. One authenticated encrypted prior revision is retained in `data/chat-history.previous.enc`; on first initialization the backup holds the initial revision. It can therefore retain recently deleted text until a subsequent save. Do not share either index or its encryption key.
- An absent or damaged initialized index must not be interpreted as an empty chat list. Recovery is deliberately manual: stop Studio, preserve the damaged index, verify the backup with the original key in an isolated copy, then restore only with explicit approval. Never regenerate the encryption key as a recovery step.
- The per-chat record contains SHA-256 digests of attachments. An unchanged history still checks file identity, length and timestamps; on a change the authenticated digest is compared. Missing or altered attachments are reported without replacing the original bytes or trusting a new digest. Existing archives acquire digests when revalidated. This detects accidental corruption but does not protect against a malicious administrator who has the encryption key.
- The local backup is not protection against drive loss. Keep an independent protected backup of runtime data and project workspaces, including the corresponding encryption keys, if needed for disaster recovery; never commit these to Git.

## Local installation and public documentation

- The local-ai runtime directories (models, tools and install-cache; only reviewed text definitions in local-ai/config are versioned), data, Projects, logs, file exchange, scripts/local and docs/local must remain outside Git. Public docs contain only installation, application usage, design, and security guidance.
- Before publishing, review all staged paths and scan relevant sources for credentials and personal information. Ignore rules are a defense against accidental staging, not a way to remove already committed secrets.

- Language choice does not change access rights or rename, move or delete existing user files. The language setting is local runtime data, not public repository content.

## User voice profiles

- Synthesize only your own voice or a voice for which the person explicitly consented. Do not impersonate others, deceive recipients or use synthesized samples as identity verification. Voice resemblance is not authentication.
- Recordings are submitted via the authorized interface and processed on the host. The original file and selected reference of up to 12 seconds are encrypted in `data/custom-voices/`. Local Chatterbox engine and model assets use pinned revisions and SHA-256 verification; user recordings are not sent to model providers.
- Never commit recordings, profile data, encryption keys, weights or local engines to Git, logs or public artifacts. Do not disable Windows Smart App Control, Defender or other system protections for installation.
- Deleting a voice profile removes its encrypted recordings and makes the selected voice unavailable to characters without automatic substitution. The owner manages independent backups separately. Encryption cannot protect against a host administrator with access to the key.

## Browser sessions and companion 0.1.9

- Optional remembered Studio login uses a revocable, 90-day HttpOnly Secure SameSite=Strict browser session; the host retains only a session hash bound to the authenticated principal and browser capability. Logout revokes it. Session-only mode is available. Workspace device revocation invalidates its sessions. Existing CLI bearer authorization remains separate.
- A companion key belongs to the current browser and is restricted by default. Allow shared agent is an explicit opt-in for that key, with confirmation; disable it without rotating the key. Legacy keys and other devices are not automatically elevated. The scoped API does not expose general project files, workspace access, PC control or other devices’ calls. Studio owner and PC control credentials are never extension credentials. PC control remains a separate memory-only credential and is not retained by remembered login.
- When chosen, the extension remembers only its scoped key using AES-GCM with a non-extractable CryptoKey in IndexedDB of the current Chrome profile; session-only mode is available. The issued key in Studio is also stored locally encrypted. Secrets are not included in the distributable archive, public docs or logs. Encryption does not protect a compromised or unlocked browser/host.
- User-selected text/screenshots require preview and explicit submission. The microphone activates only after an explicit call start and Chrome permission. A separate extension-origin offscreen context owns the call, not the side panel. Switching tabs or focus, closing the dialogue or closing the side panel does not end an explicitly started call while Chrome permits capture and the extension remains active. Mute, interrupt speech and hang up are available. Closing Chrome or disabling the extension stops capture and releases devices; an interrupted conversation can be explicitly resumed within 15 minutes of inactivity, otherwise a summary is generated. Capture never resumes automatically. On the first microphone or camera request, a visible extension permission-setup page opens. The browser permission belongs to the extension origin, not each website; a retained grant does not need to be requested on every site. If denied, capture does not start; permissions can be changed in Chrome. Screen sharing uses optional desktopCapture: Chrome asks for access at first use, and on every sharing start the user selects a window, tab or screen in Chrome’s chooser. Code cannot select a source on the user’s behalf. Frames are submitted on request only. Call/Hang up, Camera and Screen are controlled through the avatar’s circular sectors; status badges and the timer reflect the actual call and active sources. Calling does not open the side panel. Memory opens a separate compact settings popup; the panel remains dialogue-only. Choosing a sector is not itself permission to capture. On protected chrome://newtab the pinned extension menu and Open Studio are available without injecting into, reading or replacing the system page.
- Private call audio and ASR intermediate files are bounded temporary data; transient input/output is removed after use or bounded cleanup, rather than exported to shared job history. Pending extension intents have a bounded lifetime and are wiped when consumed, expired or disconnected. Shared dialogue and call summaries/transcripts are managed through Studio, with call scope tied to the correct device. Review backup/retention policy and operator access before sharing sensitive material.

- 0.1.9 hardens call lifecycle: one-use, generation-bound commands are accepted only from the registered offscreen host. Expired heartbeats, disconnects, and reconfiguration fail closed; a late permission or screen chooser callback cannot restart capture. No additional permissions are requested.
