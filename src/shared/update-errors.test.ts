import { describe, expect, it } from 'vitest';
import { isTransientUpdateError } from './update-errors';

/** What a Windows user got on 2026-11-09 while GitHub timed out (trimmed headers). */
const GITHUB_504 =
  'Cannot parse releases feed: Error: Unable to find latest version on GitHub ' +
  '(https://github.com/wikunia-pura/statement_converter/releases/latest), please ensure a production release exists: ' +
  'HttpError: 504 "method: GET url: https://github.com/wikunia-pura/statement_converter/releases/latest\\n\\n Data:\\n ' +
  '<html><body><h1>504 Gateway Time-out</h1>\\nThe server didn\'t respond in time.\\n</body></html>\\n\\n "\n' +
  'Headers: { "cache-control": "no-cache", "content-length": "92", "content-type": "text/html" }\n' +
  '    at createHttpError (C:\\Users\\x\\AppData\\Local\\Programs\\statement-converter\\resources\\app.asar\\node_modules\\builder-util-runtime\\out\\httpExecutor.js:53:12)';

function wrapped(message: string, code: string): Error {
  return Object.assign(new Error(message), { code });
}

describe('isTransientUpdateError', () => {
  it('treats the doubly wrapped GitHub 504 as transient', () => {
    expect(isTransientUpdateError(wrapped(GITHUB_504, 'ERR_UPDATER_INVALID_RELEASE_FEED'))).toBe(true);
    expect(isTransientUpdateError(GITHUB_504)).toBe(true);
  });

  it('treats a bare HttpError 5xx/429 from the download as transient', () => {
    const httpError = Object.assign(new Error('503 Service Unavailable\nHeaders: {}'), {
      name: 'HttpError',
      statusCode: 503,
    });
    expect(isTransientUpdateError(httpError)).toBe(true);
    expect(isTransientUpdateError(Object.assign(new Error('429'), { name: 'HttpError', statusCode: 429 }))).toBe(true);
  });

  it('treats dropped connections and timeouts as transient', () => {
    expect(isTransientUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe(true);
    expect(isTransientUpdateError(new Error('net::ERR_CONNECTION_RESET'))).toBe(true);
    expect(isTransientUpdateError(new Error('getaddrinfo ENOTFOUND github.com'))).toBe(true);
    expect(isTransientUpdateError(new Error('Request timed out'))).toBe(true);
  });

  it('treats a release still missing latest.yml as transient (assets upload after publishing)', () => {
    expect(
      isTransientUpdateError(
        wrapped(
          'Cannot find latest.yml in the latest release artifacts (https://github.com/x/y/releases/download/v1/latest.yml): HttpError: 404',
          'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND',
        ),
      ),
    ).toBe(true);
  });

  it('keeps real failures out of the quiet path', () => {
    expect(isTransientUpdateError(new Error('New version 12.0.1 is not signed by the application owner'))).toBe(false);
    expect(isTransientUpdateError(new Error('sha512 checksum mismatch, expected abc, got def'))).toBe(false);
    expect(isTransientUpdateError(new Error('net::ERR_CERT_AUTHORITY_INVALID'))).toBe(false);
    expect(isTransientUpdateError(Object.assign(new Error('403 Forbidden'), { name: 'HttpError', statusCode: 403 }))).toBe(false);
  });

  it('does not read a 5xx out of headers, cookies or the feed body', () => {
    expect(
      isTransientUpdateError(
        new Error('Cannot parse releases feed: Error: bad XML,\nXML:\n<feed><id>504</id> content-length: "503"</feed>'),
      ),
    ).toBe(false);
    // Release notes in the feed may well say "Request timed out" or "HttpError: 503".
    expect(
      isTransientUpdateError(
        new Error('Cannot parse releases feed: Error: bad XML,\nXML:\n<content>Fix: HttpError: 503, Request timed out, ECONNRESET</content>'),
      ),
    ).toBe(false);
  });

  it('treats nothing as transient', () => {
    expect(isTransientUpdateError(null)).toBe(false);
    expect(isTransientUpdateError(undefined)).toBe(false);
  });
});
