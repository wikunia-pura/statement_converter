/**
 * Shared AI Extractor using Claude/OpenAI
 * Converter-independent — for complex cases that regex can't handle.
 * Each converter maps its bank-specific transaction to AITransaction before calling this.
 */

import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { AITransaction, AIExtractedData, AIExtractionResponse, AIConfig } from './ai-types';
import { DEFAULT_AI_MODEL, maxTokensFor, modelRequestFields } from './ai-models';
import logger from './logger';

function logCacheUsage(label: string, usage: unknown): void {
  const u = usage as Record<string, number | undefined> | undefined;
  if (!u) return;
  const created = u.cache_creation_input_tokens ?? 0;
  const read = u.cache_read_input_tokens ?? 0;
  const input = u.input_tokens ?? 0;
  if (created || read) {
    logger.info(
      `[AI-EXTRACTOR/${label}] cache created=${created}, read=${read}, fresh input=${input}`,
    );
  }
}

/**
 * The answer text of a Claude reply. Picked by block type, not position: a model
 * that thinks by default opens its reply with `thinking` blocks.
 */
function responseText(message: Anthropic.Message): string {
  // A reply cut off at the ceiling is not valid JSON and would not become valid
  // on a retry either, so it must not reach the parse-error retry below.
  if (message.stop_reason === 'max_tokens') {
    throw new Error('Claude response cut off at max_tokens');
  }
  const text = message.content
    .map((block) => (block.type === 'text' ? block.text : ''))
    .join('');
  if (!text) {
    throw new Error(`No text in Claude response (stop_reason: ${message.stop_reason})`);
  }
  return text;
}

/**
 * The model's results placed by the `index` each one names — one slot per
 * transaction, null where no usable answer arrived.
 *
 * The reply's own order means nothing: a model that lists result 3 before result
 * 2 would otherwise book payer 3's apartment onto payer 2, at the model's own
 * confidence, and the extraction cache would serve that swap for a month. So a
 * result counts only through its index, and an index that is not an integer in
 * range, or that appears twice (which of the two answers belongs to it cannot be
 * known), leaves its slot empty. Empty slots become rows held for review — never
 * a guess, and never a crash of the whole conversion over one malformed reply.
 */
function placeByIndex(results: unknown, count: number, label: string): Array<Record<string, any> | null> {
  const slots: Array<Record<string, any> | null> = new Array(count).fill(null);
  if (!Array.isArray(results)) {
    logger.warn(`[AI-EXTRACTOR/${label}] reply has no "results" array — all ${count} transaction(s) held for review`);
    return slots;
  }
  const seen = new Map<number, number>();
  let rejected = 0;
  for (const result of results) {
    const raw = result && typeof result === 'object' ? (result as Record<string, any>).index : undefined;
    const index = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : raw;
    if (!Number.isInteger(index) || index < 0 || index >= count) {
      rejected++;
      continue;
    }
    seen.set(index, (seen.get(index) ?? 0) + 1);
    slots[index] = result as Record<string, any>;
  }
  let duplicated = 0;
  for (const [index, times] of seen) {
    if (times > 1) {
      slots[index] = null;
      duplicated++;
    }
  }
  const missing = slots.filter((slot) => slot === null).length;
  if (rejected || duplicated || missing) {
    logger.warn(
      `[AI-EXTRACTOR/${label}] reply for ${count} transaction(s): ${rejected} result(s) with an invalid index, ` +
        `${duplicated} index(es) answered twice, ${missing} transaction(s) left without an answer — held for review`,
    );
  }
  return slots;
}

/** A 0–100 score from the reply, or null when the model sent something else. */
function score(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : null;
}

