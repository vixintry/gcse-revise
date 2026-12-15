import { loadAuthConfig } from '@/lib/ai/auth';
import { createGuard } from '@/lib/ai/http';
import { createOakClient, loadOakConfig } from '@/lib/oak/client';
import { createOakHandler, createOakService } from '@/lib/oak/handler';

export const runtime = 'nodejs';

// Same login requirement as the AI routes (Oak's terms say the key must not sit behind a public, open endpoint),
// with higher per-user limits because browsing units and lessons makes several small requests.
const guard = createGuard({ ...loadAuthConfig(), perMinute: 60, perDay: 2000 });
const handler = createOakHandler(guard, createOakService(createOakClient(loadOakConfig())));

export const POST = (req: Request) => handler(req);
