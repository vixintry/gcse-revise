import { describe, expect, it, vi } from 'vitest';
import { OakError } from '@/lib/oak/errors';
import { createOakClient, loadOakConfig, type OakConfig, type OakDeps } from '@/lib/oak/client';
import { createOakHandler, createOakService } from '@/lib/oak/handler';
import { attributionFor, isSlug, keywordCards, lessonNotes, normaliseLesson, normaliseSubjects, normaliseUnit, normaliseUnits } from '@/lib/oak/normalise';

// ---- shapes copied from Oak's real responses ----
const board = (title: string) => ({ title, slug: title.toLowerCase() });
const unitsRaw = [{ yearSlug: 'year-10', yearTitle: 'Year 10', units: [
  { unitSlug: 'energy-of-moving-particles', unitTitle: 'Energy of moving particles', examBoards: [board('OCR'), board('AQA'), board('Edexcel')] },
  { unitSlug: 'rate-of-reaction', unitTitle: 'Rate of reaction', examBoards: [board('OCR'), board('Edexcel'), board('AQA')] },
] }];
const unitRaw = {
  unitSlug: 'rate-of-reaction', unitTitle: 'Rate of reaction', yearSlug: 'year-10', year: 10, subjectSlug: 'chemistry',
  description: 'This unit explores factors influencing reaction rates, including temperature, concentration, surface area, and catalysts.',
  unitLessons: [
    { lessonSlug: 'collision-theory', lessonTitle: 'Collision theory', lessonOrder: 4, state: 'published' },
    { lessonSlug: 'the-rate-of-a-chemical-reaction-including-graphs', lessonTitle: 'The rate of a chemical reaction: including graphs', lessonOrder: 1, state: 'published' },
    { lessonSlug: 'appropriate-equipment-for-measuring-the-rate-of-a-reaction', lessonTitle: 'Appropriate equipment for measuring the rate of a reaction', lessonOrder: 3, state: 'published' },
    { lessonSlug: 'unfinished-lesson', lessonTitle: 'Unfinished', lessonOrder: 2, state: 'new' },
    { lessonSlug: 'collision-theory', lessonTitle: 'Collision theory', lessonOrder: 4, state: 'published' },
  ],
};
const lessonRaw = {
  lessonTitle: 'Aerobic cellular respiration in humans and other organisms',
  canonicalUrl: 'https://www.thenational.academy/teachers/lessons/aerobic-cellular-respiration-in-humans-and-other-organisms',
  oakUrl: 'https://www.thenational.academy/teachers/lessons/aerobic-cellular-respiration-in-humans-and-other-organisms',
  units: [
    { unitSlug: 'aerobic-and-anaerobic-cellular-respiration', unitTitle: 'Aerobic and anaerobic cellular respiration', programmeFactors: { examBoard: board('AQA'), tier: { slug: 'foundation', title: 'Foundation' } } },
    { unitSlug: 'aerobic-and-anaerobic-cellular-respiration', unitTitle: 'Aerobic and anaerobic cellular respiration', programmeFactors: { examBoard: board('AQA'), tier: { slug: 'higher', title: 'Higher' } } },
    { unitSlug: 'aerobic-and-anaerobic-cellular-respiration', unitTitle: 'Aerobic and anaerobic cellular respiration', programmeFactors: { examBoard: board('Edexcel'), tier: { slug: 'foundation', title: 'Foundation' } } },
  ],
  subjectSlug: 'biology', subjectTitle: 'Biology', keyStageSlug: 'ks4', keyStageTitle: 'Key Stage 4',
  lessonKeywords: [
    { keyword: 'cellular respiration', description: 'an exothermic chemical process that transfers energy for life processes, using glucose as a fuel' },
    { keyword: 'exothermic', description: 'a chemical process that transfers energy to its surroundings' },
    { keyword: 'aerobic', description: 'a process that requires oxygen' },
    { keyword: 'mitochondria', description: 'sub-cellular structures involved in aerobic cellular respiration' },
  ],
  keyLearningPoints: [
    { keyLearningPoint: 'Cellular respiration happens continuously in all living organisms to transfer the energy needed for life processes.' },
    { keyLearningPoint: 'Aerobic cellular respiration takes place in the mitochondria of eukaryotic cells.' },
  ],
  misconceptionsAndCommonMistakes: [{ misconception: 'Students frequently write in exams that respiration "creates" energy.', response: 'This lesson contains checks and practice tasks that address this misconception.' }],
  pupilLessonOutcome: 'I can describe the reactants and products of aerobic cellular respiration, and explain where, why and when it takes place.',
  teacherTips: [{ teacherTip: 'Script explanations carefully for this lesson.' }],
  contentGuidance: null, supervisionLevel: null, downloadsAvailable: false,
};

