# Security

- Bind Studio and local engines to loopback by default. Use a private HTTPS network for remote clients; never expose raw engine ports publicly.
- Local keys, encryption keys, device registrations, credentials, user files and models belong under ignored runtime directories. Never add them to commits or upload logs with secrets.
- Protect the host account and its filesystem. Do not copy the master key into a document or send it over an untrusted connection.
- Device access grants access to the shared Studio workspace, not a separate user account.
- Provider credentials are configured separately by each user. External API calls and web requests can transmit data; review the requested operation.
- Report security issues privately to the repository maintainer; do not include secret values or personal data in public issues.
