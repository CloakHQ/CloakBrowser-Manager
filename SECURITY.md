# Security Policy

## Supported Versions

We support only the latest CloakBrowser Manager release.
Please confirm the issue on it before reporting. On an older version, the fix is to upgrade.

| Version | Supported |
| ------- | --------- |
| Latest release (Docker image, Windows and macOS apps, this repository) | :white_check_mark: |
| Older releases | :x: |

## Reporting a Vulnerability

Please email **support@cloakbrowser.dev** with "Security" in the subject.
Do not open a public GitHub issue for security problems.

Please include:
- What the issue is and what an attacker could do with it
- The shortest code or steps that reproduce it
- A proof of concept, if you have one
- The Manager version you tested, and whether `AUTH_TOKEN` was set

We reply within 3 business days.
We don't run a paid bug bounty program.

Please keep the issue private until a fix is released.
Once it ships, we credit you in the README [Contributors](README.md#contributors) list under the name or handle you choose, or not at all if you prefer.

When a confirmed issue puts users at risk in a normal setup, we also publish a GitHub Security Advisory and request a CVE, crediting you there too.
Reports about intended behavior, or anything listed as out of scope below, don't get an advisory or a CVE.

## How the Manager Is Meant to Run

The Manager is an internal tool for one operator.
Anyone who can reach it controls your browsers, so run it on localhost, or reach it through an SSH tunnel or VPN.
Never expose it to the internet. `AUTH_TOKEN` is an extra layer, not a reason to make it public.

## Scope

In scope:
- The Manager web UI and API
- Getting past `AUTH_TOKEN` when it is set
- Reading or writing files on the host outside the Manager's own data
- The `cloakhq/cloakbrowser-manager` Docker image and the Windows and macOS apps

Out of scope:
- Anything a client that can reach a Manager without `AUTH_TOKEN` can already do through its normal features. Without a token, the Manager trusts everyone who can reach it, by design.
- Attacks that need local access to the host, such as reading the process list, environment variables or files on disk.
- Bugs in the CloakBrowser browser or wrappers. Report those under the [CloakBrowser security policy](https://github.com/CloakHQ/CloakBrowser/security/policy).
