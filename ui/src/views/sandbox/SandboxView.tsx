import { useMemo, useState } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Combobox,
  Divider,
  Group,
  InputBase,
  NumberInput,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  useCombobox,
} from '@mantine/core';
import { IconPencil, IconTrash, IconCopy, IconPlus } from '@tabler/icons-react';
import { AllocationBar } from '../../components/AllocationBar';
import { DraftEditor } from './DraftEditor';
import { DataTable } from '../../components/DataTable';
import { MetricCard } from '../../components/MetricCard';
import { Chip } from '../../components/Chip';
import { Empty } from '../../components/Empty';
import { label, minor, money, percent } from '../../utils/format';
import { useConfirmDelete } from '../../components/ConfirmDeleteModal';
import { ViewShell } from '../../components/ViewShell';
import { SectionHeader } from '../../components/SectionHeader';
import { updateProfile, useProfile } from '../../hooks/useProfile';

import { DEFAULT_PRESETS, modelPortfolios, type DraftPortfolio } from '../../utils/modelPortfolios';

function saveCustomDrafts(drafts: DraftPortfolio[]) {
  const customOnly = drafts.filter(d => !d.id.startsWith('preset-'));
  const persisted = JSON.stringify(customOnly);
  updateProfile({ draft_portfolios_json: persisted });
}

function PortfolioOptionContent({ draft }: { draft: DraftPortfolio }) {
  const isPreset = draft.id.startsWith('preset-');
  const targetSum = draft.allocations.reduce((a, b) => a + (b.target_pct || 0), 0);
  return (
    <Stack gap={2} py={2}>
      <Group justify="space-between" wrap="nowrap">
        <Text fw={700} size="sm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
          {draft.name}
        </Text>
        <Badge size="xs" color={isPreset ? 'gray' : 'violet'} variant={isPreset ? 'subtle' : 'light'} style={{ flexShrink: 0 }}>
          {isPreset ? 'Preset' : 'Custom'}
        </Badge>
      </Group>
      <Text size="xs" c="dimmed" lineClamp={1}>{draft.description}</Text>
      <Group gap="xs">
        <Text size="xs" c="dimmed">{draft.allocations.length} instruments</Text>
        <Badge size="xs" color={Math.abs(targetSum - 100) < 0.1 ? 'teal' : 'orange'} variant="dot">
          {targetSum}%
        </Badge>
      </Group>
    </Stack>
  );
}

