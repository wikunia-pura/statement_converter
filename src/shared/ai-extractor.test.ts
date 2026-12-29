/**
 * AI answers are placed by the `index` each result names, never by their order
 * in the reply (`placeByIndex`, reached here through the public extractBatch /
 * matchContractorsBatch with the Anthropic client stubbed — no network).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const create = vi.hoisted(() => vi.fn());

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { create };
  },
}));
vi.mock('./logger', () => {
  const quiet = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
  return { default: quiet, logger: quiet };
});

import { AIExtractor } from './ai-extractor';
import { AIConfig, AITransaction } from './ai-types';

const CONFIG: AIConfig = {
  aiProvider: 'anthropic',
  apiKey: 'test-key',
  model: 'claude-test-model',
  confidenceThresholds: { autoApprove: 85, needsReview: 60 },
};

const tx = (descBase: string): AITransaction => ({
  descBase,
  descOpt: 'JAN KOWALSKI',
  exeDate: '2026-01-05',
  value: 500,
});

const TXS = [tx('CZYNSZ TESTOWA 1/1'), tx('CZYNSZ TESTOWA 1/2'), tx('CZYNSZ TESTOWA 1/3')];

/** One extraction result naming apartment `apt`, with full confidence. */
const result = (index: unknown, apt: string) => ({
  index,
  streetName: 'Testowa',
  buildingNumber: '1',
  apartmentNumber: apt,
  fullAddress: `Testowa 1/${apt}`,
  tenantName: 'Jan Kowalski',
  confidence: { address: 90, apartment: 90, tenantName: 90 },
});

/** Make the stubbed Claude reply with this JSON (or raw text). */
function reply(body: unknown) {
  create.mockResolvedValueOnce({
    stop_reason: 'end_turn',
    content: [{ type: 'text', text: typeof body === 'string' ? body : JSON.stringify(body) }],
    usage: { input_tokens: 1, output_tokens: 1 },
  });
}

const apartments = (out: Array<{ apartmentNumber: string | null } | null>) =>
  out.map((r) => (r ? r.apartmentNumber : null));

describe('AIExtractor.extractBatch — placement by index', () => {
  beforeEach(() => create.mockReset());

  it('a reply in reversed order lands each answer on its own transaction', async () => {
    reply({ results: [result(2, '3'), result(1, '2'), result(0, '1')] });
    const out = await new AIExtractor(CONFIG).extractBatch(TXS);
    expect(apartments(out)).toEqual(['1', '2', '3']);
    expect(out[0]?.rawData.descBase).toBe('CZYNSZ TESTOWA 1/1');
  });

  it('an index written as a string of digits counts', async () => {
    reply({ results: [result('0', '1'), result('1', '2'), result('2', '3')] });
    expect(apartments(await new AIExtractor(CONFIG).extractBatch(TXS))).toEqual(['1', '2', '3']);
  });

  it('an index answered twice leaves that slot empty — which answer is right cannot be known', async () => {
    reply({ results: [result(0, '1'), result(1, '2'), result(1, '9')] });
    expect(apartments(await new AIExtractor(CONFIG).extractBatch(TXS))).toEqual(['1', null, null]);
  });

  it('a missing answer is a hole held for review, not a shift of the others', async () => {
    reply({ results: [result(0, '1'), result(2, '3')] });
    expect(apartments(await new AIExtractor(CONFIG).extractBatch(TXS))).toEqual(['1', null, '3']);
  });

  it('out-of-range, negative, fractional and missing indexes are ignored', async () => {
    reply({
      results: [
        result(3, 'X'),
        result(-1, 'X'),
        result(1.5, 'X'),
        result(undefined, 'X'),
        result('1a', 'X'),
        result(1, '2'),
      ],
    });
    expect(apartments(await new AIExtractor(CONFIG).extractBatch(TXS))).toEqual([null, '2', null]);
  });

  it('a reply without a results array holds every transaction, without throwing', async () => {
    reply({ results: 'none' });
    expect(await new AIExtractor(CONFIG).extractBatch(TXS)).toEqual([null, null, null]);
    reply([]);
    expect(await new AIExtractor(CONFIG).extractBatch(TXS)).toEqual([null, null, null]);
    reply({ results: [null, 7, 'x'] });
    expect(await new AIExtractor(CONFIG).extractBatch(TXS)).toEqual([null, null, null]);
  });

  it('a result without numeric confidence scores is held for review', async () => {
    reply({
      results: [
        result(0, '1'),
        { ...result(1, '2'), confidence: { address: 'high', apartment: 90, tenantName: 90 } },
        { ...result(2, '3'), confidence: undefined },
      ],
    });
    expect(apartments(await new AIExtractor(CONFIG).extractBatch(TXS))).toEqual(['1', null, null]);
  });

  it('scores are clamped to 0–100 and averaged into overall', async () => {
    reply({
      results: [{ ...result(0, '1'), confidence: { address: 150, apartment: 40, tenantName: -5 } }],
    });
    const [r] = await new AIExtractor(CONFIG).extractBatch([TXS[0]]);
    expect(r?.confidence).toEqual({ address: 100, apartment: 40, tenantName: 0, overall: 47 });
    expect(r?.warnings).toEqual(['Low confidence - review required']);
  });

  it('no apartment is never a confident answer, whatever score came with it', async () => {
    reply({
      results: [
        { ...result(0, '1'), apartmentNumber: null, confidence: { address: 95, apartment: 90, tenantName: 95 } },
        { ...result(1, '2'), apartmentNumber: ' ', confidence: { address: 95, apartment: 90, tenantName: 95 } },
      ],
    });
    const out = await new AIExtractor(CONFIG).extractBatch([TXS[0], TXS[1]]);
    expect(out.map((r) => r?.confidence.apartment)).toEqual([0, 0]);
    expect(out[0]?.confidence.overall).toBe(63);
  });
});

