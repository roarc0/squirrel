const aliases: Record<string, string> = {
  allocation: 'drift asset mix targets',
  'monthly-pac': 'recurring contributions savings plan',
  'gain-and-cash-flows': 'net gain profit loss deposits',
  currencies: 'fx hedging',
  drawdown: 'peak to trough',
};

const words = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function parseGuide(markdown: string) {
  const [intro, ...sections] = markdown.replaceAll('\r\n', '\n').split(/^## /m);
  const links = [...intro.matchAll(/^\| ([^|]+) \| (.+) \|$/gm)].flatMap(([, group, cells]) =>
    [...cells.matchAll(/\[([^\]]+)\]\(#([a-z0-9-]+)\)/g)].map(([, title, id]) => ({ group, title, id })));
  return sections.flatMap(section => {
    const [title, ...lines] = section.trim().split('\n');
    const link = links.find(l => l.title === title);
    const paragraphs = lines.filter(Boolean);
    if (!link || !paragraphs.length) return [];
    const plain = paragraphs.map(p => p.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replaceAll('**', ''));
    return { ...link, paragraphs, excerpt: plain[0], search: ' ' + words([title, link.group, aliases[link.id], ...plain].join(' ')) };
  });
}

export type Topic = ReturnType<typeof parseGuide>[number];

export function searchGuide(topics: Topic[], query: string) {
  const q = words(query);
  if (!q) return query.trim() ? [] : topics;
  return topics.filter(t => t.search.includes(' ' + q))
    .sort((a, b) => Number(b.title.toLowerCase().includes(q)) - Number(a.title.toLowerCase().includes(q)));
}

const sources = new Set(['economiapertutti.bancaditalia.it', 'www.ecb.europa.eu', 'www.investor.gov', 'europa.eu', 'www.justetf.com']);

export function guideSource(link: string) {
  if (/^\.\.\/(?:backend\/pkg\/(?:backtest|riskmetrics)\/)?README\.md(?:#[a-z0-9-]+)?$/.test(link))
    return 'https://github.com/roarc0/squirrel/blob/main/' + link.slice(3);
  if (!URL.canParse(link)) return;
  const url = new URL(link);
  if (url.protocol === 'https:' && sources.has(url.hostname) && !url.port && !url.username && !url.password) return url.href;
}
