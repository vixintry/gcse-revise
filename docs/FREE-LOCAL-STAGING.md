# Free local staging (no hosted project or plan upgrade)
Run only on a disposable local Docker/Supabase CLI stack; never link this working copy to any real project, and never use live credentials. Follow https://supabase.com/docs/guides/local-development/cli/getting-started to install CLI/Docker. Use a fresh temporary checkout of the review branch.

1. Check `supabase --version`, `supabase init --help`, `supabase start --help` and `supabase status --help`. In the disposable checkout run `supabase init` if a local configuration is absent; then `supabase start`. Check that all repository migrations are recognised and applied. If the CLI cannot parse the existing short migration names, copy the SQL files in numerical order into a fresh disposable project with timestamped names; do not rename the live project migrations. Do not run `supabase link` or any remote reset.
2. Obtain the LOCAL anon and LOCAL service-role keys from `supabase status -o env`. Set them only in your local shell as RETAIN_LOCAL_ANON_KEY and RETAIN_LOCAL_SERVICE_ROLE_KEY. Do not print or commit them. The script refuses non-loopback URLs.
3. Run `node scripts/test-local-supabase.mjs`. It creates synthetic local accounts, tests actual Auth and REST, isolation, export, redaction and deletion, then cleans up those accounts. It does not enable public signup or change any hosted resources.
4. Run `supabase stop` for the disposable project. A passing run is still not a hosted SMTP, recovery, backup, JWT lifetime or deployment audit.

## Automated verification

The [disposable integration workflow](../.github/workflows/local-supabase-integration.yml) uses a pinned CLI and a temporary project. It copies the SQL files in order, configures local Mailpit and runs [the harness](../scripts/test-local-supabase.mjs). For manual recovery tests match the workflow's email template and local service settings. Do not log passwords, codes or tokens.

The workflow runs on changes to its own file or harness, or by manual dispatch. A migration-only change does not trigger it automatically. [Run 50128913093](https://github.com/vixintry/gcse-revise/actions/runs/50128913093) passed the disposable Auth/REST and recovery job. Check the matching run when the harness or schema changes. Hosted SMTP and production settings still require separate verification.