export function SandboxView({onCompare}: {onCompare: (id: string) => void}) {
  const [profile] = useProfile();
  const drafts = useMemo(() => modelPortfolios(profile.draft_portfolios_json), [profile.draft_portfolios_json]);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [editingDraft, setEditingDraft] = useState<DraftPortfolio | null>(null);
  const [simulatedPacMonthly, setSimulatedPacMonthly] = useState<number>(300);
  const [success, setSuccess] = useState('');

  const combobox = useCombobox({ onDropdownClose: () => combobox.resetSelectedOption() });

  const activeDraft = drafts.find(d => d.id === selectedId) || drafts[0];

  const handleCreateNew = () => {
    const newDraft: DraftPortfolio = {
      id: `draft-${Date.now()}`,
      name: 'Custom Model Allocation',
      description: 'Experimental allocation weights model.',
      updatedAt: new Date().toISOString().slice(0, 10),
      allocations: [
        { name: 'Core MSCI World ETF', asset_class: 'equity', ter_bps: 20, target_pct: 70, pac_share_pct: 70 },
        { name: 'Emerging Markets ETF', asset_class: 'equity', ter_bps: 18, target_pct: 30, pac_share_pct: 30 },
      ],
    };
    setEditingDraft(newDraft);
  };

  const handleClone = (draft: DraftPortfolio) => {
    const cloned: DraftPortfolio = {
      ...draft,
      id: `draft-${Date.now()}`,
      name: `${draft.name} (Copy)`,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    const next = [...drafts, cloned];
    saveCustomDrafts(next);
    setSelectedId(cloned.id);
    setSuccess(`Cloned "${draft.name}" as a new custom draft!`);
    setTimeout(() => setSuccess(''), 3000);
  };

  const { confirmDelete, modal: confirmDeleteModal } = useConfirmDelete();

  const handleDelete = (draft: DraftPortfolio) => {
    if (draft.id.startsWith('preset-')) return;
    confirmDelete('draft portfolio', draft.name, () => {
      const next = drafts.filter(d => d.id !== draft.id);
      saveCustomDrafts(next);
      setSelectedId(next[0]?.id || DEFAULT_PRESETS[0].id);
    });
  };

  const saveDraft = (draft: DraftPortfolio) => {
    const exists = drafts.some(d => d.id === draft.id);
    const next = exists
      ? drafts.map(d => (d.id === draft.id ? draft : d))
      : [...drafts, draft];
    saveCustomDrafts(next);
    setSelectedId(draft.id);
    setEditingDraft(null);
    setSuccess('Draft updated.');
    setTimeout(() => setSuccess(''), 3000);
  };

  let totalTargetPct = 0, totalPacSharePct = 0;
  const monthlyMinor = minor(simulatedPacMonthly);
  let weightedTer = 0;
  let missingTer = false;
  const classMap = new Map<string, number>();
  for (const alloc of activeDraft?.allocations ?? []) {
    totalTargetPct += alloc.target_pct ?? 0;
    totalPacSharePct += alloc.pac_share_pct ?? 0;
    const ac = label(alloc.asset_class || 'other');
    classMap.set(ac, (classMap.get(ac) ?? 0) + (alloc.target_pct ?? 0));
    if (alloc.target_pct > 0 && alloc.ter_bps === undefined) missingTer = true;
    weightedTer += (alloc.target_pct ?? 0) * (alloc.ter_bps ?? 0);
  }
  const terBps = totalTargetPct > 0 && !missingTer ? weightedTer / totalTargetPct : undefined;
  const annualFee = terBps === undefined ? undefined : Math.round(monthlyMinor * 12 * terBps / 10000);

  return (
    <ViewShell>
      <SectionHeader
        title="Sandbox"
        subtitle="Select a classic model portfolio or experiment with custom target allocations."
        actions={
          <Group gap="xs" align="center">
            <Combobox
              store={combobox}
              onOptionSubmit={val => { setSelectedId(val); combobox.closeDropdown(); }}
              width="min(360px, calc(100vw - 24px))"
              position="bottom-end"
            >
              <Combobox.Target>
                <InputBase
                  component="button"
                  type="button"
                  pointer
                  rightSection={<Combobox.Chevron />}
                  rightSectionPointerEvents="none"
                  onClick={() => combobox.toggleDropdown()}
                  size="xs" w={280} maw="100%"
                >
                  <Text size="sm" truncate>
                    {activeDraft?.name ?? 'Pick a portfolio...'}
                  </Text>
                </InputBase>
              </Combobox.Target>
              <Combobox.Dropdown>
                <ScrollArea.Autosize mah={420} type="scroll">
                  <Combobox.Options>
                    <Combobox.Group label="Standard Classic Portfolios">
                      {DEFAULT_PRESETS.map(d => (
                        <Combobox.Option value={d.id} key={d.id} active={d.id === selectedId}>
                          <PortfolioOptionContent draft={d} />
                        </Combobox.Option>
                      ))}
                    </Combobox.Group>
                    {drafts.some(d => !d.id.startsWith('preset-')) && (
                      <Combobox.Group label="Custom Saved Drafts">
                        {drafts.filter(d => !d.id.startsWith('preset-')).map(d => (
                          <Combobox.Option value={d.id} key={d.id} active={d.id === selectedId}>
                            <PortfolioOptionContent draft={d} />
                          </Combobox.Option>
                        ))}
                      </Combobox.Group>
                    )}
                  </Combobox.Options>
                </ScrollArea.Autosize>
              </Combobox.Dropdown>
            </Combobox>
            <Button size="xs" leftSection={<IconPlus size={14} />} onClick={handleCreateNew}>
              New draft
            </Button>
          </Group>
        }
      />

      {success && <Alert color="teal">{success}</Alert>}

      {activeDraft ? (
        <Stack gap="md">
          <Card className="metric" p="lg" radius="lg">
            <Group justify="space-between" align="start" mb="xs">
              <Box>
                <Group gap="xs" mb={2}>
                  <Text size="xl" fw={800}>
                    {activeDraft.name}
                  </Text>
                  {activeDraft.id.startsWith('preset-') ? (
                    <Badge color="gray">Preset</Badge>
                  ) : (
                    <Badge color="violet">Custom model</Badge>
                  )}
                </Group>
                <Text size="sm" c="dimmed">
                  {activeDraft.description}
                </Text>
              </Box>

              <Group gap="xs">
                <Button size="xs" variant="light" onClick={() => onCompare(activeDraft.id)}>Compare in Backtest</Button>
                <Button
                  size="xs"
                  variant="default"
                  leftSection={<IconCopy size={14} />}
                  onClick={() => handleClone(activeDraft)}
                >
                  Clone
                </Button>
                {!activeDraft.id.startsWith('preset-') && (
                  <>
                    <Button
                      size="xs"
                      variant="default"
                      leftSection={<IconPencil size={14} />}
                      onClick={() => setEditingDraft(activeDraft)}
                    >
                      Edit
                    </Button>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      leftSection={<IconTrash size={14} />}
                      onClick={() => handleDelete(activeDraft)}
                    >
                      Delete
                    </Button>
                  </>
                )}
              </Group>
            </Group>

            <Divider my="sm" />

            <SimpleGrid cols={{ base: 2, sm: 4 }} mb="md">
              <MetricCard label="Target allocation" color={Math.abs(totalTargetPct - 100) < 0.1 ? 'teal' : 'orange'}
                value={totalTargetPct + '%'} />
              <MetricCard label="PAC share total" color="teal" value={totalPacSharePct + '%'} />
              <MetricCard label="Weighted TER" value={percent(terBps)} detail={missingTer ? 'Missing fund fees' : undefined} />
              <MetricCard label="Annual fees" color="orange" value={annualFee === undefined ? '—' : money(-annualFee, 'EUR')}
                detail="On one year of deposits at target weights" />
            </SimpleGrid>

            <Text size="xs" fw={700} c="dimmed" mb={4}>Asset allocation</Text>
            <AllocationBar
              total={totalTargetPct}
              segments={[...classMap].map(([ac, val]) => ({ label: ac, value: val }))}
            />
          </Card>

          <DataTable rows={activeDraft.allocations} rowKey={(_, index) => index} minWidth={495} compact
            toolbar={<Group justify="space-between" gap="xs">
              <Text fw={700} size="sm">Model holdings and allocation</Text>
              <Text size="xs" c="dimmed">{activeDraft.allocations.length} allocation targets</Text>
            </Group>}
            columns={[
              { key: 'name', label: 'Instrument / Index', pinned: true, wrap: true, width: '40%', minWidth: 145, maxWidth: 240,
                render: item => <>
                  <Text size="sm" fw={600}>{item.name}</Text>
                  {item.isin && <Text size="xs" c="dimmed">ISIN: {item.isin}</Text>}
                </> },
              { key: 'target', label: 'Target', align: 'right', render: item => item.target_pct + '%' },
              { key: 'pac', label: 'PAC share', align: 'right',
                render: item => item.pac_share_pct === undefined ? '—' : item.pac_share_pct + '%' },
              { key: 'asset_class', label: 'Asset class', render: item => <Chip>{label(item.asset_class || 'other')}</Chip> },
              { key: 'ter', label: 'TER', align: 'right', render: item => percent(item.ter_bps) },
            ]} />

          <Card className="metric" p="lg" radius="lg">
            <Group justify="space-between" align="center" mb="xs">
              <Text fw={750} size="md">PAC projections</Text>
              <Group gap="xs">
                <Text size="xs" c="dimmed">Simulated monthly deposit</Text>
                <NumberInput
                  w={120}
                  size="xs"
                  aria-label="Simulated monthly deposit"
                  prefix="€"
                  min={0}
                  decimalScale={2}
                  value={simulatedPacMonthly}
                  onChange={v => setSimulatedPacMonthly(Number(v || 0))}
                />
              </Group>
            </Group>

            <SimpleGrid cols={{ base: 1, sm: 4 }} mt="xs">
              <MetricCard label="Monthly deposit" color="teal" value={money(monthlyMinor, 'EUR') + '/mo'} />
              <MetricCard label="Yearly PAC capital" color="teal" value={money(monthlyMinor * 12, 'EUR') + '/yr'} />
              <MetricCard label="5-year total PAC" value={money(monthlyMinor * 60, 'EUR')} />
              <MetricCard label="10-year total PAC" value={money(monthlyMinor * 120, 'EUR')} />
            </SimpleGrid>
          </Card>
        </Stack>
      ) : (
        <Empty title="No Draft Selected" text="Choose a portfolio from the selector above or create a new one." />
      )}

      {editingDraft && <DraftEditor initial={editingDraft} close={() => setEditingDraft(null)} save={saveDraft} />}
      {confirmDeleteModal}
    </ViewShell>
  );
}
