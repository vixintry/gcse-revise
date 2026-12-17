import type { SyncTable } from '../db';
import { updatedOf } from './serialize';

/**
 * Pure conflict rules. `local` and `remote` are full records; the result is the record both sides should converge on.
 *  - reviews are immutable events: never changed, only added or removed.
 *  - cards: the text (front/back/topic) and the schedule (fsrs/due) are merged separately, each taken from
 *    whichever side changed it last. So an edit on one device and a review on another both survive.
 *  - everything else: the version changed last wins.
 * Ties go to the remote copy, so every device resolves them the same way.
 */
export function mergeRecord(table: SyncTable, local: Record<string, any> | undefined, remote: Record<string, any>): Record<string, any> {
  if (!local) return remote;
  if (table === 'reviews') {
    if(local.writtenAnswerErased===true||remote.writtenAnswerErased===true){
      const merged={...local,writtenAnswerErased:true};
      delete (merged as Record<string,any>).typedAnswer;
      return merged;
    }
    return local;
  }
  if (table === 'planner_records' && local.kind === 'task' && remote.kind === 'task') {
    const edit = local.editAt > remote.editAt ? local : remote;
    const done = local.doneAt > remote.doneAt ? local : remote;
    return {...edit, task:{...edit.task,done:done.task.done},doneAt:done.doneAt,updatedAt:Math.max(local.updatedAt,remote.updatedAt)};
  }
  if (table === 'cards') {
    const text = (local.updatedAt ?? 0) > (remote.updatedAt ?? 0) ? local : remote;
    const sched = (local.schedAt ?? 0) > (remote.schedAt ?? 0) ? local : remote;
    const order = (local.orderAt ?? 0) > (remote.orderAt ?? 0) ? local : remote;
    return {
      ...remote,
      position: order.position, orderAt: order.orderAt,
      front: text.front, back: text.back, topic: text.topic, sourceQuote: text.sourceQuote, unverified: text.unverified, attribution: text.attribution, sourceUrl: text.sourceUrl, updatedAt: text.updatedAt,
      fsrs: sched.fsrs, due: sched.due, schedAt: sched.schedAt,
    };
  }
  return (local.updatedAt ?? 0) > (remote.updatedAt ?? 0) ? local : remote;
}

/**
 * A deletion arrived from another device. It wins unless the record here was changed after the deletion:
 * then we keep it (and send it back) rather than silently throw away newer work.
 */
export function deletionWins(table: SyncTable, local: Record<string, any>, deletedAt: number): boolean {
  if (table === 'reviews') return true;
  return updatedOf(table, local) <= deletedAt;
}
