/**
 * The app's own channels, callable from inside the main process.
 *
 * Every action the Pulpit, the Konwerter or the dictionaries take is an
 * `ipcMain.handle` in main.ts, with its checks, its record of who did it and its
 * notifications. The MCP tools must do exactly the same, never a second version
 * of it — so main.ts registers through this object, which hands the listener to
 * Electron as before and also keeps it, and a tool calls the very same function.
 */
import { ipcMain, type IpcMainInvokeEvent } from 'electron';

type Listener = (event: IpcMainInvokeEvent, ...args: any[]) => unknown;

const listeners = new Map<string, Listener>();

export const kanaly = {
  handle(channel: string, listener: Listener): void {
    ipcMain.handle(channel, listener);
    listeners.set(channel, listener);
  },
};

/** Receives what a handler would send to the window that asked (conversion progress). */
export type Nadawca = (channel: string, payload: unknown) => void;

/**
 * Runs a channel's handler as if a window had asked. There is no window: the
 * event carries only a sender that is never destroyed and passes messages on.
 */
export async function wywolajKanal(channel: string, args: unknown[], naZdarzenie?: Nadawca): Promise<unknown> {
  const listener = listeners.get(channel);
  if (!listener) throw new Error(`No handler for ${channel}`);
  const sender = {
    isDestroyed: () => false,
    send: (name: string, payload: unknown) => naZdarzenie?.(name, payload),
    once: () => undefined,
    on: () => undefined,
    removeListener: () => undefined,
  };
  return listener({ sender } as unknown as IpcMainInvokeEvent, ...args);
}
