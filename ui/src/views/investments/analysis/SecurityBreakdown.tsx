import { Box, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { money, percent } from '../../../utils/format';
import { securityBreakdown, type Portfolio } from './analysis';
import { shareLabel } from './geoRadar';

export function SecurityBreakdown({ portfolio, currency, isin }: {
  portfolio: Portfolio; currency: string; isin: string;
}) {
  const { matches, unreported, now, added, after, shareNow, shareAfter } = securityBreakdown(portfolio, isin);
  const format = (value: number) => money(Math.round(value), currency);

  return <Stack gap="xs" p="sm" role="region" aria-label={`Exposure to ${isin}`}
    style={{ background: 'var(--mantine-color-default-hover)', borderRadius: 'var(--mantine-radius-md)', overflowWrap: 'anywhere' }}>
    {now === undefined ? <Text size="sm">No matching ISIN in the selected positions or their reported holdings.</Text> : <>
      <SimpleGrid cols={2} spacing="xs">
        <Box>
          <Text size="xs" c="dimmed">Identified today</Text>
          <Text size="sm" fw={650}>{format(now)} · {shareLabel(shareNow, 2)}</Text>
        </Box>
        <Box>
          <Text size="xs" c="dimmed">With next PAC</Text>
          <Text size="sm" fw={650}>{after === undefined ? 'Unavailable' : <>{format(after)} · {shareLabel(shareAfter, 2)}</>}</Text>
        </Box>
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        {added === undefined ? 'Check the PAC schedule and allocation to preview.' :
          <>The assigned {format(portfolio.pac)} adds {format(added)} at unchanged prices and weights.</>}
        {' '}Shares use all selected {currency} investments.
      </Text>
      {matches.map(({ fund, bps, unknownBps, now, added }) => (
        <Box key={fund.id} pt="xs" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
          <Group gap={6} justify="space-between">
            <Text size="sm" fw={600}>{fund.stock ? 'Direct holding' : fund.name}</Text>
            <Text size="sm" fw={600}>{format(now)}</Text>
          </Group>
          <Text size="xs" c="dimmed">{fund.isin}
            {!fund.stock && <> · {fund.profile?.holdingsAsOf ? 'Reported ' + fund.profile.holdingsAsOf : 'Report date unknown'}
              {unknownBps > 0 && ' · ' + percent(unknownBps) + ' unidentified'}</>}
          </Text>
          <Text size="xs" mt={4}>{format(fund.now)} × {percent(bps)} = {format(now)}</Text>
          {added !== undefined && <Text size="xs">PAC · {format(fund.pac)} × {percent(bps)} = {format(added)}</Text>}
          <Box component="details" fz="xs" mt={4}>
            <summary style={{ cursor: 'pointer' }}>{fund.accounts.length === 1 ? fund.accounts[0].name : fund.accounts.length + ' accounts'}</summary>
            {fund.accounts.map(a => <Text key={a.id} size="xs" mt={4}>
              {a.name} · {format(a.now)}{portfolio.monthly && ' · PAC ' + format(a.pac)}
              <br />{a.confirmed ? 'Value checked ' + a.confirmed.slice(0, 10) : 'Value check date unknown'}
            </Text>)}
          </Box>
        </Box>
      ))}
    </>}
    {unreported.length > 0 && <Box component="details" fz="xs">
      <summary style={{ cursor: 'pointer' }}>Possible additional exposure · {unreported.length} incomplete {unreported.length === 1 ? 'report' : 'reports'}</summary>
      <Text size="xs" c="dimmed" mt={4}>These positions have unidentified holdings. The available data cannot rule out this ISIN.</Text>
      {unreported.map(({ fund, unknownBps }) => <Text size="xs" key={fund.id} mt={4}>
        {fund.name} · {fund.profile?.holdingsAsOf || 'Date unknown'} · {percent(unknownBps)} unidentified
      </Text>)}
    </Box>}
  </Stack>;
}
