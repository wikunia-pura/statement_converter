/**
 * Telling a passing hiccup of the update server apart from an update that is
 * really broken.
 *
 * The updater asks GitHub for the newest release every hour. When GitHub
 * answers 504 or the network drops for a moment, there is nothing for the
 * person to do — the next check will simply succeed — so that is a quiet note
 * in the footer, not an error on top of their work. Anything else (a broken
 * feed, a bad signature, a download the person started that failed) still goes
 * to the error dialog.
 *
 * A release without its `latest.yml` counts as "not reachable" too: the release
 * workflow publishes the release first and uploads its files after, and lets the
 * Windows build fail without stopping it — a gap that closes on its own (or
 * only with a new release), never with anything the person could do.
 *
 * The check has to read the error's text: electron-updater wraps the HTTP error
 * in plain `Error`s twice (`Cannot parse releases feed: … Unable to find latest
 * version on GitHub …: HttpError: 504 …`), so the HTTP status never survives to
 * the top. Unknown errors are never transient.
 */

/** What the main process tells the window when the updater fails. */
export interface UpdateErrorEvent {
  /** The updater's own text — technical, for the collapsed details and the log. */
  message: string;
  /** Looking for a new version, or fetching one the person asked to download. */
  phase: 'check' | 'download';
  /** The server could not be reached or failed for a moment (5xx, timeout, no network). */
  transient: boolean;
}

/** HTTP statuses that mean "try again later": request timeout, rate limit, any 5xx. */
const TRANSIENT_HTTP = /\bHttpError: (5\d\d|408|429)\b/;

/** Node's socket errors and electron-updater's own socket timeout. */
const TRANSIENT_NODE =
  /\b(ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|ECONNREFUSED|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ENETDOWN|EHOSTUNREACH|EPIPE)\b|Request timed out/;

/** electron-updater's code for "the latest release has no latest.yml (yet)". */
const CHANNEL_FILE_NOT_FOUND = 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND';

/** Chromium's network errors (electron-updater requests through `electron.net`). */
const TRANSIENT_CHROMIUM =
  /net::ERR_(INTERNET_DISCONNECTED|NETWORK_CHANGED|NETWORK_IO_SUSPENDED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|CONNECTION_[A-Z_]+|TIMED_OUT|ADDRESS_UNREACHABLE|EMPTY_RESPONSE|PROXY_CONNECTION_FAILED)\b/;

export function isTransientUpdateError(err: unknown): boolean {
  if (err == null) return false;
  const e = err as { code?: unknown; statusCode?: unknown; name?: unknown; message?: unknown; stack?: unknown };
  if (e.code === CHANNEL_FILE_NOT_FOUND) return true;
  // A bare HttpError (the download itself) still carries its status.
  if (e.name === 'HttpError' && typeof e.statusCode === 'number') {
    const s = e.statusCode;
    if ((s >= 500 && s <= 599) || s === 408 || s === 429) return true;
  }
  const text = (
    typeof err === 'string'
      ? err
      : [e.message, e.stack].filter((part): part is string => typeof part === 'string').join('\n')
  )
    // "Cannot parse releases feed" appends the whole feed — release notes
    // included, which may mention anything. Only the error part is read.
    .split('\nXML:\n')[0];
  return TRANSIENT_HTTP.test(text) || TRANSIENT_NODE.test(text) || TRANSIENT_CHROMIUM.test(text);
}
