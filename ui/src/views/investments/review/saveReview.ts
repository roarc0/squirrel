import { notifications } from '@mantine/notifications';
import { snapshotClient } from '../../../api';
import { reviewUpdates, type reviewPortfolio } from './review';

export async function saveReview(review: ReturnType<typeof reviewPortfolio>, dated?: {observedOn: string; replaceId: number}) {
  const changes = reviewUpdates(review);
  const daily = !dated && review.updatesHistory;
  const { snapshotSaved } = await snapshotClient.updateSituation({
    ...changes, dailyUtcOffsetMinutes: daily ? -new Date().getTimezoneOffset() : undefined,
    saveSnapshot: !!dated, observedOn: dated?.observedOn, replaceId: BigInt(dated?.replaceId ?? 0),
  });
  const protectedDay = daily && !snapshotSaved;
  notifications.show({color:protectedDay ? 'orange' : 'teal', message:protectedDay
    ? 'Changes saved. Today’s history has a correction or unavailable details and was left intact.'
    : snapshotSaved ? 'Changes saved and history updated.' : 'Changes saved.'});
}
