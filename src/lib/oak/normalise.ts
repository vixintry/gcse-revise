import { z } from 'zod';
import { OakError } from './errors';

/**
 * Oak National Academy content, reshaped for this app. Everything here is pure: it takes the JSON Oak returns
 * and produces plain objects, so it can be tested against real responses without any network.
 */

export const KEY_STAGES = [{ slug: 'ks4', title: 'GCSE (Key Stage 4)' }, { slug: 'ks3', title: 'Key Stage 3' }] as const;
const SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;
export const isSlug = (s: unknown): s is string => typeof s === 'string' && SLUG.test(s);

export interface OakBoard { slug: string; title: string }
export interface OakUnit { slug: string; title: string; year: string; boards: OakBoard[] }
export interface OakUnitLesson { slug: string; title: string; order: number }
export interface OakUnitDetail { slug: string; title: string; description: string; lessons: OakUnitLesson[] }
export interface OakKeyword { keyword: string; description: string }
export interface OakLesson {
  slug: string; title: string; url: string; subject: string; outcome: string;
  keywords: OakKeyword[]; learningPoints: string[]; misconceptions: string[]; boards: OakBoard[];
}
export interface OakCard { front: string; back: string; topic: string; sourceQuote: string; attribution: string; sourceUrl: string }

const clean = (s: unknown, max = 600): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = <T extends z.ZodType>(item: T) => z.array(item).nullish().transform((v) => v ?? []);
const text = z.string().nullish().transform((v) => v ?? '');

function parse<T>(schema: z.ZodType<T>, raw: unknown, what: string): T {
  const r = schema.safeParse(raw);
  if (!r.success) throw new OakError('bad_format', `Oak returned ${what} in an unexpected format.`);
  return r.data;
}

// ---------------- subjects ----------------
export function normaliseSubjects(raw: unknown): { slug: string; title: string }[] {
  const slugs = parse(z.array(z.string()), raw, 'the subject list').filter(isSlug);
  const pretty = (s: string) => (s === 'rshe-pshe' ? 'RSHE / PSHE' : s.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));
  return slugs.map((slug) => ({ slug, title: pretty(slug) }));
}

// ---------------- units ----------------
const Board = z.object({ slug: z.string(), title: z.string() });
const UnitsRes = z.array(z.object({
  yearTitle: text,
  units: list(z.object({ unitSlug: z.string(), unitTitle: z.string(), examBoards: list(Board) })),
}));

/** The key-stage unit list is grouped by year; flatten it, merge repeats, and keep the exam boards each unit covers. */
export function normaliseUnits(raw: unknown): OakUnit[] {
  const years = parse(UnitsRes, raw, 'the unit list');
  const bySlug = new Map<string, OakUnit>();
  for (const y of years) {
    for (const u of y.units) {
      if (!isSlug(u.unitSlug)) continue;
      const boards = u.examBoards.filter((b) => isSlug(b.slug)).map((b) => ({ slug: b.slug, title: clean(b.title, 40) }));
      const have = bySlug.get(u.unitSlug);
      if (have) {
        for (const b of boards) if (!have.boards.some((x) => x.slug === b.slug)) have.boards.push(b);
      } else {
        bySlug.set(u.unitSlug, { slug: u.unitSlug, title: clean(u.unitTitle, 150), year: clean(y.yearTitle, 30), boards });
      }
    }
  }
  return [...bySlug.values()].map((u) => ({ ...u, boards: u.boards.sort((a, b) => a.title.localeCompare(b.title)) }));
}

// ---------------- one unit ----------------
const UnitRes = z.object({
  unitSlug: z.string(),
  unitTitle: z.string(),
  description: text,
  unitLessons: list(z.object({ lessonSlug: z.string(), lessonTitle: z.string(), lessonOrder: z.number().nullish(), state: z.string().nullish() })),
});

export function normaliseUnit(raw: unknown): OakUnitDetail {
  const u = parse(UnitRes, raw, 'the unit');
  const seen = new Set<string>();
  const lessons: OakUnitLesson[] = [];
  for (const l of u.unitLessons) {
    if (!isSlug(l.lessonSlug) || seen.has(l.lessonSlug)) continue;
    if (l.state && l.state !== 'published') continue; // never offer lessons Oak has not published
    seen.add(l.lessonSlug);
    lessons.push({ slug: l.lessonSlug, title: clean(l.lessonTitle, 200), order: l.lessonOrder ?? 9999 });
  }
  lessons.sort((a, b) => a.order - b.order);
  return { slug: u.unitSlug, title: clean(u.unitTitle, 150), description: clean(u.description, 800), lessons };
}