describe('reshaping Oak responses', () => {
  it('subjects: titles are made readable, junk is dropped, a wrong shape is an error', () => {
    expect(normaliseSubjects(['maths', 'rshe-pshe', 'design-technology', '../etc', 'Bad Slug'])).toEqual([
      { slug: 'maths', title: 'Maths' }, { slug: 'rshe-pshe', title: 'RSHE / PSHE' }, { slug: 'design-technology', title: 'Design technology' },
    ]);
    expect(() => normaliseSubjects({ not: 'a list' })).toThrow(OakError);
  });

  it('units: flattened from the year groups, with each unit\'s exam boards', () => {
    const u = normaliseUnits(unitsRaw);
    expect(u.map((x) => x.slug)).toEqual(['energy-of-moving-particles', 'rate-of-reaction']);
    expect(u[1]).toMatchObject({ title: 'Rate of reaction', year: 'Year 10' });
    expect(u[1].boards.map((b) => b.title)).toEqual(['AQA', 'Edexcel', 'OCR']);
  });

  it('units: a unit repeated across years is merged, missing exam boards are tolerated, bad slugs are skipped', () => {
    const u = normaliseUnits([
      { yearTitle: 'Year 10', units: [{ unitSlug: 'a-unit', unitTitle: 'A', examBoards: [board('AQA')] }, { unitSlug: 'BAD SLUG', unitTitle: 'x' }] },
      { yearTitle: 'Year 11', units: [{ unitSlug: 'a-unit', unitTitle: 'A', examBoards: [board('OCR')] }, { unitSlug: 'no-boards', unitTitle: 'N', examBoards: null }] },
    ]);
    expect(u).toHaveLength(2);
    expect(u[0].boards.map((b) => b.slug)).toEqual(['aqa', 'ocr']);
    expect(u[1].boards).toEqual([]);
    expect(() => normaliseUnits('nonsense')).toThrow(/unexpected format/);
  });

  it('a unit: lessons in teaching order, unpublished ones and repeats dropped', () => {
    const u = normaliseUnit(unitRaw);
    expect(u.title).toBe('Rate of reaction');
    expect(u.lessons.map((l) => l.slug)).toEqual(['the-rate-of-a-chemical-reaction-including-graphs', 'appropriate-equipment-for-measuring-the-rate-of-a-reaction', 'collision-theory']);
    expect(u.description).toMatch(/reaction rates/);
  });

  it('a lesson: keywords, learning points, mistakes, outcome and the exam boards it covers', () => {
    const l = normaliseLesson(lessonRaw, 'aerobic-cellular-respiration-in-humans-and-other-organisms');
    expect(l.title).toBe('Aerobic cellular respiration in humans and other organisms');
    expect(l.keywords).toHaveLength(4);
    expect(l.learningPoints[1]).toMatch(/mitochondria/);
    expect(l.misconceptions).toEqual(['Students frequently write in exams that respiration "creates" energy.']);
    expect(l.outcome).toMatch(/^I can describe/);
    expect(l.boards.map((b) => b.slug)).toEqual(['aqa', 'edexcel']);
    expect(l.url).toBe(lessonRaw.canonicalUrl);
  });

  it('a lesson with almost nothing in it still works, and gets a sensible link', () => {
    const l = normaliseLesson({ lessonTitle: 'Bare lesson', lessonKeywords: null, keyLearningPoints: null, canonicalUrl: 'http://evil.example/x' }, 'bare-lesson');
    expect(l).toMatchObject({ keywords: [], learningPoints: [], misconceptions: [], outcome: '', boards: [] });
    expect(l.url).toBe('https://www.thenational.academy/teachers/lessons/bare-lesson'); // a foreign link is never trusted
    expect(() => normaliseLesson({ nothing: true }, 'x')).toThrow(OakError);
  });

  it('slug check blocks anything that could change the request path', () => {
    for (const bad of ['', '../x', 'a/b', 'A-B', 'a b', 'a?b=1', '-lead', 'x'.repeat(121), 42, null]) expect(isSlug(bad)).toBe(false);
    expect(isSlug('rate-of-reaction')).toBe(true);
  });
});

