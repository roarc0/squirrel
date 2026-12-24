import { useEffect, useRef, useState } from 'react';
import katex from 'katex';
import { ActionIcon, Badge, Box, Code, Group, List, Paper, Stack, Text, Title, Tooltip } from '@mantine/core';
import { IconCheck, IconCopy } from '@tabler/icons-react';

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Paper
      withBorder
      radius="md"
      my="xs"
      style={{
        backgroundColor: 'light-dark(var(--mantine-color-gray-0), var(--mantine-color-dark-8))',
        borderColor: 'light-dark(var(--mantine-color-gray-3), var(--mantine-color-dark-5))',
        overflow: 'hidden',
      }}
    >
      <Group justify="space-between" px="sm" py={4} style={{ backgroundColor: 'light-dark(var(--mantine-color-gray-1), var(--mantine-color-dark-7))', borderBottom: '1px solid light-dark(var(--mantine-color-gray-3), var(--mantine-color-dark-5))' }}>
        <Badge size="xs" color="teal" variant="light" tt="lowercase" ff="monospace">
          {language || 'code'}
        </Badge>
        <Tooltip label={copied ? 'Copied!' : 'Copy Code'}>
          <ActionIcon aria-label={copied ? 'Code copied' : 'Copy code'} size="xs" variant="subtle" color={copied ? 'teal' : 'gray'} onClick={copyToClipboard}>
            {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
          </ActionIcon>
        </Tooltip>
      </Group>
      <Box p="sm" style={{ overflowX: 'auto' }}>
        <Code block style={{ backgroundColor: 'transparent', padding: 0, margin: 0, fontFamily: 'monospace', fontSize: 13, color: 'inherit', lineHeight: 1.5 }}>
          {code}
        </Code>
      </Box>
    </Paper>
  );
}

function Formula({ source, display = false }: { source: string; display?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    try {
      katex.render(source, node, {
        output: 'mathml', displayMode: display, trust: false, maxExpand: 500, maxSize: 10, strict: 'ignore',
      });
    } catch {
      node.textContent = source;
    }
  }, [source, display]);
  return <span ref={ref} style={display ? { display: 'block', overflowX: 'auto', padding: '4px 0' } : undefined} />;
}

export function MarkdownRenderer({ content }: { content: string }) {
  if (!content) return null;
  // Match complete display equations across paragraphs, skipping literal code.
  const blocks = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```|`[^`\n]+`|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g;
  const elements: React.ReactNode[] = [];
  let start = 0;
  for (const match of content.matchAll(blocks)) {
    const [full, language, code, dollars, brackets] = match;
    if (full.startsWith('`') && code === undefined) continue;
    if (match.index > start) {
      elements.push(<TextMarkdown key={`text-${start}`} text={content.slice(start, match.index)} />);
    }
    elements.push(code !== undefined
      ? <CodeBlock key={match.index} code={code.replace(/\n$/, '')} language={language} />
      : <Formula key={match.index} source={(dollars ?? brackets).trim()} display />);
    start = match.index + full.length;
  }
  if (start < content.length) elements.push(<TextMarkdown key={`text-${start}`} text={content.slice(start)} />);
  return <Stack gap="xs">{elements}</Stack>;
}

function TextMarkdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const renderedLines: React.ReactNode[] = [];

  let inList = false;
  let listItems: React.ReactNode[] = [];

  const flushList = () => {
    if (inList && listItems.length > 0) {
      renderedLines.push(
        <List key={`list-${renderedLines.length}`} size="sm" spacing={3} my={4} withPadding>
          {listItems}
        </List>
      );
      listItems = [];
      inList = false;
    }
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      return;
    }

    // Check headings
    if (trimmed.startsWith('# ')) {
      flushList();
      renderedLines.push(<Title key={idx} order={3} mt="xs" mb={4}>{formatInline(trimmed.substring(2))}</Title>);
      return;
    }
    if (trimmed.startsWith('## ')) {
      flushList();
      renderedLines.push(<Title key={idx} order={4} mt="xs" mb={4}>{formatInline(trimmed.substring(3))}</Title>);
      return;
    }
    if (trimmed.startsWith('### ')) {
      flushList();
      renderedLines.push(<Title key={idx} order={5} mt="xs" mb={4}>{formatInline(trimmed.substring(4))}</Title>);
      return;
    }

    // Check bullet lists
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || /^\d+\.\s/.test(trimmed)) {
      inList = true;
      const bulletText = trimmed.replace(/^([-*]|\d+\.)\s+/, '');
      listItems.push(<List.Item key={idx}>{formatInline(bulletText)}</List.Item>);
      return;
    }

    flushList();
    renderedLines.push(
      <Text key={idx} size="sm" style={{ lineHeight: 1.6, wordBreak: 'break-word' }}>
        {formatInline(line)}
      </Text>
    );
  });

  flushList();

  return <Box>{renderedLines}</Box>;
}

function formatInline(text: string): React.ReactNode[] {
  // Parse inline code `code`, **bold**, *italic*
  const tokens = text.split(/(`[^`]+`|\\\(.+?\\\)|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((token, i) => {
    if (token.startsWith('\\(') && token.endsWith('\\)')) {
      return <Formula key={i} source={token.slice(2, -2)} />;
    }
    if (token.startsWith('`') && token.endsWith('`')) {
      return (
        <Code key={i} color="teal" variant="light" style={{ padding: '2px 6px', fontSize: '0.85em' }}>
          {token.slice(1, -1)}
        </Code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**')) {
      return <Text span fw={700} key={i}>{token.slice(2, -2)}</Text>;
    }
    if (token.startsWith('*') && token.endsWith('*')) {
      return <Text span fs="italic" key={i}>{token.slice(1, -1)}</Text>;
    }
    return token;
  });
}