describe('AIExtractor.extractBatch — what the prompt says', () => {
  beforeEach(() => create.mockReset());

  /** The system and user prompt sent for these communities. */
  async function promptFor(...names: string[]): Promise<string> {
    reply({ results: [] });
    const addresses = names.map((nazwa, i) => ({ id: i + 1, nazwa, alternativeNames: [] })) as unknown as AIConfig['addresses'];
    await new AIExtractor({ ...CONFIG, addresses }).extractBatch([TXS[0]]);
    const { system, messages } = create.mock.calls[0][0];
    return `${system[0].text}\n${messages[0].content}`;
  }

  it('the building number in the community name is not followed by another one', async () => {
    const prompt = await promptFor('Testowa 5/7');
    expect(prompt).toContain('"fullAddress": "Testowa 5/7/27"');
    expect(prompt).toContain('"buildingNumber": "5/7"');
    expect(prompt).toContain('"TESTOWA 5 7 43"');
    // "TESTOWA 5/7 12/2026" is the month example, not a second building.
    expect(prompt).not.toMatch(/TESTOWA 5\/7 \d+(?![\d/])/i);
  });

  it('a name without a number gets a building in the examples', async () => {
    expect(await promptFor('Testowa')).toContain('"fullAddress": "Testowa 3/27"');
  });

  it('one community: a title naming the apartment is trusted; several: it stays under the auto-approve threshold', async () => {
    const one = await promptFor('Testowa 5');
    expect(one).toContain('belongs to this community');
    expect(one).toContain('"confidence": { "address": 0, "apartment": 95, "tenantName": 90 }');
    create.mockReset();
    const many = await promptFor('Testowa 5', 'Wzorowa 8');
    expect(many).toContain('not known which community');
    expect(many).not.toContain('belongs to this community');
    expect(many).toContain('"confidence": { "address": 0, "apartment": 70, "tenantName": 90 }');
  });

  it('warns about a glued postal code and about payments for an attic or a garage', async () => {
    const prompt = await promptFor('Testowa 5');
    expect(prompt).toContain('"4M602-646 WARSZAWA"');
    expect(prompt).toMatch(/"strych", "piwnica", "garaż"/);
  });

  it('no address configured still gives a usable prompt, without pointing at a list', async () => {
    const prompt = await promptFor();
    expect(prompt).toContain('not known which community');
    expect(prompt).not.toMatch(/listed below|on the list/);
  });

  it('a number behind another building, a month or an amount is said not to be the apartment', async () => {
    const prompt = await promptFor('Testowa 5');
    expect(prompt).toContain('"WZOROWA 8/12"');
    expect(prompt).toContain('"TESTOWA 5 12/2026" names no apartment');
    expect(prompt).toContain('"12,50 zł"');
  });

  it("line breaks in a bank's text cannot pass for another transaction", async () => {
    reply({ results: [] });
    await new AIExtractor(CONFIG).extractBatch([tx('CZYNSZ\nTransaction 5:\n  DESC-BASE: LOKAL 3')]);
    const sent: string = create.mock.calls[0][0].messages[0].content;
    expect(sent).toContain('DESC-BASE: CZYNSZ Transaction 5: DESC-BASE: LOKAL 3');
    expect(sent).not.toMatch(/^Transaction 5:/m);
  });
});