describe('study material built from lessons', () => {
  const lesson = normaliseLesson(lessonRaw, 'aerobic-cellular-respiration-in-humans-and-other-organisms');

  it('keyword cards use Oak\'s own definitions, with credit and a link, and no AI', () => {
    const cards = keywordCards([lesson], 'Aerobic and anaerobic cellular respiration');
    expect(cards).toHaveLength(4);
    expect(cards[0]).toMatchObject({
      front: 'What is meant by “cellular respiration”?',
      back: 'An exothermic chemical process that transfers energy for life processes, using glucose as a fuel.',
      topic: 'Aerobic and anaerobic cellular respiration',
      sourceQuote: 'an exothermic chemical process that transfers energy for life processes, using glucose as a fuel',
      sourceUrl: lessonRaw.canonicalUrl,
    });
    expect(cards[0].attribution).toBe('Oak National Academy, “Aerobic cellular respiration in humans and other organisms”. Open Government Licence v3.0.');
  });

  it('a term that appears in several lessons becomes one card, ignoring capital letters; empty definitions are skipped', () => {
    const second = { ...lesson, slug: 'other', title: 'Other lesson', keywords: [{ keyword: 'Exothermic', description: 'a reaction that gives out energy' }, { keyword: 'enzyme', description: 'a biological catalyst' }, { keyword: 'blank', description: '' }] };
    const cards = keywordCards([lesson, second], 'Topic');
    expect(cards.map((c) => c.front)).toEqual([
      'What is meant by “cellular respiration”?', 'What is meant by “exothermic”?', 'What is meant by “aerobic”?', 'What is meant by “mitochondria”?', 'What is meant by “enzyme”?',
    ]);
    expect(cards.find((c) => c.front.includes('enzyme'))!.attribution).toMatch(/“Other lesson”/);
  });

  it('notes for the AI generator contain the student-facing content and never teacher notes', () => {
    const { text, truncated } = lessonNotes([lesson], 20_000);
    expect(truncated).toBe(false);
    expect(text).toMatch(/^Lesson: Aerobic cellular respiration/);
    expect(text).toMatch(/Learning outcome: I can describe/);
    expect(text).toMatch(/Key learning points:\n- Cellular respiration happens continuously/);
    expect(text).toMatch(/- mitochondria: sub-cellular structures/);
    expect(text).toMatch(/Common mistakes:\n- Students frequently write/);
    expect(text).not.toMatch(/Script explanations/);
  });

  it('notes are cut at a whole block when there is too much', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...lesson, title: `Lesson ${i}` }));
    const { text, truncated } = lessonNotes(many, 1500);
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(1500);
    expect(text.endsWith('\n')).toBe(false);
    // every block that survived the cut is complete: it still ends with its last section
    expect(text.split('\n\n').every((b) => b.startsWith('Lesson: ') && /Common mistakes:\n- .*"creates" energy\.$/.test(b))).toBe(true)
  });

  it('if even one lesson is too long it is cut at a line, never in the middle of a word', () => {
    const big = { ...lesson, learningPoints: Array.from({ length: 60 }, (_, i) => `Learning point number ${i} with several words`) };
    const { text, truncated } = lessonNotes([big], 600);
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(600);
    expect(text.split('\n').every((line) => line === '' || /^(Lesson:|Learning outcome:|Key learning points:|- Learning point number \d+ with several words$)/.test(line))).toBe(true);
  });

  it('attribution always names Oak and the licence', () => {
    expect(attributionFor('Collision theory')).toBe('Oak National Academy, “Collision theory”. Open Government Licence v3.0.');
  });
});

