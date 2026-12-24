import { Box, Group, Stack, Text } from '@mantine/core';
import type { Account, ReferenceRate } from '../../api';
import { getHideBalancesState, money, percent, relativeDate } from '../../utils/format';
import { average, tierRate } from './model';

export function AccountDetails({ account, rates }: { account: Account; rates: ReferenceRate[] }) {
  const { tiers, gross_revenue_minor: gross, net_revenue_minor: net } = account;
  const format = (amount: number) => money(amount, account.currency);
  return (
    <div className="account-details">
      <Stack gap="xs">
        <Text fw={700} size="sm">Interest tiers</Text>
        {!tiers?.length && <Text size="xs" c="dimmed">No interest tiers configured.</Text>}
        {tiers?.map((tier, i) => {
          const { base, resolved, reference } = tierRate(tier, rates);
          const from = tiers[i - 1]?.up_to_minor ?? 0;
          const range = tier.up_to_minor === null
            ? from ? 'Above ' + format(from) : 'Entire balance'
            : from ? format(from) + ' – ' + format(tier.up_to_minor) : 'Up to ' + format(tier.up_to_minor);
          const linked = tier.fixed_rate_bps === null;
          return <Box key={tier.id ?? i}>
            <Group gap="xs" justify="space-between">
              <Text size="sm" fw={600}>{range}</Text>
              <Text size="sm" fw={650}>{percent(resolved)}</Text>
            </Group>
            <Text size="xs" c="dimmed">
              {linked ? reference?.label || tier.reference_code : 'Fixed'}
              {(linked || !!tier.spread_bps) && ` · ${percent(base)}`}
              {!!tier.spread_bps && ` ${tier.spread_bps > 0 ? '+' : '−'} ${(Math.abs(tier.spread_bps) / 100).toFixed(2)} pp`}
            </Text>
            {linked && <Text size="xs" c={reference?.observed_on ? 'dimmed' : 'orange'}>
              {reference?.observed_on ? 'Observed ' + reference.observed_on : 'Observation date unavailable'}
              {reference?.updated_at && ` · Updated ${relativeDate(reference.updated_at)}`}
            </Text>}
          </Box>;
        })}
      </Stack>
      <Stack gap={6}>
        <Text fw={700} size="sm">Projected interest</Text>
        {account.archived ? <Text size="xs" c="dimmed">Projections are paused for archived accounts.</Text> :
          <table className="account-projection" aria-label={`Projected interest for ${account.name}`}>
            <thead><tr><th>Period</th><th>Gross</th><th>Net</th></tr></thead>
            <tbody>
              <tr><th>Year</th><td>{format(gross)}</td><td>{format(net)}</td></tr>
              <tr><th>Month</th><td>{format(average(gross, 12))}</td><td>{format(average(net, 12))}</td></tr>
              <tr><th>Day</th><td>{format(average(gross, 365))}</td><td>{format(average(net, 365))}</td></tr>
            </tbody>
          </table>}
        <Text size="xs" c="dimmed">
          Interest tax {percent(account.tax_bps)}{!account.archived && ` (${format(account.tax_minor)}/yr)`} · Annual fee {format(account.annual_fee_minor)}
        </Text>
        {!account.archived && <Text size="xs" c="dimmed">Net rate uses annual interest after tax and fees divided by current cash. Monthly and daily figures are averages.</Text>}
      </Stack>
      {account.notes && !getHideBalancesState() && <Text size="xs" className="account-notes">{account.notes}</Text>}
    </div>
  );
}
