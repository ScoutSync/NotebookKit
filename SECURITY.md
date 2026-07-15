# Security Policy

Report security issues privately to maintainers. Do not open public issues for exploitable vulnerabilities.

## Scope

- plugin permission bypass
- adapter auth/session leaks
- output sanitization weaknesses
- dependency vulnerabilities

## Recommended Local Checks

```bash
pnpm security:check
```

This runs dependency audit and targeted output-sanitization regression checks.
