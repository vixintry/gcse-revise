import { NextResponse } from 'next/server';
import { z } from 'zod';
import { fail } from '../ai/http';
import { OakError } from './errors';
import type { OakClient } from './client';
import { isSlug, normaliseLesson, normaliseSubjects, normaliseUnit, normaliseUnits, type OakLesson } from './normalise';

const slug = z.string().refine(isSlug, 'bad slug');
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('subjects') }),
  z.object({ action: z.literal('units'), keyStage: z.enum(['ks3', 'ks4']), subject: slug }),
  z.object({ action: z.literal('unit'), unit: slug }),
  z.object({ action: z.literal('lessons'), lessons: z.array(slug).min(1).max(25) }),
]);

export function createOakService(client: OakClient) {
  return {
    subjects: async () => normaliseSubjects(await client.get('/subjects')),
    units: async (keyStage: string, subject: string) => normaliseUnits(await client.get(`/key-stages/${keyStage}/subject/${subject}/units`)),
    unit: async (unit: string) => normaliseUnit(await client.get(`/units/${unit}/summary`)),
    lesson: async (lesson: string) => normaliseLesson(await client.get(`/lessons/${lesson}/summary`), lesson),
  };
}
export type OakService = ReturnType<typeof createOakService>;

const STATUS: Record<string, number> = { not_configured: 503, unauthorised: 502, not_found: 404, rate_limited: 429, rejected: 502, upstream: 502, timeout: 504, network: 502, bad_format: 502 };
/** Failures that make every further request pointless: stop instead of hammering Oak. */
const STOP_ALL = new Set(['not_configured', 'unauthorised', 'rate_limited']);

/** `guard` does the login check, per-user limits and body parsing (the same protection as the AI routes). */
export function createOakHandler(guard: (req: Request) => Promise<unknown | Response>, service: OakService) {
  return async function handle(req: Request): Promise<Response> {
    const raw = await guard(req);
    if (raw instanceof Response) return raw;
    const body = Body.safeParse(raw);
    if (!body.success) return fail('invalid_input', 'That request is not valid.');
    try {
      const b = body.data;
      if (b.action === 'subjects') return NextResponse.json({ subjects: await service.subjects() });
      if (b.action === 'units') return NextResponse.json({ units: await service.units(b.keyStage, b.subject) });
      if (b.action === 'unit') return NextResponse.json({ unit: await service.unit(b.unit) });
      const lessons: OakLesson[] = [];
      const failed: { slug: string; reason: string }[] = [];
      for (const s of [...new Set(b.lessons)]) {
        try { lessons.push(await service.lesson(s)); }
        catch (e) {
          if (e instanceof OakError && STOP_ALL.has(e.code)) throw e;
          failed.push({ slug: s, reason: e instanceof OakError ? e.message : 'Could not load this lesson.' });
        }
      }
      return NextResponse.json({ lessons, failed });
    } catch (e) {
      if (e instanceof OakError) return fail(e.code, e.message, STATUS[e.code] ?? 502);
      console.error('Oak route error:', e instanceof Error ? e.name : 'unknown'); // never the key or the request
      return fail('upstream', 'Something went wrong talking to Oak. Try again later.', 502);
    }
  };
}
