/**
 * The `.mcpb` file Claude Desktop installs with one click: a zip with a manifest
 * and the bridge. Made on this computer when the person asks for it, because it
 * carries where this computer keeps FileFunky's data.
 */
import JSZip from 'jszip';
import type { SerwerMcp } from './protokol';
import { zrodloMostu } from './most';

export function manifest(mcp: SerwerMcp, zIkona: boolean): Record<string, unknown> {
  return {
    manifest_version: '0.3',
    name: 'filefunky',
    display_name: 'FileFunky',
    version: mcp.wersja,
    description: 'Pulpit, konwersja wyciągów, akceptacja transakcji i pliki księgowe FileFunky — z rozmowy z Claude.',
    author: { name: 'FileFunky' },
    ...(zIkona ? { icon: 'icon.png' } : {}),
    server: {
      type: 'node',
      entry_point: 'server/index.js',
      mcp_config: { command: 'node', args: ['${__dirname}/server/index.js'], env: {} },
    },
    tools: mcp.narzedzia().map((n) => ({ name: n.name, description: n.title })),
    compatibility: { platforms: ['darwin', 'win32'], runtimes: { node: '>=18.0.0' } },
  };
}

export async function zbudujPaczke(mcp: SerwerMcp, plikPolaczenia: string, ikona?: Buffer | null): Promise<Buffer> {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(manifest(mcp, !!ikona), null, 2));
  zip.file('server/index.js', await zrodloMostu(mcp, plikPolaczenia));
  if (ikona) zip.file('icon.png', ikona);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
