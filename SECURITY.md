# Security

Please report security problems privately: open the repository's **Security** tab on GitHub and choose **Report a vulnerability**. Do not open a public issue.

Say what an attacker could do and how to reproduce it. Only the latest version on `main` gets fixes.

## Known behaviour

These are not vulnerabilities:

- With `vite --host`, anyone on your network who opens the preview can make web requests through your computer. Without `--host`, only your own computer can reach it.
- A hosted preview contains the whole app, including `src/pkjs/` and any key in it.