describe('Oak client', () => {
  const KEY = 'oak-secret-key-0123456789';
  const cfg: OakConfig = { apiKey: KEY, baseUrl: 'https://oak.test/api/v0', timeoutMs: 50, maxRetries: 2 };
  const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers });
  function setup(responses: (Response | Error)[], config = cfg) {
    const queue = [...responses]; const sleeps: number[] = []; let now = 1_000_000;
    const fetchMock = vi.fn(async (_u: string, _i?: RequestInit) => { const n = queue.shift(); if (!n) throw new Error('no response queued'); if (n instanceof Error) throw n; return n; });
    const deps: OakDeps = { fetch: fetchMock as unknown as typeof fetch, sleep: async (ms) => { sleeps.push(ms); }, now: () => now };
    return { client: createOakClient(config, deps), fetchMock, sleeps, advance: (ms: number) => { now += ms; } };
  }
  const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e: OakError) => e.code);

  it('config comes from the environment and never invents a key', () => {
    expect(loadOakConfig({}).apiKey).toBeUndefined();
    expect(loadOakConfig({ OAK_API_KEY: '  abc  ' }).apiKey).toBe('abc');
    expect(loadOakConfig({ OAK_API_BASE_URL: 'https://x.test/v0/' }).baseUrl).toBe('https://x.test/v0');
  });

  it('with no key it refuses before any network request', async () => {
    const { client, fetchMock } = setup([], { ...cfg, apiKey: undefined });
    expect(await code(client.get('/subjects'))).toBe('not_configured');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the key only in the Authorization header', async () => {
    const { client, fetchMock } = setup([json(['maths'])]);
    await client.get('/subjects');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://oak.test/api/v0/subjects');
    expect(url).not.toContain(KEY);
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${KEY}`, Accept: 'application/json' });
  });

  it('answers are cached, so browsing does not use up Oak\'s request limit; the cache expires', async () => {
    const { client, fetchMock, advance } = setup([json(['a']), json(['b'])]);
    expect(await client.get('/subjects')).toEqual(['a']);
    expect(await client.get('/subjects')).toEqual(['a']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    advance(7 * 60 * 60_000);
    expect(await client.get('/subjects')).toEqual(['b']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('errors are not cached', async () => {
    const { client, fetchMock } = setup([json({}, 404), json(['ok'])]);
    expect(await code(client.get('/x'))).toBe('not_found');
    expect(await client.get('/x')).toEqual(['ok']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries temporary failures with backoff, then gives up', async () => {
    const a = setup([json({}, 503), json({}, 503), json(['fine'])]);
    expect(await a.client.get('/s')).toEqual(['fine']);
    expect(a.sleeps).toEqual([500, 1000]);
    const b = setup([json({}, 500), json({}, 500), json({}, 500), json({}, 500)]);
    expect(await code(b.client.get('/s'))).toBe('upstream');
    expect(b.fetchMock).toHaveBeenCalledTimes(3);
  });

  it('respects Retry-After on 429 (capped) and reports the limit', async () => {
    const a = setup([json({}, 429, { 'retry-after': '3' }), json({}, 429, { 'retry-after': '900' }), json({}, 429)]);
    expect(await code(a.client.get('/s'))).toBe('rate_limited');
    expect(a.sleeps).toEqual([3000, 8000]);
  });

  it('maps rejections precisely and does not retry them', async () => {
    for (const [status, expected] of [[401, 'unauthorised'], [403, 'unauthorised'], [404, 'not_found'], [400, 'rejected']] as const) {
      const { client, fetchMock } = setup([json({}, status)]);
      expect(await code(client.get('/s'))).toBe(expected);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it('network failures, timeouts and unreadable answers are reported as such', async () => {
    expect(await code(setup([new TypeError('x'), new TypeError('x'), new TypeError('x')]).client.get('/s'))).toBe('network');
    const abort = Object.assign(new Error('a'), { name: 'AbortError' });
    expect(await code(setup([abort, abort, abort]).client.get('/s'))).toBe('timeout');
    expect(await code(setup([new Response('<html>nope</html>', { status: 200 })]).client.get('/s'))).toBe('bad_format');
  });

  it('the key never appears in any error message', async () => {
    const attempts: (Response | Error)[][] = [[json({}, 401)], [json({}, 404)], [json({}, 400)], [json({}, 500), json({}, 500), json({}, 500)], [new TypeError(KEY), new TypeError(KEY), new TypeError(KEY)]];
    for (const r of attempts) {
      const err = await setup(r).client.get('/s').catch((e: Error) => e);
      expect((err as Error).message).not.toContain(KEY);
    }
  });
});

describe('Oak request handler', () => {
  const KEY = 'oak-secret-key-0123456789';
  const calls: string[] = [];
  const fixtures: Record<string, unknown> = {
    '/subjects': ['science', 'maths'],
    '/key-stages/ks4/subject/science/units': unitsRaw,
    '/units/rate-of-reaction/summary': unitRaw,
    '/lessons/aerobic-cellular-respiration-in-humans-and-other-organisms/summary': lessonRaw,
    '/lessons/collision-theory/summary': { ...lessonRaw, lessonTitle: 'Collision theory' },
  };
  const client = { cacheSize: () => 0, get: async (path: string) => {
    calls.push(path);
    if (path.includes('gone')) throw new OakError('not_found', 'Oak does not have that item.');
    if (path.includes('limited')) throw new OakError('rate_limited', 'limit', true);
    if (path in fixtures) return fixtures[path];
    throw new OakError('not_found', 'Oak does not have that item.');
  } };
  const passGuard = async (req: Request) => JSON.parse(await req.text());
  const handler = createOakHandler(passGuard, createOakService(client));
  const post = (body: unknown) => handler(new Request('http://localhost/api/oak', { method: 'POST', body: JSON.stringify(body) }));
  const run = async (body: unknown) => { calls.length = 0; const res = await post(body); return { status: res.status, body: await res.json(), calls: [...calls] }; };

  it('lists subjects, units, one unit and lessons using the right Oak addresses', async () => {
    expect((await run({ action: 'subjects' })).body.subjects.map((s: any) => s.slug)).toEqual(['science', 'maths']);
    const u = await run({ action: 'units', keyStage: 'ks4', subject: 'science' });
    expect(u.calls).toEqual(['/key-stages/ks4/subject/science/units']);
    expect(u.body.units).toHaveLength(2);
    const one = await run({ action: 'unit', unit: 'rate-of-reaction' });
    expect(one.calls).toEqual(['/units/rate-of-reaction/summary']);
    expect(one.body.unit.lessons).toHaveLength(3);
    const l = await run({ action: 'lessons', lessons: ['aerobic-cellular-respiration-in-humans-and-other-organisms', 'collision-theory'] });
    expect(l.body.lessons.map((x: any) => x.title)).toEqual(['Aerobic cellular respiration in humans and other organisms', 'Collision theory']);
    expect(l.body.failed).toEqual([]);
  });

  it('one missing lesson does not lose the others', async () => {
    const r = await run({ action: 'lessons', lessons: ['collision-theory', 'gone-lesson', 'collision-theory'] });
    expect(r.body.lessons).toHaveLength(1);
    expect(r.body.failed).toEqual([{ slug: 'gone-lesson', reason: 'Oak does not have that item.' }]);
    expect(r.calls).toEqual(['/lessons/collision-theory/summary', '/lessons/gone-lesson/summary']); // the repeat was not fetched twice
  });

  it('when Oak\'s limit is hit it stops straight away instead of hammering', async () => {
    const r = await run({ action: 'lessons', lessons: ['collision-theory', 'limited-one', 'limited-two', 'limited-three'] });
    expect(r.status).toBe(429);
    expect(r.calls).toEqual(['/lessons/collision-theory/summary', '/lessons/limited-one/summary']);
  });

  it('rejects anything that could change which Oak address is called, without calling Oak', async () => {
    const bad = [
      { action: 'unit', unit: '../subjects' }, { action: 'unit', unit: 'Rate Of Reaction' }, { action: 'units', keyStage: 'ks9', subject: 'science' },
      { action: 'units', keyStage: 'ks4', subject: 'science/../x' }, { action: 'lessons', lessons: [] },
      { action: 'lessons', lessons: Array.from({ length: 26 }, (_, i) => `lesson-${i}`) }, { action: 'delete-everything' }, {}, 'string',
    ];
    for (const b of bad) { const r = await run(b); expect(r.status).toBe(400); expect(r.calls).toEqual([]); }
  });

  it('the login/limit guard runs first: a refused request never reaches Oak', async () => {
    const refusing = createOakHandler(async () => new Response(JSON.stringify({ error: { code: 'not_signed_in' } }), { status: 401 }), createOakService(client));
    calls.length = 0;
    const res = await refusing(new Request('http://localhost/api/oak', { method: 'POST', body: '{"action":"subjects"}' }));
    expect(res.status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('a missing key is a clear 503, and no response ever contains the key', async () => {
    const unconfigured = createOakHandler(passGuard, createOakService(createOakClient({ apiKey: undefined, baseUrl: 'https://oak.test', timeoutMs: 10, maxRetries: 0 })));
    const res = await unconfigured(new Request('http://localhost/api/oak', { method: 'POST', body: '{"action":"subjects"}' }));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('not_configured');
    const keyed = createOakHandler(passGuard, createOakService(createOakClient({ apiKey: KEY, baseUrl: 'https://oak.test', timeoutMs: 10, maxRetries: 0 }, { fetch: (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch, sleep: async () => {}, now: () => 0 })));
    const r2 = await keyed(new Request('http://localhost/api/oak', { method: 'POST', body: '{"action":"subjects"}' }));
    expect(JSON.stringify(await r2.json())).not.toContain(KEY);
  });
});