/** A text field from the reply: a string, a number written as one ("27"), or null. */
function textField(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** Contractor as it appears in a prompt — either as a pre-filtered candidate or in the shared pool. */
type CandidateContractor = {
  id: number;
  nazwa: string;
  kontoKontrahenta: string;
  nip?: string;
  alternativeNames?: string[];
};

/** One rendered contractor line, shared by the candidate lists and the pool. */
function renderContractorLine(c: CandidateContractor, prefix: string): string {
  let line = `  ${prefix}ID:${c.id} "${c.nazwa.trim()}"`;
  if (c.kontoKontrahenta.trim()) line += ` [KONTO: ${c.kontoKontrahenta.trim()}]`;
  if (c.nip) line += ` [NIP: ${c.nip}]`;
  if (c.alternativeNames && c.alternativeNames.length > 0) {
    line += ` [ALT: ${c.alternativeNames.join(', ')}]`;
  }
  return line;
}

/**
 * Suppliers are found by name. Every other entry (salaries, the board's costs, tax
 * offices, loans, bank fees) is chosen by what a transfer is for, not by whose name
 * it carries, so no name search would ever offer it.
 */
const isSupplier = (c: CandidateContractor): boolean => c.kontoKontrahenta.trim().startsWith('201-');

/**
 * Render the whole contractor book as one block, sent once per request and marked
 * for prompt caching: the bytes are identical across every batch and every file, so
 * repeats are served from the cache at a tenth of the input price. Sorted by id so
 * they stay stable — any reordering would silently invalidate that cache.
 */
function renderContractorPool(pool: CandidateContractor[]): string {
  const sorted = [...pool].sort((a, b) => a.id - b.id);
  const lines = (entries: CandidateContractor[]) => entries.map(c => renderContractorLine(c, '')).join('\n');
  return (
    `KONTA WSPÓLNE — wybierane według tego, ZA CO jest płatność:\n${lines(sorted.filter(c => !isSupplier(c)))}\n\n` +
    `DOSTAWCY, URZĘDY I OSOBY — wybierani według tego, KOMU się płaci:\n${lines(sorted.filter(isSupplier))}`
  );
}

/** Below this the model is told to answer null, and an answer it gives anyway is not shown. */
const MIN_MATCH_CONFIDENCE = 60;

type ContractorAnswer = { contractor: any | null; confidence: number; matchedIn: 'desc-opt' | 'desc-base' | 'none'; matchedText?: string; reasoning?: string };

export class AIExtractor {
  private anthropic?: Anthropic;
  private openai?: OpenAI;
  private config: AIConfig;

  constructor(config: AIConfig) {
    this.config = config;

    if (config.aiProvider === 'anthropic' && config.apiKey) {
      this.anthropic = new Anthropic({ apiKey: config.apiKey });
    } else if (config.aiProvider === 'openai' && config.apiKey) {
      this.openai = new OpenAI({ apiKey: config.apiKey });
    }
  }

  /**
   * Retry logic with exponential backoff for transient errors
   */
  private async retryWithBackoff<T>(
    operation: () => Promise<T>,
    operationName: string,
    maxRetries: number = 3
  ): Promise<T> {
    let lastError: any;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000); // 1s, 2s, 4s, max 10s
          logger.debug(`[AI-EXTRACTOR] Retry attempt ${attempt}/${maxRetries} after ${delay}ms for ${operationName}`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
        
        return await operation();
      } catch (error) {
        lastError = error;
        
        // Check if error is retryable
        const isRetryable = this.isRetryableError(error);
        
        if (!isRetryable) {
          logger.debug(`[AI-EXTRACTOR] Non-retryable error for ${operationName}, failing immediately`);
          throw error;
        }
        
        if (attempt === maxRetries) {
          logger.error(`[AI-EXTRACTOR] Max retries (${maxRetries}) reached for ${operationName}`);
          throw error;
        }
        
        logger.warn(`[AI-EXTRACTOR] Retryable error for ${operationName} (attempt ${attempt + 1}/${maxRetries + 1}):`, 
          error instanceof Error ? error.message : error);
      }
    }
    
    throw lastError;
  }

  /**
   * Check if error is retryable (transient errors like 529, 503, timeouts)
   */
  private isRetryableError(error: any): boolean {
    if (!error || typeof error !== 'object') {
      return false;
    }
    
    // Check for HTTP status codes that are retryable
    const status = error.status || error.statusCode;
    if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529) {
      return true;
    }
    
    // Check for quota/billing errors (NOT retryable)
    const errorType = error.error?.type || '';
    const message = (error.message || '').toLowerCase();
    const code = (error.code || '').toLowerCase();
    
    if (status === 402 || 
        errorType === 'insufficient_quota' || 
        code === 'insufficient_quota' ||
        message.includes('quota') ||
        message.includes('billing') ||
        message.includes('payment required')) {
      return false; // Don't retry quota errors
    }
    
    // Check for network timeouts (retryable)
    if (message.includes('timeout') || message.includes('econnreset') || message.includes('network')) {
      return true;
    }
    
    // A sampled reply now and then carries malformed JSON (a broken \u escape in a
    // Polish word, once in ~150 Haiku 5.5 calls on the ERSTE test statements).
    // Asking again returns valid JSON, where failing would cost the whole
    // conversion its AI step.
    if (message.includes('json parse error')) {
      return true;
    }
    
    return false;
  }

  /**
   * Clean JSON response from markdown formatting
   */
  private cleanJsonResponse(text: string): string {
    let cleaned = text.trim();
    
    if (cleaned.startsWith('```json')) {
      cleaned = cleaned.slice(7);
    } else if (cleaned.startsWith('```')) {
      cleaned = cleaned.slice(3);
    }
    
    if (cleaned.endsWith('```')) {
      cleaned = cleaned.slice(0, -3);
    }
    
    return cleaned.trim();
  }

  /**
   * Parse JSON with better error handling
   */
  private parseJsonResponse(text: string): any {
    let cleaned = this.cleanJsonResponse(text);
    
    try {
      return JSON.parse(cleaned);
    } catch (error) {
      // First attempt failed - try to extract JSON from text
      // Sometimes Claude adds text after JSON or JSON is incomplete
      logger.warn('[AI-EXTRACTOR] Initial JSON parse failed, trying to extract valid JSON...');
      
      // Try to find JSON object boundaries
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      
      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
        const extracted = cleaned.substring(firstBrace, lastBrace + 1);
        try {
          logger.debug('[AI-EXTRACTOR] Attempting to parse extracted JSON (between first { and last })');
          return JSON.parse(extracted);
        } catch (extractError) {
          logger.error('[AI-EXTRACTOR] Extraction also failed');
        }
      }
      
      // If extraction failed, log detailed error
      logger.error('[AI-EXTRACTOR] Failed to parse JSON response');
      logger.error('[AI-EXTRACTOR] Raw text (first 500 chars):', text.substring(0, 500));
      logger.error('[AI-EXTRACTOR] Cleaned text (first 500 chars):', cleaned.substring(0, 500));
      logger.error('[AI-EXTRACTOR] Cleaned text (last 200 chars):', cleaned.substring(Math.max(0, cleaned.length - 200)));
      
      if (error instanceof Error) {
        throw new Error(`JSON parse error: ${error.message}. Response preview: ${cleaned.substring(0, 100)}...`);
      }
      throw new Error(`JSON parse error. Response preview: ${cleaned.substring(0, 100)}...`);
    }
  }

  /**
   * Extract data from a single transaction using AI. Null when the reply carried
   * no usable answer for it.
   */
  async extractSingle(transaction: AITransaction): Promise<AIExtractedData | null> {
    const results = await this.extractBatch([transaction]);
    return results[0];
  }

  /**
   * Extract data from multiple transactions in a single API call (batch processing).
   *
   * One slot per transaction, in input order; null where the reply had no usable
   * answer for that transaction (see placeByIndex).
   */
  async extractBatch(transactions: AITransaction[]): Promise<Array<AIExtractedData | null>> {
    logger.debug('[AI-EXTRACTOR] extractBatch called with', transactions.length, 'transactions');
    logger.debug('[AI-EXTRACTOR] Provider:', this.config.aiProvider);
    logger.debug('[AI-EXTRACTOR] TEST_AI_BILLING_ERROR env var =', process.env.TEST_AI_BILLING_ERROR);
    
    if (this.config.aiProvider === 'anthropic') {
      return this.extractWithClaude(transactions);
    } else if (this.config.aiProvider === 'openai') {
      return this.extractWithOpenAI(transactions);
    } else {
      throw new Error('No AI provider configured');
    }
  }

  /**
   * Match contractors for expense transactions using AI
   *
   * @param candidatesPerTransaction Names that resemble the transfer's text, a hint
   *   for the model; it may answer with any entry of the pool.
   * @param pool The whole contractor book, rendered once per request.
   */
  async matchContractorsBatch(
    transactions: AITransaction[],
    candidatesPerTransaction: CandidateContractor[][],
    pool: CandidateContractor[] = []
  ): Promise<ContractorAnswer[]> {
    if (this.config.aiProvider === 'anthropic') {
      return this.matchContractorsWithClaude(transactions, candidatesPerTransaction, pool);
    } else if (this.config.aiProvider === 'openai') {
      return this.matchContractorsWithOpenAI(transactions, candidatesPerTransaction, pool);
    } else {
      throw new Error('No AI provider configured');
    }
  }

  /**
   * Extract using Claude API (with retry logic)
   */
  private async extractWithClaude(transactions: AITransaction[]): Promise<Array<AIExtractedData | null>> {
    if (!this.anthropic) {
      throw new Error('Anthropic client not initialized');
    }

    const systemPrompt = this.getSystemPrompt();
    const userPrompt = this.getUserPrompt(transactions);

    return this.retryWithBackoff(async () => {
      try {
        // TEST MODE: Simulate billing error if TEST_AI_BILLING_ERROR is set
        logger.debug('[AI-EXTRACTOR] TEST_AI_BILLING_ERROR =', process.env.TEST_AI_BILLING_ERROR);
        if (process.env.TEST_AI_BILLING_ERROR === 'true') {
          logger.info('[AI-EXTRACTOR] 🧪 TEST MODE: Simulating billing error');
          const testError = {
            status: 429,
            error: { type: 'insufficient_quota' },
            message: 'TEST: Simulating insufficient quota error'
          };
          throw testError;
        }

        // TEST MODE: Simulate generic AI error if TEST_AI_GENERIC_ERROR is set
        logger.debug('[AI-EXTRACTOR] TEST_AI_GENERIC_ERROR =', process.env.TEST_AI_GENERIC_ERROR);
        if (process.env.TEST_AI_GENERIC_ERROR === 'true') {
          logger.info('[AI-EXTRACTOR] 🧪 TEST MODE: Simulating generic AI error');
          throw new Error('TEST: Simulating network timeout error');
        }

        const model = this.config.model || DEFAULT_AI_MODEL;
        const message = await this.anthropic!.messages.create({
          model,
          max_tokens: maxTokensFor(model, 2000 + (transactions.length * 200)),
          ...modelRequestFields(model, { deterministic: true }),
          // Mark system prompt with cache_control for prompt caching. Cast is
          // needed because SDK v0.32 doesn't yet expose cache_control in types.
          system: [
            {
              type: 'text',
              text: systemPrompt,
              cache_control: { type: 'ephemeral' },
            },
          ] as unknown as Anthropic.MessageCreateParamsNonStreaming['system'],
          messages: [
            {
              role: 'user',
              content: userPrompt,
            },
          ],
        });

        const text = responseText(message);
        logCacheUsage('extract', message.usage);

        const response: AIExtractionResponse = this.parseJsonResponse(text);
        return this.processAIResponse(response, transactions);
      } catch (error) {
        logger.error('Claude API error (extract):', error);
        
        // Check for billing/quota errors - throw with special message
        if (error && typeof error === 'object' && 'status' in error) {
          const apiError = error as any;
          const status = apiError.status;
          const message = apiError.message || '';
          const errorType = apiError.error?.type || '';
          
          // 402 = payment required, quota errors
          if (status === 402 || 
              errorType === 'insufficient_quota' || 
              message.toLowerCase().includes('quota') ||
              message.toLowerCase().includes('billing') ||
              message.toLowerCase().includes('payment required')) {
            throw new Error('💸 Brak kasiory. Pogadaj z Olą');
          }
          
          // For other status errors, throw with status code
          // Preserve the HTTP status on the wrapped error so retryWithBackoff's
          // isRetryableError() can see it — otherwise transient 500/502/503/504/529
          // are treated as non-retryable and fail immediately.
          const claudeErr = new Error(`Claude API error (${status}): ${message || 'Unknown error'}`);
          (claudeErr as any).status = status;
          throw claudeErr;
        }
        
        throw new Error(`Failed to extract with Claude: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }, 'Claude extraction');
  }

  /**
   * Extract using OpenAI API (with retry logic)
   */
  private async extractWithOpenAI(transactions: AITransaction[]): Promise<Array<AIExtractedData | null>> {
    if (!this.openai) {
      throw new Error('OpenAI client not initialized');
    }

    const systemPrompt = this.getSystemPrompt();
    const userPrompt = this.getUserPrompt(transactions);

    return this.retryWithBackoff(async () => {
      try {
        // TEST MODE: Simulate billing error if TEST_AI_BILLING_ERROR is set
        logger.debug('[AI-EXTRACTOR] TEST_AI_BILLING_ERROR =', process.env.TEST_AI_BILLING_ERROR);
        if (process.env.TEST_AI_BILLING_ERROR === 'true') {
          logger.info('[AI-EXTRACTOR] 🧪 TEST MODE: Simulating billing error');
          const testError = {
            status: 429,
            code: 'insufficient_quota',
            message: 'TEST: Simulating insufficient quota error'
          };
          throw testError;
        }

        // TEST MODE: Simulate generic AI error if TEST_AI_GENERIC_ERROR is set
        logger.debug('[AI-EXTRACTOR] TEST_AI_GENERIC_ERROR =', process.env.TEST_AI_GENERIC_ERROR);
        if (process.env.TEST_AI_GENERIC_ERROR === 'true') {
          logger.info('[AI-EXTRACTOR] 🧪 TEST MODE: Simulating generic AI error');
          throw new Error('TEST: Simulating network timeout error');
        }

        const completion = await this.openai!.chat.completions.create({
          model: this.config.model || 'gpt-4-turbo-preview',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.1,
        });

        const content = completion.choices[0].message.content;
        if (!content) {
          throw new Error('Empty response from OpenAI');
        }

        const response: AIExtractionResponse = this.parseJsonResponse(content);
        return this.processAIResponse(response, transactions);
      } catch (error) {
        logger.error('OpenAI API error (extract):', error);
        
        if (error && typeof error === 'object') {
          logger.error('Error details:', JSON.stringify(error, null, 2));
        }
        
        // Check for billing/quota errors - throw with special message
        if (error && typeof error === 'object' && 'status' in error) {
          const apiError = error as any;
          const status = apiError.status;
          const code = apiError.code || '';
          const message = apiError.message || '';
          
          // Check for quota/billing errors
          if (status === 402 || 
              code === 'insufficient_quota' ||
              message.toLowerCase().includes('quota') ||
              message.toLowerCase().includes('billing') ||
              message.toLowerCase().includes('payment required')) {
            throw new Error('💸 Brak kasiory. Pogadaj z Olą');
          }
          
          // For other status errors, throw with status code
          // Preserve the HTTP status on the wrapped error so retryWithBackoff's
          // isRetryableError() can see it — otherwise transient 500/502/503/504/529
          // are treated as non-retryable and fail immediately.
          const openaiErr = new Error(`OpenAI API error (${status}): ${message || 'Unknown error'}`);
          (openaiErr as any).status = status;
          throw openaiErr;
        }
        
        throw new Error(`Failed to extract with OpenAI: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }, 'OpenAI extraction');
  }

  /**
   * System prompt for AI
   */
  private getSystemPrompt(): string {
    const addresses = this.config.addresses || [];
    
    let addressExamples = '';
    if (addresses.length > 0) {
      const exampleAddr = addresses[0];
      const altNamesText = exampleAddr.alternativeNames && exampleAddr.alternativeNames.length > 0
        ? exampleAddr.alternativeNames.join(', ')
        : '';
      
      addressExamples = `1. Street name (e.g., "${exampleAddr.nazwa}"${altNamesText ? ` or variants: ${altNamesText}` : ''})
2. Building number (e.g., "3")
3. Apartment/unit number (e.g., "27")
4. Tenant name (person making the payment)

Known addresses in the system:
${addresses.map(a => {
  const alts = a.alternativeNames && a.alternativeNames.length > 0 
    ? ` (variants: ${a.alternativeNames.join(', ')})` 
    : '';
  return `- ${a.nazwa}${alts}`;
}).join('\n')}

Common patterns:
- Address format: "${exampleAddr.nazwa} 3/27" means building 3, apartment 27
- Variations: "${exampleAddr.nazwa.toUpperCase()} 3 M.11", "${exampleAddr.nazwa.substring(0, 2).toUpperCase()}.${exampleAddr.nazwa.split(' ')[exampleAddr.nazwa.split(' ').length - 1].toUpperCase()} 3/27"`;
    } else {
      addressExamples = `1. Street name
2. Building number
3. Apartment/unit number
4. Tenant name (person making the payment)

Common patterns:
- Address format: "Street 3/27" means building 3, apartment 27
- Variations: "STREET 3 M.11", "STR 3/27"`;
    }
    
    return `You are a data extraction specialist for Polish real estate management software.
Your job is to extract structured data from messy bank transfer descriptions in Polish.

Extract the following information:
${addressExamples}
- Identifiers: "IDENTYFIKATOR: 27/4" or "ID 22211214" are very reliable
- Names appear in various formats: "EWA TERESA OSIECKA-CISOWSKA" or "KRZYSZTOF MIECZYSŁAW WAŁBIŃSKI"

Data may contain typos, inconsistent formatting, or missing information.

IMPORTANT:
- Provide confidence scores (0-100) for each field
- Explain your reasoning in ${this.config.language === 'en' ? 'English' : 'Polish'}
- If you can't find data with confidence, mark it as null
- Normalize street names to match the primary name from the known addresses list
- Normalize names to Title Case
- Apartment numbers may carry a letter: "M.17A", "5/17A", "lokalu 17A". Keep the
  letter — apartment 17A and apartment 17 are different apartments with different
  owners, so dropping it books the payment to the wrong person. Upper-case it ("17a"
  becomes "17A"). Only keep a letter that is written against the digits: in
  "BOGUNKI 5/27 A" the stray "A" is separated by a space and is not part of the
  number, so the apartment is "27"

Return ONLY valid JSON matching the required schema.`;
  }

  /**
   * User prompt with transaction data
   */
  private getUserPrompt(transactions: AITransaction[]): string {
    const examples = this.getExamples();
    const addresses = this.config.addresses || [];
    
    const exampleAddr = addresses.length > 0 ? addresses[0].nazwa : 'StreetName';
    
    const transactionsData = transactions
      .map((t, i) => ({
        index: i,
        descBase: t.descBase,
        descOpt: t.descOpt,
        value: t.value,
        date: t.exeDate,
      }))
      .map(
        (t) => `
Transaction ${t.index}:
  DESC-BASE: ${t.descBase}
  DESC-OPT: ${t.descOpt}
  AMOUNT: ${t.value} PLN
  DATE: ${t.date}`
      )
      .join('\n---');

    return `${examples}

Now extract from these ${transactions.length} transaction(s):

${transactionsData}

Return a JSON object with this exact structure:
{
  "results": [
    {
      "index": 0,
      "streetName": "${exampleAddr}" | null,
      "buildingNumber": "3" | null,
      "apartmentNumber": "27" | null,
      "fullAddress": "${exampleAddr} 3/27" | null,
      "tenantName": "Ewa Teresa Osiecka-Cisowska" | null,
      "confidence": {
        "address": 95,
        "apartment": 90,
        "tenantName": 85
      },
      "reasoning": "Found clear identifier and name in desc-opt"
    }
  ]
}

"index" is REQUIRED in every result: the number N of the "Transaction N" it answers (0 to ${transactions.length - 1}).
Exactly one result per transaction. A result without an "index" (or with a repeated one) is discarded.`;
  }

  /**
   * Few-shot examples for better accuracy
   */
  private getExamples(): string {
    const addresses = this.config.addresses || [];
    
    if (addresses.length > 0) {
      const addr1 = addresses[0];
      const addr1Upper = addr1.nazwa.toUpperCase();
      const addr1Alt = addr1.alternativeNames && addr1.alternativeNames.length > 0
        ? addr1.alternativeNames[0]
        : addr1Upper;
      
      return `Examples of correct extractions:

Example 1:
  DESC-BASE: "FUNDUSZ REMONTOWY"
  DESC-OPT: "EWA TERESA OSIECKA-CISOWSKA UL. ${addr1Upper} 3/27 02-646 WARSZAWA"
  
  Extraction:
  {
    "streetName": "${addr1.nazwa}",
    "buildingNumber": "3",
    "apartmentNumber": "27",
    "fullAddress": "${addr1.nazwa} 3/27",
    "tenantName": "Ewa Teresa Osiecka-Cisowska",
    "confidence": { "address": 95, "apartment": 95, "tenantName": 90 },
    "reasoning": "Clear address format 3/27 in desc-opt, name before UL."
  }

Example 2:
  DESC-BASE: "CZYNSZ I FUNDUSZ REMONTOWY ZA LOKAL${addr1Upper} 3/4 IDENTYFIKATOR: 27/4"
  DESC-OPT: "SYLWESTER ŚCIŚLEWSKI  UL.${addr1Alt} 3 M.4 02-646 WARSZAWA"
  
  Extraction:
  {
    "streetName": "${addr1.nazwa}",
    "buildingNumber": "3",
    "apartmentNumber": "4",
    "fullAddress": "${addr1.nazwa} 3/4",
    "tenantName": "Sylwester Ściślewski",
    "confidence": { "address": 98, "apartment": 98, "tenantName": 95 },
    "reasoning": "High confidence: IDENTYFIKATOR confirms 27/4, address confirmed in both fields"
  }

Example 3:
  DESC-BASE: "Op\u0142aty eksploatacyjne i za funduszremontowy lokalu 17"
  DESC-OPT: "KOSKA DANIEL  UL RÓŻANA 11 77-100 RZEPNICA"
  
  Extraction:
  {
    "streetName": null,
    "buildingNumber": null,
    "apartmentNumber": "17",
    "fullAddress": null,
    "tenantName": "Daniel Koska",
    "confidence": { "address": 0, "apartment": 70, "tenantName": 85 },
    "reasoning": "Only apartment number 'lokalu 17' found, different address in desc-opt, name extracted"
  }

Example 4 (lettered apartment — the letter must survive):
  DESC-BASE: "${addr1Upper}M17A"
  DESC-OPT: "CEZARY GUZ 02-692 WARSZAWAUL.${addr1Upper} 5 M.17A"

  Extraction:
  {
    "streetName": "${addr1.nazwa}",
    "buildingNumber": "5",
    "apartmentNumber": "17A",
    "fullAddress": "${addr1.nazwa} 5/17A",
    "tenantName": "Cezary Guz",
    "confidence": { "address": 95, "apartment": 95, "tenantName": 90 },
    "reasoning": "Both fields agree on 17A; the letter is glued to the digits so it belongs to the number, and 17A is a different apartment than 17"
  }

Example 5 (a separated letter is NOT part of the number):
  DESC-BASE: "OPŁATA EKSPLOATACYJNA, ${addr1Upper} 5/27 A, WARSZAWA"
  DESC-OPT: "MAREK SOSIŃSKI 02-692 WARSZAWA UL. ${addr1Upper} 5 M.27"

  Extraction:
  {
    "streetName": "${addr1.nazwa}",
    "buildingNumber": "5",
    "apartmentNumber": "27",
    "fullAddress": "${addr1.nazwa} 5/27",
    "tenantName": "Marek Sosiński",
    "confidence": { "address": 95, "apartment": 95, "tenantName": 90 },
    "reasoning": "The 'A' is separated by a space and desc-opt confirms M.27, so the apartment is 27"
  }`;
    }

    return `Examples of correct extractions:

Example 1:
  DESC-BASE: "FUNDUSZ REMONTOWY"
  DESC-OPT: "EWA TERESA OSIECKA-CISOWSKA UL. EXAMPLE STREET 3/27 02-646 WARSZAWA"
  
  Extraction:
  {
    "streetName": "Example Street",
    "buildingNumber": "3",
    "apartmentNumber": "27",
    "fullAddress": "Example Street 3/27",
    "tenantName": "Ewa Teresa Osiecka-Cisowska",
    "confidence": { "address": 95, "apartment": 95, "tenantName": 90 },
    "reasoning": "Clear address format 3/27 in desc-opt, name before UL."
  }

Example 2:
  DESC-BASE: "Op\u0142aty eksploatacyjne i za funduszremontowy lokalu 17"
  DESC-OPT: "KOSKA DANIEL  UL RÓŻANA 11 77-100 RZEPNICA"
  
  Extraction:
  {
    "streetName": null,
    "buildingNumber": null,
    "apartmentNumber": "17",
    "fullAddress": null,
    "tenantName": "Daniel Koska",
    "confidence": { "address": 0, "apartment": 70, "tenantName": 85 },
    "reasoning": "Only apartment number 'lokalu 17' found, different address in desc-opt, name extracted"
  }

Example 3 (lettered apartment — the letter must survive):
  DESC-BASE: "EXAMPLE STREET 5M17A"
  DESC-OPT: "CEZARY GUZ 02-692 WARSZAWAUL.EXAMPLE STREET 5 M.17A"

  Extraction:
  {
    "streetName": "Example Street",
    "buildingNumber": "5",
    "apartmentNumber": "17A",
    "fullAddress": "Example Street 5/17A",
    "tenantName": "Cezary Guz",
    "confidence": { "address": 95, "apartment": 95, "tenantName": 90 },
    "reasoning": "Both fields agree on 17A; the letter is glued to the digits so it belongs to the number, and 17A is a different apartment than 17"
  }`;
  }

  /**
   * Process AI response and convert to AIExtractedData format — one slot per
   * transaction, placed by the result's own `index`, null where the reply has no
   * usable answer for it (missing, duplicated, out of range, or without numeric
   * confidence scores).
   */
  private processAIResponse(
    response: AIExtractionResponse,
    transactions: AITransaction[]
  ): Array<AIExtractedData | null> {
    const placed = placeByIndex(response?.results, transactions.length, 'extract');
    return placed.map((result, index) => {
      if (!result) return null;
      const transaction = transactions[index];

      const confidence = result.confidence ?? {};
      const address = score(confidence.address);
      const apartment = score(confidence.apartment);
      const tenantName = score(confidence.tenantName);
      if (address === null || apartment === null || tenantName === null) {
        logger.warn(`[AI-EXTRACTOR/extract] result ${index} has no numeric confidence scores — held for review`);
        return null;
      }

      const overall = Math.round((address + apartment + tenantName) / 3);

      return {
        streetName: textField(result.streetName),
        buildingNumber: textField(result.buildingNumber),
        apartmentNumber: textField(result.apartmentNumber),
        fullAddress: textField(result.fullAddress),
        tenantName: textField(result.tenantName),
        confidence: { address, apartment, tenantName, overall },
        extractionMethod: 'ai' as const,
        reasoning: typeof result.reasoning === 'string' ? result.reasoning : undefined,
        warnings: overall < 70 ? ['Low confidence - review required'] : [],
        rawData: {
          descBase: transaction.descBase,
          descOpt: transaction.descOpt,
        },
      };
    });
  }

  /**
   * Match contractors using Claude API (with retry logic)
   */
  private async matchContractorsWithClaude(
    transactions: AITransaction[],
    candidatesPerTransaction: CandidateContractor[][],
    pool: CandidateContractor[] = []
  ): Promise<ContractorAnswer[]> {
    if (!this.anthropic) {
      throw new Error('Anthropic client not initialized');
    }

    const systemPrompt = this.getContractorMatchingSystemPrompt();
    const userPrompt = this.getContractorMatchingUserPrompt(
      transactions,
      candidatesPerTransaction
    );

    // The instructions and the contractor book are identical on every call, so each
    // gets its own cache breakpoint. Volatile per-transaction text stays in
    // `messages`, after both, so it never invalidates them.
    const systemBlocks: Array<Record<string, unknown>> = [systemPrompt, renderContractorPool(pool)].map(
      (text) => ({ type: 'text', text, cache_control: { type: 'ephemeral' } }),
    );

    return this.retryWithBackoff(async () => {
      try {
        const model = this.config.model || DEFAULT_AI_MODEL;
        const message = await this.anthropic!.messages.create({
          model,
          max_tokens: maxTokensFor(model, 2000 + (transactions.length * 300)),
          ...modelRequestFields(model, { deterministic: true }),
          // Cast is needed because SDK v0.32 doesn't yet expose cache_control in types.
          system: systemBlocks as unknown as Anthropic.MessageCreateParamsNonStreaming['system'],
          messages: [
            {
              role: 'user',
              content: userPrompt,
            },
          ],
        });

        const text = responseText(message);
        logCacheUsage('match', message.usage);

        const response = this.parseJsonResponse(text);
        return this.processContractorMatchingResponse(response, candidatesPerTransaction, pool);
      } catch (error) {
        logger.error('Claude API error (contractor matching):', error);
        
        if (error && typeof error === 'object') {
          logger.error('Error details:', JSON.stringify(error, null, 2));
        }
        
        // Check for billing/quota errors - throw with special message
        if (error && typeof error === 'object' && 'status' in error) {
          const apiError = error as any;
          const status = apiError.status;
          const message = apiError.message || '';
          const errorType = apiError.error?.type || '';
          
          // 402 = payment required, quota errors
          if (status === 402 || 
              errorType === 'insufficient_quota' || 
              message.toLowerCase().includes('quota') ||
              message.toLowerCase().includes('billing') ||
              message.toLowerCase().includes('payment required')) {
            throw new Error('💸 Brak kasiory. Pogadaj z Olą');
          }
          
          // For other status errors, throw with status code
          // Preserve the HTTP status on the wrapped error so retryWithBackoff's
          // isRetryableError() can see it — otherwise transient 500/502/503/504/529
          // are treated as non-retryable and fail immediately.
          const claudeErr = new Error(`Claude API error (${status}): ${message || 'Unknown error'}`);
          (claudeErr as any).status = status;
          throw claudeErr;
        }
        
        throw new Error(`Failed to match contractors with Claude: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }, 'Claude contractor matching');
  }

  /**
   * Match contractors using OpenAI API (with retry logic)
   */
  private async matchContractorsWithOpenAI(
    transactions: AITransaction[],
    candidatesPerTransaction: CandidateContractor[][],
    pool: CandidateContractor[] = []
  ): Promise<ContractorAnswer[]> {
    if (!this.openai) {
      throw new Error('OpenAI client not initialized');
    }

    // No prompt caching here — OpenAI has no cache_control equivalent — but the
    // pool still goes in once instead of once per transaction.
    const systemPrompt = `${this.getContractorMatchingSystemPrompt()}\n\n${renderContractorPool(pool)}`;
    const userPrompt = this.getContractorMatchingUserPrompt(
      transactions,
      candidatesPerTransaction
    );

    return this.retryWithBackoff(async () => {
      try {
        const completion = await this.openai!.chat.completions.create({
          model: this.config.model || 'gpt-4-turbo-preview',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0,
          max_tokens: 2000 + (transactions.length * 300),
        });

        const content = completion.choices[0]?.message?.content;
        if (!content) {
          throw new Error('No response from OpenAI');
        }

        const response = this.parseJsonResponse(content);
        return this.processContractorMatchingResponse(response, candidatesPerTransaction, pool);
      } catch (error) {
        logger.error('OpenAI API error (contractor matching):', error);
        
        if (error && typeof error === 'object') {
          logger.error('Error details:', JSON.stringify(error, null, 2));
        }
        
        // Check for billing/quota errors - throw with special message
        if (error && typeof error === 'object' && 'status' in error) {
          const apiError = error as any;
          const status = apiError.status;
          const code = apiError.code || '';
          const message = apiError.message || '';
          
          // Check for quota/billing errors
          if (status === 402 || 
              code === 'insufficient_quota' ||
              message.toLowerCase().includes('quota') ||
              message.toLowerCase().includes('billing') ||
              message.toLowerCase().includes('payment required')) {
            throw new Error('💸 Brak kasiory. Pogadaj z Olą');
          }
          
          // For other status errors, throw with status code
          // Preserve the HTTP status on the wrapped error so retryWithBackoff's
          // isRetryableError() can see it — otherwise transient 500/502/503/504/529
          // are treated as non-retryable and fail immediately.
          const openaiErr = new Error(`OpenAI API error (${status}): ${message || 'Unknown error'}`);
          (openaiErr as any).status = status;
          throw openaiErr;
        }
        
        throw new Error(`Failed to match contractors with OpenAI: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }, 'OpenAI contractor matching');
  }

  /**
   * Get system prompt for contractor matching
   */
  private getContractorMatchingSystemPrompt(): string {
    return `Jesteś księgową wspólnot mieszkaniowych. Dla każdego WYDATKU z wyciągu bankowego wskaż wpis z bazy kontrahentów, na którego KONTO trzeba go zaksięgować. Człowiek zatwierdza każdą odpowiedź: trafna oszczędza mu szukania, błędna kosztuje więcej niż brak odpowiedzi.

DESC-BASE to tytuł przelewu (za co), DESC-OPT to odbiorca (komu). Banki sklejają i ucinają pola, gubią spacje, ogonki i końcówki nazw: "URZĄDDZIELNICY", "KA NCELARIA", "UZĄD".

WYBÓR WPISU — zastosuj pierwszy krok, który pasuje:
1. NIP albo konto wpisu stoi w tekście (konto bez myślnika: "20100026" = 201-00026). To rozstrzyga, także wbrew nazwie.
2. Odbiorcą jest OSOBA PRYWATNA. O koncie decyduje TYTUŁ, nie nazwisko. Większości osób nie ma w bazie i to jest normalne: brak wpisu z nazwiskiem NIE jest powodem null.
   - wynagrodzenie, pobory, wypłata, prace zlecone lub porządkowe → rozrachunki bezosobowe (umowy zlecenia); rozrachunki osobowe tylko wtedy, gdy tekst mówi o umowie o pracę lub etacie
   - koszty zarządu, dieta lub ryczałt członka zarządu → "Rozrachunki - Koszty Zarządu"
   - zwrot za zakupy, klucze, badania, premia, ekwiwalent i inne wypłaty dla osoby → "Indywidualne konto"
   Wpis z nazwiskiem wybierz tylko wtedy, gdy zgadza się i imię, i nazwisko (w dowolnej kolejności). Samo nazwisko, samo imię albo ten sam adres to INNA osoba.
3. Odbiorcą jest URZĄD, ZUS, sąd, komornik lub bank:
   - urząd miasta lub dzielnicy → wpis tego URZĘDU na koncie 201-, także za dzierżawę i podatek; nie konto kosztowe 4xx. Gdy urząd ma kilka wpisów, weź ten, którego nazwa wymienia cel (odpady), a bez takiego wpisu ten, który najdokładniej nazywa odbiorcę (dzielnica przed miastem; bez nazwy dzielnicy → miasto)
   - składki ZUS, także egzekwowane przez dyrektora oddziału ZUS → wpis ZUS
   - rata lub kapitał kredytu → "Kredyt Bankowy" na koncie 138-, także gdy brak odbiorcy albo jest nim sama wspólnota; nie "Rachunek Kredytowy" i nie konto 85x; odsetki od kredytu → wpis odsetek od kredytu
   - opłaty i prowizje pobrane przez bank → prowizja bankowa. Dotyczy to też niewielkiej kwoty bez odbiorcy, gdy tytuł to sama nazwa lub skrót operacji bankowej ("Przelew wychodzący krajowy")
   - lokata overnight → wpis lokaty overnight; inna lokata → null
4. Odbiorcą jest WSPÓLNOTA MIESZKANIOWA. Tytuł mówi "przelew własny", "przelew", "przelew środków", zasilenie → "Środki pieniężne w drodze" (to jej własny drugi rachunek). Tytuł mówi o zwrocie, mylnej wpłacie, nocie lub fakturze → "Rozrachunki ze wspólnotami".
5. Odbiorcą jest FIRMA. Dopasuj po nazwie lub nazwie alternatywnej (ALT znaczy tyle samo co nazwa):
   - różnice w formie prawnej, kolejności słów, spacjach, myślnikach, literówki i ucięty koniec nie przeszkadzają
   - wspólne muszą być słowa, które firmę WYRÓŻNIAJĄ (nazwisko, nazwa własna). Sama branża ("usługi hydrauliczne", "dezynfekcja"), miasto lub słowo "wspólnota" nie wystarcza
   - nazwa firmy wymieniona w tytule jako temat rozliczenia nie jest odbiorcą

KIEDY null:
- żaden wpis nie pasuje według kroków 1-5; nie wybieraj wpisu "najbliższego"
- dwa wpisy pasują tak samo i nic ich nie rozróżnia
- musiałabyś wskazać "Kwoty do wyjaśnienia": to decyzja człowieka
Konta kosztowe (4xx) wybieraj tylko dla prowizji bankowych i drobnych kosztów bez dostawcy; faktura idzie na konto dostawcy.

CONFIDENCE: 95-100 NIP, konto lub pełna nazwa; 80-94 pewna mimo zniekształceń albo cel jednoznaczny; ${MIN_MATCH_CONFIDENCE}-79 prawdopodobna; poniżej ${MIN_MATCH_CONFIDENCE} zwróć null.

Wybierz ID z listy kontrahentów poniżej. PODOBNE NAZWY przy transakcji to tylko podpowiedź automatu, który szuka podobnych słów; często żadna nie jest właściwa.

"reasoning": po polsku, do 150 znaków, co rozstrzygnęło; bez numerów ID.

Odpowiedz samym JSON:
{"results":[{"index":0,"contractorId":123,"confidence":85,"matchedIn":"desc-opt","reasoning":"..."}]}
"index" to N z nagłówka "=== Transakcja N ===", dokładnie jeden wynik na transakcję. "contractorId" to liczba albo null. "matchedIn": "desc-opt", "desc-base" albo "none".`;
  }

  /**
   * Get user prompt for contractor matching
   */
  private getContractorMatchingUserPrompt(
    transactions: AITransaction[],
    candidatesPerTransaction: CandidateContractor[][]
  ): string {
    let prompt = '';

    transactions.forEach((t, idx) => {
      const candidates = candidatesPerTransaction[idx] || [];

      prompt += `\n=== Transakcja ${idx} ===\n`;
      prompt += `DESC-BASE: "${t.descBase}"\n`;
      prompt += `DESC-OPT: "${t.descOpt || '(brak)'}"\n`;
      prompt += `KWOTA: ${Math.abs(t.value).toFixed(2)}\n`;
      prompt += candidates.length > 0
        ? `PODOBNE NAZWY:\n${candidates.map(c => renderContractorLine(c, '')).join('\n')}\n`
        : 'PODOBNE NAZWY: brak\n';
    });

    prompt += `\nZwróć JSON z "results": dokładnie ${transactions.length} elementów, "index" od 0 do ${transactions.length - 1}.`;

    return prompt;
  }

  /**
   * Process contractor matching response — one slot per transaction, placed by
   * the result's own `index` (see placeByIndex). A transaction without a usable
   * answer comes back unmatched, so it goes to the acceptance screen and nothing
   * is remembered for it in the match cache.
   */
  private processContractorMatchingResponse(
    response: any,
    candidatesPerTransaction: CandidateContractor[][],
    pool: CandidateContractor[] = []
  ): ContractorAnswer[] {
    const placed = placeByIndex(response?.results, candidatesPerTransaction.length, 'match');
    return placed.map((result: any, idx: number) => {
      const confidence = result ? score(result.confidence) : null;
      if (!result || confidence === null) {
        return {
          contractor: null,
          confidence: 0,
          matchedIn: 'none' as const,
          reasoning: this.config.language === 'en'
            ? 'AI error: no usable answer for this transaction'
            : 'AI error: brak poprawnej odpowiedzi dla tej transakcji',
        };
      }

      if (result.contractorId === null || result.contractorId === undefined || confidence < MIN_MATCH_CONFIDENCE) {
        return {
          contractor: null,
          confidence: 0,
          matchedIn: 'none' as const,
          reasoning: result.reasoning,
        };
      }

      const contractor = pool.find(c => c.id === result.contractorId);

      if (!contractor) {
        logger.warn(`[AI-EXTRACTOR] AI returned contractorId ${result.contractorId} for transaction ${idx}, but it's NOT in candidate list! Returning null.`);
        return {
          contractor: null,
          confidence: 0,
          matchedIn: 'none' as const,
          reasoning: `AI error: Wybrano ID:${result.contractorId} spoza listy kandydatów`,
        };
      }

      return {
        contractor: {
          id: contractor.id,
          nazwa: contractor.nazwa,
          kontoKontrahenta: contractor.kontoKontrahenta,
        },
        confidence,
        matchedIn: result.matchedIn === 'desc-opt' || result.matchedIn === 'desc-base' ? result.matchedIn : 'none',
        matchedText: contractor.nazwa,
        reasoning: result.reasoning,
      };
    });
  }
}
