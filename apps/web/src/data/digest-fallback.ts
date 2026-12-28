// T039 / R2: if today's digest is missing after 07:30 SGT, dispatch digest.yml once per day per device.
import { sgDate, sgMinutes } from '@repo-digest/domain';
import type { DataRepoClient } from './github-client';
import { getState, setState } from './store';

const FALLBACK_AFTER_MINUTES = 7 * 60 + 30;

export async function maybeDispatchDigest(
  client: DataRepoClient,
  now: Date = new Date(),
): Promise<void> {
  const today = sgDate(now);
  const { digest, lastDispatchDate } = getState();
  if (digest?.date === today) return;
  if (sgMinutes(now) < FALLBACK_AFTER_MINUTES) return;
  if (lastDispatchDate === today) return;
  if (await client.hasActiveRun('digest.yml')) return;
  setState({ lastDispatchDate: today }); // record first, so a failing dispatch is not retried on every open
  await client.dispatchWorkflow('digest.yml');
}
