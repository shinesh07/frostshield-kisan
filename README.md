# FrostShield Kisan

A Winter Hacks pilot for potato growers in Ludhiana, Punjab. The planned experience combines a 48-hour weather outlook, official bulletins, speech in English, Hindi and Telugu, and opt-in email.

**Repository status** — scaffolding and API contract only. There is no running service, deployment, or live agricultural guidance. All [sample responses](contracts/examples) are fictional.

## Start on your branch

Use your own GitHub account with write access. Clone once and switch to your assigned branch. The following example is for Member 3.

```sh
git clone https://github.com/shinesh07/frostshield-kisan.git
cd frostshield-kisan
git switch farmer-ui
git pull --ff-only
```

| Owner | Start here | Later branches | Files owned |
| --- | --- | --- | --- |
| Member 1 · @shinesh07 | `weather-api` | `contract`, `integration` | contracts, infra, backend/api, weather, jobs, shared, tests/backend |
| Member 2 | `advisory-rules` | `voice-email` | content, backend/advisories, speech, notifications, tests/advisories |
| Member 3 | `farmer-ui` | `app-integration`, `demo-docs` | frontend, tests/e2e, docs, README |

All branches start with the same baseline. Empty directories use .gitkeep placeholders. Remove a placeholder when adding the first real file in that directory.

## Parallel work

1. Read the [API agreement](contracts/README.md) and [OpenAPI definition](contracts/openapi.yaml). Use the checked-in JSON examples without waiting for AWS access.
2. Member 1 owns weather, caching, endpoint integration and scheduling. Member 2 owns bulletin checks, reviewed language content, voice and SNS formatting. Member 3 owns the phone experience, integration tests and submission materials.
3. Open draft pull requests against `main`. Include the behaviour, tests and redacted evidence. Member 3 reviews Member 1, Member 1 reviews Member 2, and Member 2 reviews Member 3. Both consumers review changes to the contract.
4. Merge weather, advisory rules and UI independently. Merge voice and email next, connect them in `integration`, then connect the frontend in `app-integration`. Keep shared changes on main through reviewed PRs. These are team conventions, not enforced branch rules.
5. Before starting a later branch, switch to it, run `git fetch origin` and `git merge --ff-only origin/main` if still untouched. If your branch already contains work, merge origin/main normally, resolve with the file owner and retest. Never force-push a teammate’s work.
6. Test one main commit together. Check a provider outage, expired bulletin, unsupported selection, language change, duplicate alert, opt-out and test email receipt. Capture the exact revision for the demo.

## Boundaries

- Keep credentials, recipient data and recordings out of Git. See [.env.example](.env.example) for proposed configuration names. Frontend variables are public.
- Keep simulated data isolated from live data. No public request may send a test email. An unvalidated watch remains simulation-only.
- Follow the [Winter Hacks rules](https://www.wemakedevs.org/aws/winter/rules). Credit sources, disclose AI coding tools including Codex in the writeup, and show working AWS services in the recorded demo.
