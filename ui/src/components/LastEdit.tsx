import { Text } from '@mantine/core';
import { editAge } from '../utils/format';

export function LastEdit({ at }: { at?: string }) {
  const { label, review } = editAge(at);
  const title = at && Number.isFinite(Date.parse(at)) ? new Date(at).toLocaleString() : 'Unknown date';
  return (
    <Text size="xs" c={review ? 'orange.8' : 'dimmed'}
      title={`${title} · Includes notes and PAC edits. Review amounts after seven days or if the date is unknown.`}>
      {label}
    </Text>
  );
}