// ---------------- one lesson ----------------
const LessonRes = z.object({
  lessonTitle: z.string(),
  canonicalUrl: text,
  oakUrl: text,
  subjectTitle: text,
  pupilLessonOutcome: text,
  lessonKeywords: list(z.object({ keyword: z.string(), description: text })),
  keyLearningPoints: list(z.object({ keyLearningPoint: z.string() })),
  misconceptionsAndCommonMistakes: list(z.object({ misconception: z.string() })),
  units: list(z.object({ programmeFactors: z.object({ examBoard: Board.nullish() }).nullish() })),
});

const lessonUrl = (slug: string, ...candidates: string[]) =>
  candidates.find((c) => /^https:\/\/www\.thenational\.academy\//.test(c)) ?? `https://www.thenational.academy/teachers/lessons/${slug}`;

export function normaliseLesson(raw: unknown, slug: string): OakLesson {
  const l = parse(LessonRes, raw, 'the lesson');
  const boards = new Map<string, OakBoard>();
  for (const u of l.units) {
    const b = u.programmeFactors?.examBoard;
    if (b && isSlug(b.slug)) boards.set(b.slug, { slug: b.slug, title: clean(b.title, 40) });
  }
  return {
    slug, title: clean(l.lessonTitle, 200), url: lessonUrl(slug, l.canonicalUrl, l.oakUrl), subject: clean(l.subjectTitle, 60),
    outcome: clean(l.pupilLessonOutcome, 400),
    keywords: l.lessonKeywords.map((k) => ({ keyword: clean(k.keyword, 80), description: clean(k.description, 500) })).filter((k) => k.keyword),
    learningPoints: l.keyLearningPoints.map((k) => clean(k.keyLearningPoint, 400)).filter(Boolean),
    misconceptions: l.misconceptionsAndCommonMistakes.map((m) => clean(m.misconception, 400)).filter(Boolean),
    boards: [...boards.values()],
  };
}

// ---------------- turning lessons into study material ----------------
/** Oak asks for credit and the Open Government Licence reference wherever its lesson content is reused. */
export const attributionFor = (title: string): string => `Oak National Academy, “${clean(title, 150)}”. Open Government Licence v3.0.`;

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const upperFirst = (s: string) => s.replace(/^./u, (c) => c.toUpperCase());

/**
 * Flashcards straight from Oak's own keyword definitions: no AI involved, so nothing can be invented.
 * Repeated keywords (the same term appears in many lessons) are kept once.
 */
export function keywordCards(lessons: OakLesson[], topic: string): OakCard[] {
  const seen = new Set<string>();
  const cards: OakCard[] = [];
  for (const lesson of lessons) {
    for (const k of lesson.keywords) {
      const key = norm(k.keyword);
      if (!key || !k.description || seen.has(key)) continue;
      seen.add(key);
      cards.push({
        front: `What is meant by “${k.keyword}”?`,
        back: upperFirst(k.description).replace(/([^.!?])$/, '$1.'),
        topic: clean(topic, 60), sourceQuote: k.description.slice(0, 300),
        attribution: attributionFor(lesson.title), sourceUrl: lesson.url,
      });
    }
  }
  return cards;
}

/** Plain-text notes for the AI card generator, built only from Oak's student-facing content (no teacher notes). */
export function lessonNotes(lessons: OakLesson[], max: number): { text: string; truncated: boolean } {
  const blocks = lessons.map((l) => {
    const parts = [`Lesson: ${l.title}`];
    if (l.outcome) parts.push(`Learning outcome: ${l.outcome}`);
    if (l.learningPoints.length) parts.push(`Key learning points:\n${l.learningPoints.map((p) => `- ${p}`).join('\n')}`);
    if (l.keywords.length) parts.push(`Keywords:\n${l.keywords.filter((k) => k.description).map((k) => `- ${k.keyword}: ${k.description}`).join('\n')}`);
    if (l.misconceptions.length) parts.push(`Common mistakes:\n${l.misconceptions.map((m) => `- ${m}`).join('\n')}`);
    return parts.join('\n');
  });
  const full = blocks.join('\n\n');
  if (full.length <= max) return { text: full, truncated: false };
  const cut = full.slice(0, max);
  // Prefer to stop after the last COMPLETE lesson; only if even the first lesson is too long, stop at a line.
  const lessonBreak = cut.lastIndexOf('\n\n');
  const end = lessonBreak > 0 ? lessonBreak : cut.lastIndexOf('\n') > 0 ? cut.lastIndexOf('\n') : max;
  return { text: cut.slice(0, end), truncated: true };
}
