# Security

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
