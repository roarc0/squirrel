import { Alert, Anchor, Modal, SimpleGrid, Stack, Text } from '@mantine/core';
import type { BtpBond } from '../api';
import { annualCoupon, priceLabel, ranked, timestamp } from './btpRank';

export function BtpDetailModal({ btp, onClose }: { btp: BtpBond | null; onClose: () => void }) {
  if (!btp) return null;
  const percent = (n: number) => `${n.toFixed(2)}%`;
  const facts = [
    ['Price per €100 face value', priceLabel(btp)],
    ['Maturity', btp.expiry_date],
    ['Annual coupon', annualCoupon(btp) == null ? '—' : `${btp.coupon}%`],
    ['MOT coupon per payment', btp.period_coupon == null ? '—' : `${btp.period_coupon}%`],
  ];
  if (btp.analytics_available) facts.push(
    ['Net annual yield', percent(btp.ytm_net)], ['Gross annual yield', percent(btp.ytm_gross)],
    ['Net return to maturity', percent(btp.total_return_net)], ['Gross return to maturity', percent(btp.total_return_gross)],
    ['Modified duration', `${btp.duration_mod.toFixed(2)} yr`], ['Macaulay duration', `${btp.duration_mac.toFixed(2)} yr`],
    ['Price change if yield rises 1 pp', percent(btp.rate_hike_impact)],
    ['Market score v2', ranked(btp) ? `${btp.score.toFixed(1)} / 100 · Tier ${btp.tier_rank}` : 'Unranked'],
  );
  return (
    <Modal opened onClose={onClose} title={btp.name} size="lg">
      <Stack>
        <Text size="sm">{btp.isin} · {btp.bond_type} · {btp.maturity_years.toFixed(2)} years to maturity</Text>
        <SimpleGrid cols={2}>
          {facts.map(([name, value]) => <div key={name}>
            <Text size="xs" c="dimmed">{name}</Text><Text fw={600}>{value}</Text>
          </div>)}
        </SimpleGrid>
        <Text size="xs" c="dimmed">Price snapshot {timestamp(btp.snapshot_at)} · Fetched {timestamp(btp.scraped_at)}</Text>
        <Alert color={btp.analytics_available ? 'blue' : 'orange'} title={btp.analytics_available ? 'Estimated returns' : 'Analytics unavailable'}>
          {btp.analytics_note}
        </Alert>
        <Anchor size="sm" href={`https://www.borsaitaliana.it/borsa/obbligazioni/mot/btp/scheda/${encodeURIComponent(btp.isin)}-MOTX.html?lang=it`} target="_blank" rel="noreferrer">
          Check terms and trading details on Borsa Italiana ↗
        </Anchor>
      </Stack>
    </Modal>
  );
}