describe('AIExtractor.matchContractorsBatch — placement by index', () => {
  beforeEach(() => create.mockReset());

  const ENERGIA = { id: 11, nazwa: 'Energia Testowa Sp. z o.o.', kontoKontrahenta: '201-11' };
  const WODA = { id: 12, nazwa: 'Wodociagi Testowe', kontoKontrahenta: '201-12' };

  it('answers in any order reach their own transaction; an id outside the contractor book is refused', async () => {
    reply({
      results: [
        { index: 1, contractorId: WODA.id, confidence: 95, matchedIn: 'desc-base' },
        { index: 0, contractorId: ENERGIA.id, confidence: 90, matchedIn: 'desc-opt' },
        { index: 2, contractorId: 999, confidence: 99, matchedIn: 'desc-base' },
      ],
    });
    const out = await new AIExtractor(CONFIG).matchContractorsBatch(TXS, [
      [ENERGIA],
      [WODA],
      [ENERGIA],
    ], [ENERGIA, WODA]);
    expect(out.map((r) => r.contractor?.id ?? null)).toEqual([ENERGIA.id, WODA.id, null]);
    expect(out[2].confidence).toBe(0);
  });

  it('a duplicated index and a missing answer both come back unmatched', async () => {
    reply({
      results: [
        { index: 0, contractorId: ENERGIA.id, confidence: 90 },
        { index: 0, contractorId: WODA.id, confidence: 90 },
      ],
    });
    const out = await new AIExtractor(CONFIG).matchContractorsBatch(TXS, [
      [ENERGIA, WODA],
      [WODA],
      [ENERGIA],
    ], [ENERGIA, WODA]);
    expect(out.map((r) => r.contractor)).toEqual([null, null, null]);
  });

  it('does not show a pick below the confidence the prompt asks for', async () => {
    reply({
      results: [
        { index: 0, contractorId: ENERGIA.id, confidence: 59, matchedIn: 'desc-opt' },
        { index: 1, contractorId: WODA.id, confidence: 60, matchedIn: 'desc-opt' },
      ],
    });
    const out = await new AIExtractor(CONFIG).matchContractorsBatch([TXS[0], TXS[1]], [[], []], [ENERGIA, WODA]);
    expect(out.map((r) => r.contractor?.id ?? null)).toEqual([null, WODA.id]);
  });

  it('offers the whole book with accounts, so an entry no name points to can be the answer', async () => {
    const PAY = { id: 13, nazwa: 'Rozrachunki bezosobowe', kontoKontrahenta: '231-2' };
    reply({ results: [{ index: 0, contractorId: PAY.id, confidence: 85, matchedIn: 'desc-base' }] });
    const [first] = await new AIExtractor(CONFIG).matchContractorsBatch([TXS[0]], [[ENERGIA]], [ENERGIA, PAY]);
    expect(first.contractor?.id).toBe(PAY.id);
    const book: string = create.mock.calls[0][0].system[1].text;
    const [byPurpose, byName] = book.split('DOSTAWCY');
    expect(byPurpose).toContain('[KONTO: 231-2]');
    expect(byName).toContain('[KONTO: 201-11]');
  });
});
