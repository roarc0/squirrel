import { useState } from 'react';
import { Box, Button, Group, Modal, Paper, Radio, SimpleGrid, Stack, Text } from '@mantine/core';
import { holdingClient, listAccounts, listHoldings } from '../../../api';
import { money } from '../../../utils/format';
import { recoverReview } from './recovery';
import { startReview, type AccountDraft } from './review';

export async function latestReview(drafts: AccountDraft[]) {
  const [accounts, holdings] = await Promise.all([listAccounts(),listHoldings()]);
  const latest = startReview(accounts,holdings);
  await Promise.all(latest.map(async row => {
    const {id,currency} = row.account;
    if (drafts.find(d => d.account.id === id)?.ledger) {
      row.ledger = (await holdingClient.listInvestmentRecords({accountId:BigInt(id),currency})).activity;
    }
  }));
  recoverReview(drafts,latest,[]); // Check identities before leaving the editor.
  return latest;
}

export function ReviewRecovery({previous, latest, onBack, onApply}: {
  previous: AccountDraft[]; latest: AccountDraft[]; onBack: () => void; onApply: (drafts: AccountDraft[]) => void;
}) {
  const [choices,setChoices] = useState<boolean[]>([]);
  const {drafts,differences,ready} = recoverReview(previous,latest,choices);
  return <Modal opened title={<Text fw={700} size="lg">Compare latest amounts</Text>}
    size="md" onClose={onBack} closeOnClickOutside={false}>
    <Stack gap="sm" className="statement-sheet">
      <Text size="sm">Unrelated edits stay in your draft. Check the revised preview before saving again.</Text>
      {!differences.length && <Text size="sm" c="dimmed">No amount changes found. Refresh the preview to check current positions and activity.</Text>}
      {differences.map(({label,currency,original,saved,draft,selectable,combined,close},i) => (
        <Paper key={i} withBorder p="sm">
          <Text size="sm" fw={600}>{label}</Text>
          <SimpleGrid cols={3} spacing="xs" my="xs">
            {([['Original',original],['Saved now',saved],['Your draft',draft]] as const).map(([title,value]) =>
              <Box key={title}>
                <Text size="xs" c="dimmed">{title}</Text>
                <Text size="sm" fw={600}>{money(value,currency)}</Text>
              </Box>)}
          </SimpleGrid>
          {selectable ? <Radio.Group label="Use in preview" size="xs" value={choices[i]?.toString() ?? ''}
            onChange={v => {const next = [...choices]; next[i] = v === 'true'; setChoices(next);}}>
            <Stack gap="xs" mt={6}>
              <Radio size="sm" value="false" label={close ? "Keep saved amount and skip the close on " + close : "Keep saved amount"} />
              <Radio size="sm" value="true" label={combined === undefined ? 'Use my draft' : 'Combine to ' + money(combined,currency)}
                disabled={combined !== undefined && combined > 1_000_000_000_000} />
            </Stack>
          </Radio.Group> : <Text size="xs" c="dimmed">Using the saved amount. Check it again to confirm.</Text>}
        </Paper>))}
      <Group className="statement-actions" justify="space-between">
        <Button size="sm" variant="subtle" onClick={onBack}>Back</Button>
        <Button size="sm" disabled={!ready} onClick={() => onApply(drafts)}>Refresh preview</Button>
      </Group>
    </Stack>
  </Modal>;
}
