# Optional local configuration

Start with [a clean local checkout](../README.md#run-locally). With no environment file, library, scheduling, manual imports and planning work on the device. A loaded page can use local records offline. Retain does not install a service worker for offline startup.

## Storage and sync

- IndexedDB is scoped to the browser profile and origin. `localhost:3000`, `localhost:3001` and the hosted site have separate local stores. Branches on the same origin share one. Use a fresh profile for test data. Check the account and sync badge before importing anything.
- A fresh profile on a new origin may look empty. Check the URL, browser profile, configured project and first sync before attempting a restore. Use `/backup` for a local snapshot. Keep backups private. Restore requires an empty destination. Plan options → Import plan can replace a plan and its progress across synced devices.
- For isolated Supabase work, follow [disposable staging](FREE-LOCAL-STAGING.md). The [migration directory](../supabase/migrations) is the source for schema files. Numbering skips 0004. Branch differences and deployed migration status are separate questions.
- For a configured test project the browser expects `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Only a public key belongs there. Use [.env.example](../.env.example) as a reference. Preserve existing files, keep local values private and restart after configuration changes.
- Writes mark records dirty. The sync engine uploads local changes and merges remote ones. Card text and schedule have separate timestamps. Ratings are events, and undo uses deletion markers. If two devices study the same card offline, both attempts may survive while the later schedule wins. Inspect `src/lib/sync/merge.ts` and `src/lib/clock.ts` before changing conflict rules.
- Local sync uses persistent browser credentials. Hosted mode on the review branch uses tab-scoped credentials and shared logout invalidation. Sign-out does not wipe IndexedDB. Use separate browser profiles on shared computers. Clearing device data can lose unsynced changes.

## Optional integrations

Use synthetic material for tests. Never include private notes, responses or credentials in Git. The [beta guide](PUBLIC-BETA.md) covers hosted restrictions.

| Capability | Configuration and behaviour |
| --- | --- |
| AI generation and tutoring | Server-side `OPENAI_API_KEY`, `OPENAI_MODEL` and `OPENAI_BASE_URL` for a compatible provider. Generation checks source quotes and can run a second verification pass. Review the proposed cards before saving. AI feedback does not grade scheduled cards. |
| Oak lessons | Server-side `OAK_API_KEY`. The deck importer supports keyword cards and lesson notes for generation. Preserve source credit and licence information. |
| Request controls | See `src/lib/ai/auth.ts`, `src/lib/ai/http.ts` and `src/lib/ai/public-quota.ts`. Local limits use process memory. Hosted requests require authentication and the hosted integration gate with shared quota checks. Keep hosted integrations disabled pending review. |

The [environment template](../.env.example) lists variable names. Keep local-only servers private. Never place privileged keys in client variables. CI uses synthetic settings in [the beta workflow](../.github/workflows/public-beta-checks.yml).
