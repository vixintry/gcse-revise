import type { ReviewRec } from './db';

export function groupCardReviews(reviews: ReviewRec[]) {
  const groups = new Map<string, ReviewRec[]>();
  for (const r of reviews) {
    const group = groups.get(r.sessionId);
    if (group) group.push(r); else groups.set(r.sessionId, [r]);
  }
  return Array.from(groups, ([id, attempts]) => ({
    id,
    attempts: attempts.sort((a,b) => a.attempt-b.attempt || a.ts-b.ts || a.id.localeCompare(b.id)),
    firstAt: Math.min(...attempts.map(r=>r.ts)),
    lastAt: Math.max(...attempts.map(r=>r.ts)),
  })).sort((a,b)=>b.lastAt-a.lastAt);
}

export const ratingLabel = (r: number) => ({1:'Again',2:'Hard',3:'Good',4:'Easy'} as Record<number,string>)[r] ?? 'Unknown';
