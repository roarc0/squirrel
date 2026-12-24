import { Text, Tooltip } from '@mantine/core';
import type { Account, Holding } from '../api';
import { checkAge } from '../utils/format';

function timestamp(at?: string) {
  return at && Number.isFinite(Date.parse(at)) ? new Date(at).toLocaleString() : 'Unknown';
}

export function LastCheck(props: { account: Account } | { holding: Holding }) {
  const record = 'account' in props ? props.account : props.holding;
  const { label, review } = checkAge(record);
  const details = (
    <>
      {'account_id' in record ? <>
        <div>Value checked · {timestamp(record.value_confirmed_at)}</div>
        <div>Invested amount checked · {timestamp(record.invested_confirmed_at)}</div>
        <div>Gain / loss uses the older check.</div>
      </> : <div>Cash checked · {timestamp(record.balance_confirmed_at)}</div>}
      <div>Record edited · {timestamp(record.updated_at)}</div>
    </>
  );
  return (
    <Tooltip label={details} events={{ hover: true, focus: true, touch: true }} withArrow multiline maw={300}>
      <Text size="xs" c={review ? 'orange.8' : 'dimmed'} tabIndex={0} style={{ cursor: 'help', width: 'fit-content' }}>
        {label}
      </Text>
    </Tooltip>
  );
}
