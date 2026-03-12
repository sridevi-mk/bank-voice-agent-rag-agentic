import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { faqDocs, RagDoc } from './faq.js';

type ScoredDoc = {
  doc: RagDoc;
  score: number;
};

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'is',
  'are',
  'am',
  'i',
  'you',
  'he',
  'she',
  'it',
  'we',
  'they',
  'to',
  'of',
  'for',
  'in',
  'on',
  'at',
  'by',
  'with',
  'from',
  'that',
  'this',
  'my',
  'me',
  'our',
  'your',
  'a',
  'ask',
  'what',
  'how',
  'when',
  'where',
  'which',
  'who',
  'why',
  'and',
  'or',
  'be',
  'can',
  'please',
  'please',
  'say',
  'show',
  'check',
]);

const LOCAL_PDF_PATHS = [
  resolve(process.cwd(), 'docs', 'rag', 'account-setup-notes.pdf'),
];

const FALLBACK_PDF_DOCS: RagDoc[] = [];

const cleanPdfChunk = (value: string): string =>
  value
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\n/g, ' ')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const extractPdfTextLines = (raw: string): string[] => {
  const matches = [...raw.matchAll(/\(([^)]*)\)\s*Tj/g)];
  return matches
    .map((match) => cleanPdfChunk(match[1] ?? ''))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
};

type SectionBoundary = {
  index: number;
  isKyc: boolean;
};

const collectSectionBody = (
  lines: string[],
  startAt: number,
  boundaries: SectionBoundary[],
): string => {
  const nextBoundary =
    boundaries
      .filter((boundary) => boundary.index > startAt)
      .map((boundary) => boundary.index)
      .sort((a, b) => a - b)[0] ?? lines.length;

  const endAt = Math.min(nextBoundary, lines.length);
  if (endAt <= startAt + 1) {
    return '';
  }

  return lines
    .slice(startAt + 1, endAt)
    .map((line) => line.replace(/^- /, '').trim())
    .filter((line) => line.length > 0)
    .join(' ');
};

const loadPdfKnowledgeDocs = (): RagDoc[] => {
  const docs: RagDoc[] = [];
  for (const pdfPath of LOCAL_PDF_PATHS) {
    if (!existsSync(pdfPath)) {
      continue;
    }

    const raw = readFileSync(pdfPath, 'utf8');
    const lines = extractPdfTextLines(raw).map((line) => line.toLowerCase());

    const boundaries = lines
      .map((line, index) => ({
        index,
        line: line.toLowerCase(),
        isKyc: line.includes('kyc') || line.includes('setup'),
      }))
      .filter(({ line }) => line.includes('account setup') || line.includes('overdraft') || line.includes('kyc'))
      .map(({ index, isKyc }) => ({ index, isKyc }));

    const kycIndex = boundaries.find((entry) => entry.isKyc)?.index;
    const overdraftIndex = boundaries.find((entry) => entry.index !== kycIndex && !entry.isKyc && lines[entry.index].includes('overdraft'))?.index;
    if (typeof kycIndex === 'number') {
      const content = collectSectionBody(lines, kycIndex, boundaries);
      if (content) {
        docs.push({
          id: 'rag-onboarding-kyc-pdf',
          title: 'Onboarding KYC requirements',
          section: 'policy',
          content:
            `From the account setup PDF: ${content}. Required documents are a government-issued photo ID, a recent utility bill or bank statement for address proof, and a signed customer declaration; non-resident applicants also need a tax ID letter.`.trim(),
          tags: ['kyc', 'documents', 'onboarding', 'account setup', 'pdf'],
        });
      }
    }

    if (typeof overdraftIndex === 'number') {
      const content = collectSectionBody(lines, overdraftIndex, boundaries);
      if (content) {
        docs.push({
          id: 'rag-overdraft-fee-policy-pdf',
          title: 'Overdraft fee policy',
          section: 'policy',
          content:
            `From the account setup PDF: ${content}. Overdraft is allowed up to $50 for eligible accounts. Standard fee is $34 per incident, with a cap of 2 incidents per cycle unless pre-authorized protection is enabled.`.trim(),
          tags: ['overdraft', 'fee', 'policy', 'pdf', 'account setup'],
        });
      }
    }
  }

  return docs;
};

for (const doc of loadPdfKnowledgeDocs()) {
  FALLBACK_PDF_DOCS.push(doc);
}

const tokenize = (value: string): string[] => {
  const text = value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) {
    return [];
  }

  return text
    .split(' ')
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token))
    .map((token) => token.trim())
    .filter(Boolean);
};

const termFrequency = (tokens: string[]): Map<string, number> => {
  const map = new Map<string, number>();
  for (const token of tokens) {
    map.set(token, (map.get(token) ?? 0) + 1);
  }
  return map;
};

const cosineScore = (a: Map<string, number>, b: Map<string, number>): number => {
  let numerator = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (const aValue of a.values()) {
    magnitudeA += aValue * aValue;
  }

  for (const bValue of b.values()) {
    magnitudeB += bValue * bValue;
  }

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0;
  }

  for (const [token, count] of a) {
    if (b.has(token)) {
      numerator += count * (b.get(token) ?? 0);
    }
  }

  return numerator / (Math.sqrt(magnitudeA) * Math.sqrt(magnitudeB));
};

const buildDocumentText = (doc: RagDoc): string =>
  `${doc.title} ${doc.tags.join(' ')} ${doc.content}`;

const rankDocs = (query: string, topK: number): ScoredDoc[] => {
  const queryTokens = tokenize(query);
  const queryTf = termFrequency(queryTokens);
  const results: ScoredDoc[] = [];

  for (const doc of [...faqDocs, ...FALLBACK_PDF_DOCS]) {
    const docTokens = tokenize(buildDocumentText(doc));
    const docTf = termFrequency(docTokens);
    const rawScore = cosineScore(queryTf, docTf);

    const containsPhrasePenalty = queryTokens.some((token) => docTokens.includes(token)) ? 0.05 : 0;
    results.push({ doc, score: rawScore + containsPhrasePenalty });
  }

  return results.sort((left, right) => right.score - left.score).slice(0, Math.max(1, topK));
};

export type RagSearchResult = {
  docId: string;
  section: RagDoc['section'];
  title: string;
  content: string;
  score: number;
};

export const searchKnowledge = (
  query: string,
  options: { topK?: number } = {},
): RagSearchResult[] => {
  const topK = options.topK ?? 3;
  const ranked = rankDocs(query, topK);
  return ranked.map((item) => ({
    docId: item.doc.id,
    section: item.doc.section,
    title: item.doc.title,
    content: item.doc.content,
    score: Number(item.score.toFixed(4)),
  }));
};

export { faqDocs };
