import { useState } from 'react';
import { Box, Button, Card, Group, Table, Text, Title } from '@mantine/core';
import { ResourceLink } from '../../../components/resources/Resources';
import { percent } from '../../../utils/format';
import { overlap, type Fund } from './analysis';

export function Overlap({ funds }: { funds: Fund[] }) {
  const [picked, setPicked] = useState<number[]>([]);
  const comparable = funds.filter(f => f.holdings.size);
  const a = comparable.find(f => f.id === picked[0]) ?? comparable[0];
  const b = comparable.find(f => f.id === picked[1] && f !== a) ?? comparable.find(f => f !== a);
  const shared = b && [...a.holdings].filter(([key]) => b.holdings.has(key));
  const counts = new Map<string, number>();
  for (const f of funds) {
    for (const key of f.holdings.keys()) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return (
    <Card withBorder radius="md" className="section-card">
      <Group gap="xs">
        <Title order={3}>Security overlap</Title>
        <ResourceLink topic="overlap" label="Explain overlap" />
      </Group>
      <Text size="sm" c="dimmed" mt={4}>
        {b ? 'Select a pair to compare. Each match adds the smaller of the two weights for the same ISIN. Partial lists give a lower bound at the reported dates.'
          : 'Two positions with identified securities are needed to compare overlap. Refresh ETF profiles to load available top holdings.'}
      </Text>
      {b && shared && <>
        <Box style={{ overflowX: 'auto', whiteSpace: 'nowrap' }} my="sm">
          <Table withRowBorders={false} aria-label="Security overlap by position" horizontalSpacing={5} verticalSpacing={4}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Position</Table.Th>
                {funds.map((f, i) => <Table.Th key={f.id} ta="center" title={f.name}>#{i + 1}</Table.Th>)}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {funds.map((f, i) => {
                const unique = [...f.holdings].reduce((sum, [key, w]) => sum + (counts.get(key) === 1 ? w.bps : 0), 0);
                return (
                  <Table.Tr key={f.id}>
                    <Table.Th scope="row" title={f.name}>
                      <Text size="xs" fw={650}>#{i + 1} · {f.isin}</Text>
                      <Text size="xs" c="dimmed">{f.holdings.size
                        ? <>Covered {percent(overlap(f.holdings, f.holdings))}<br />Only here {percent(unique)}</>
                        : 'Unavailable'}</Text>
                    </Table.Th>
                    {funds.map(g => {
                      const match = f === g ? undefined : overlap(f.holdings, g.holdings);
                      const selected = (f === a && g === b) || (f === b && g === a);
                      return (
                        <Table.Td key={g.id} ta="center">
                          {match === undefined ? '—' : (
                            <Button size="compact-xs" miw={66} variant={selected ? 'filled' : 'light'} color={match ? 'teal' : 'gray'}
                              aria-pressed={selected} aria-label={`Compare ${f.isin} with ${g.isin} · ${percent(match)}`}
                              onClick={() => setPicked([f.id, g.id])}>{percent(match)}</Button>
                          )}
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Box>
        <Text size="xs" c="dimmed">“Only here” is the weight absent from the other published lists. Includes zero-value positions. A dash means unavailable or the same position.</Text>
        <Box mt="md" aria-live="polite">
          <Group gap="xs" align="baseline">
            <Text fw={700}>{percent(overlap(a.holdings, b.holdings))} shared</Text>
            <Text size="sm">{a.name} × {b.name}</Text>
          </Group>
          {shared.length ? <Table mt={6} fz="xs" horizontalSpacing={4}>
            <Table.Thead><Table.Tr>
              <Table.Th>Security</Table.Th>
              {[a, b].map(f => <Table.Th key={f.id} ta="right" style={{ whiteSpace: 'nowrap' }}>#{funds.indexOf(f) + 1}<br />{f.profile?.holdingsAsOf || (f.stock ? 'Direct' : 'Undated')}</Table.Th>)}
            </Table.Tr></Table.Thead>
            <Table.Tbody>{shared.map(([key, w]) => (
              <Table.Tr key={key}>
                <Table.Td>{w.name} · {key}</Table.Td>
                <Table.Td ta="right">{percent(w.bps)}</Table.Td>
                <Table.Td ta="right">{percent(b.holdings.get(key)?.bps)}</Table.Td>
              </Table.Tr>
            ))}</Table.Tbody>
          </Table> : <Text size="sm">No matching ISINs in the reported lists. Unreported holdings could still overlap.</Text>}
        </Box>
      </>}
    </Card>
  );
}
