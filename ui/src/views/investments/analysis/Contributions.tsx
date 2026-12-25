import { Anchor, Box, Group, Modal, Progress, Stack, Text } from '@mantine/core';
import { Chip, chipColor } from '../../../components/Chip';
import { label, money } from '../../../utils/format';
import { shareLabel } from './geoRadar';

type Part = { name: string; isin?: string; assetClass?: string; account: string; amount: number };

export function Contributions({ name, basis, currency, projected, parts, onClose, onOpenDetail }: {
  name: string; basis: string; currency: string; projected: boolean; parts: Part[];
  onClose: () => void; onOpenDetail: (isin: string) => void;
}) {
  const total = parts.reduce((sum, p) => sum + p.amount, 0);
  return <Modal opened onClose={onClose} title={name + ' contributions'} size="lg" centered>
    <Stack gap="md" className="contributions">
      <Group justify="space-between" gap={4}>
        <Text size="xs" c="dimmed">{basis} · {projected ? 'After next PAC' : 'Now'} · {currency}</Text>
        <Text fw={700} size="lg">{money(total, currency)}</Text>
      </Group>
      {[...parts].sort((a,b) => b.amount - a.amount).map(({ name, isin, assetClass, account, amount }, index) => {
        const share = total ? 100 * amount / total : undefined;
        return <Box key={index}>
          <Group gap="xs" wrap="nowrap" align="start">
            <Box flex={1} miw={0}>
              {isin ? <Anchor component="button" ta="left" size="sm" fw={600}
                onClick={() => { onClose(); onOpenDetail(isin); }}>{name}</Anchor> : <Text size="sm" fw={600}>{name}</Text>}
              <Group mt={3} gap={5}>
                {assetClass && <Chip size="xs">{label(assetClass)}</Chip>}
                <Text size="xs" c="dimmed">{account}{isin && ' · ' + isin}</Text>
              </Group>
            </Box>
            <Box ta="right">
              <Text fw={650} size="sm">{money(amount, currency)}</Text>
              <Text size="xs" c="dimmed">{shareLabel(share)}</Text>
            </Box>
          </Group>
          <Progress mt={6} size={4} value={share ?? 0} color={assetClass ? chipColor(label(assetClass)) + '.5' : 'gray'}
            aria-label={name + ' · ' + account} />
        </Box>;
      })}
    </Stack>
  </Modal>;
}
