import { injectable } from 'inversify';
import { createWriteStream, existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomInt } from 'node:crypto';
import { globalOptions } from '@/globals.js';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';

const execFileAsync = promisify(execFile);

export type MusicPackDefinition = {
  id: string;
  name: string;
  season: string;
  version: string;
  googleDriveFileId?: string | null;
};

export type MusicPackStatus = {
  id: string;
  name: string;
  season: string;
  playsWhen: string;
  catalogVersion: string;
  installedVersion?: string | null;
  trackCount: number;
  status: string;
  error?: string | null;
  hasDriveFile: boolean;
  isActive: boolean;
  autoDownloadSkipped: boolean;
};

type PackJob = { status: string; error?: string | null; running?: Promise<void> };

const ANYTIME_ID = 'anytime';
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.aac', '.ogg', '.flac', '.wav', '.wma']);

const CATALOG: MusicPackDefinition[] = [
  { id: 'anytime', name: 'Anytime', season: 'anytime', version: '0.0.1', googleDriveFileId: '1uX3rtYW7H9UC8l1ecnUlxAmtH6rlCJ0H' },
  { id: 'fall', name: 'Fall', season: 'fall', version: '0.0.1', googleDriveFileId: '1TClbEJji1gU8ZyfCNOWq9XUpIKijDYpK' },
  { id: 'winter', name: 'Winter', season: 'winter', version: '0.0.1', googleDriveFileId: '1FJPvQ2Q2pANS9VtdDYmsdDGY6hbfxCLU' },
];

function normalizeVersion(v?: string | null): string {
  const t = (v ?? '').trim();
  return t.startsWith('v') || t.startsWith('V') ? t.slice(1) : t;
}

function compareVersions(a?: string | null, b?: string | null): number {
  const pa = normalizeVersion(a).split('.').map((n) => parseInt(n, 10));
  const pb = normalizeVersion(b).split('.').map((n) => parseInt(n, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

function musicRoot(): string {
  return path.join(globalOptions().databaseDirectory, 'music-packs');
}

function packFolder(id: string): string {
  return path.join(musicRoot(), id);
}

function skipPath(id: string): string {
  return path.join(musicRoot(), `${id}.skip-auto`);
}

async function isAutoDownloadSkipped(id: string): Promise<boolean> {
  try { await fs.access(skipPath(id)); return true; } catch { return false; }
}

async function setAutoDownloadSkipped(id: string, skipped: boolean): Promise<void> {
  await fs.mkdir(musicRoot(), { recursive: true });
  if (skipped) await fs.writeFile(skipPath(id), '');
  else await fs.rm(skipPath(id), { force: true });
}

async function listTracksIn(folder: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(folder, { withFileTypes: true, recursive: true });
    return entries
      .filter((e) => e.isFile() && AUDIO_EXTS.has(path.extname(e.name).toLowerCase()))
      .map((e) => path.join(e.parentPath ?? folder, e.name))
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

async function readInstallRecord(id: string): Promise<{ id: string; version: string } | null> {
  try {
    const raw = await fs.readFile(path.join(packFolder(id), 'pack.json'), 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function writeInstallRecord(folder: string, pack: MusicPackDefinition): Promise<void> {
  await fs.writeFile(
    path.join(folder, 'pack.json'),
    JSON.stringify({ id: pack.id, version: normalizeVersion(pack.version) }, null, 2),
  );
}

function isJunkName(name: string): boolean {
  return name === '__MACOSX' || name === '.DS_Store' || name === 'Thumbs.db';
}

async function removeJunk(folder: string): Promise<void> {
  const entries = await fs.readdir(folder, { withFileTypes: true, recursive: true });
  for (const e of entries) {
    const full = path.join(e.parentPath ?? folder, e.name);
    if (isJunkName(e.name)) {
      await fs.rm(full, { recursive: true, force: true }).catch(() => {});
    }
  }
  const packJson = path.join(folder, 'pack.json');
  // keep pack.json
  void packJson;
}

async function flattenExtractedFolder(staging: string): Promise<void> {
  const entries = (await fs.readdir(staging)).filter((n) => !isJunkName(n));
  if (entries.length !== 1 || !entries[0]) return;
  const inner = path.join(staging, entries[0]);
  const st = await fs.stat(inner).catch(() => null);
  if (!st?.isDirectory()) return;
  for (const child of await fs.readdir(inner)) {
    const dest = path.join(staging, child);
    if (existsSync(dest)) continue;
    await fs.rename(path.join(inner, child), dest).catch(async () => {
      await fs.cp(path.join(inner, child), dest, { recursive: true });
    });
  }
  await fs.rm(inner, { recursive: true, force: true }).catch(() => {});
}

function looksLikeHtml(contentType: string | null): boolean {
  return (contentType ?? '').toLowerCase().includes('html');
}

function readHtmlAttribute(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i'));
  return m?.[1] ?? null;
}

function parseInputFields(html: string): Record<string, string> {
  const fields: Record<string, string> = {};
  const matches = html.matchAll(/<input\b[^>]*>/gi);
  for (const m of matches) {
    const name = readHtmlAttribute(m[0], 'name');
    if (!name) continue;
    fields[name] = readHtmlAttribute(m[0], 'value') ?? '';
  }
  return fields;
}

function extractDownloadFormAction(html: string): string | null {
  let form = html.match(/<form\b[^>]*(?:id=["']download-form["'][^>]*action=["']([^"']+)["']|action=["']([^"']+)["'][^>]*id=["']download-form["'])[^>]*>/i);
  if (form) return form[1] || form[2] || null;
  form = html.match(/<form\b[^>]*action=["']([^"']*download[^"']*)["'][^>]*>/i);
  return form?.[1] ?? null;
}

function buildVirusScanDownloadUrl(html: string, fileId: string): string | null {
  const fields = parseInputFields(html);
  fields.id ??= fileId;
  fields.export ??= 'download';
  if (!fields.confirm) {
    const confirm = html.match(/confirm=([0-9A-Za-z_-]+)/i);
    fields.confirm = confirm?.[1] ?? 't';
  }
  if (!fields.uuid) return null;
  let action = extractDownloadFormAction(html) ?? 'https://drive.usercontent.google.com/download';
  if (action.startsWith('/')) action = 'https://drive.usercontent.google.com' + action;
  const query = Object.entries(fields).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return action + (action.includes('?') ? '&' : '?') + query;
}

async function ensureZipMagic(filePath: string): Promise<void> {
  const buf = Buffer.alloc(4);
  const fh = await fs.open(filePath, 'r');
  try {
    const { bytesRead } = await fh.read(buf, 0, 4, 0);
    if (bytesRead < 2 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      throw new Error('Downloaded file is not a zip. Check the Google Drive share link.');
    }
  } finally {
    await fh.close();
  }
}

async function downloadFile(url: string, destination: string): Promise<{ contentType: string | null; bodyText?: string }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const contentType = res.headers.get('content-type');
  if (looksLikeHtml(contentType)) {
    return { contentType, bodyText: await res.text() };
  }
  if (!res.body) throw new Error('No response body');
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(destination));
  return { contentType };
}

function describeWhen(pack: MusicPackDefinition): string {
  switch (pack.season) {
    case 'anytime': return 'Plays whenever no other downloaded pack matches the current date.';
    case 'fall': return 'Plays 1 Sep–30 Nov after you download it.';
    case 'winter': return 'Plays 1 Dec through the end of February after you download it.';
    default: return `Plays during ${pack.name} after you download it.`;
  }
}

function isFall(date: Date): boolean { const m = date.getMonth() + 1; return m === 9 || m === 10 || m === 11; }
function isWinter(date: Date): boolean { const m = date.getMonth() + 1; return m === 12 || m === 1 || m === 2; }

@injectable()
export class MusicPackService {
  private logger = LoggerFactory.child({ className: 'MusicPackService' });
  private jobs = new Map<string, PackJob>();

  getCatalog(): MusicPackDefinition[] {
    return CATALOG;
  }

  async listPacks(): Promise<MusicPackStatus[]> {
    const activeId = await this.resolveActivePackId();
    return Promise.all(CATALOG.map((p) => this.describe(p, activeId)));
  }

  async pickActiveTrackPath(): Promise<string | null> {
    const id = await this.resolveActivePackId();
    if (!id) return null;
    const tracks = await listTracksIn(packFolder(id));
    if (tracks.length === 0) return null;
    return tracks[randomInt(tracks.length)] ?? null;
  }

  async ensureAnytimeDownloaded(): Promise<void> {
    const anytime = CATALOG.find((p) => p.id === ANYTIME_ID);
    if (!anytime?.googleDriveFileId) return;
    if (await isAutoDownloadSkipped(ANYTIME_ID)) return;
    if ((await listTracksIn(packFolder(ANYTIME_ID))).length > 0) return;
    this.logger.info('Anytime music pack missing; downloading v%s', anytime.version);
    await this.download(ANYTIME_ID);
  }

  async download(packId: string): Promise<void> {
    const pack = CATALOG.find((p) => p.id.toLowerCase() === packId.toLowerCase());
    if (!pack) throw new Error('Unknown music pack.');
    if (!pack.googleDriveFileId) throw new Error(`${pack.name} does not have a Google Drive file yet.`);
    await setAutoDownloadSkipped(pack.id, false);

    const existing = this.jobs.get(pack.id);
    if (existing?.running) return existing.running;

    const job: PackJob = { status: 'downloading', error: null };
    const run = this.runDownload(pack, job).finally(() => { if (job.running === run) job.running = undefined; });
    job.running = run;
    this.jobs.set(pack.id, job);
    return run;
  }

  async delete(packId: string): Promise<void> {
    const pack = CATALOG.find((p) => p.id.toLowerCase() === packId.toLowerCase());
    if (!pack) throw new Error('Unknown music pack.');
    if (pack.id === ANYTIME_ID) await setAutoDownloadSkipped(pack.id, true);
    await fs.rm(packFolder(pack.id), { recursive: true, force: true });
    this.jobs.delete(pack.id);
  }

  private async describe(pack: MusicPackDefinition, activeId: string | null): Promise<MusicPackStatus> {
    const tracks = await listTracksIn(packFolder(pack.id));
    const installed = await readInstallRecord(pack.id);
    const job = this.jobs.get(pack.id);
    const downloading = job?.status === 'downloading' && !!job.running;
    let status = 'idle';
    if (downloading) status = 'downloading';
    else if (job?.status === 'error') status = 'error';
    else if (!pack.googleDriveFileId) status = 'unavailable';
    else if (tracks.length === 0) status = 'idle';
    else if (installed && compareVersions(pack.version, installed.version) > 0) status = 'updateAvailable';
    else status = 'ready';

    return {
      id: pack.id,
      name: pack.name,
      season: pack.season,
      playsWhen: describeWhen(pack),
      catalogVersion: normalizeVersion(pack.version),
      installedVersion: installed ? normalizeVersion(installed.version) : null,
      trackCount: tracks.length,
      status,
      error: job?.error ?? null,
      hasDriveFile: !!pack.googleDriveFileId,
      isActive: pack.id === activeId,
      autoDownloadSkipped: await isAutoDownloadSkipped(pack.id),
    };
  }

  private async resolveActivePackId(): Promise<string | null> {
    const date = new Date();
    if (isFall(date)) {
      const fall = CATALOG.find((p) => p.season === 'fall');
      if (fall && (await listTracksIn(packFolder(fall.id))).length > 0) return fall.id;
    }
    if (isWinter(date)) {
      const winter = CATALOG.find((p) => p.season === 'winter');
      if (winter && (await listTracksIn(packFolder(winter.id))).length > 0) return winter.id;
    }
    const anytime = CATALOG.find((p) => p.season === 'anytime');
    if (anytime && (await listTracksIn(packFolder(anytime.id))).length > 0) return anytime.id;
    return null;
  }

  private async runDownload(pack: MusicPackDefinition, job: PackJob): Promise<void> {
    const root = musicRoot();
    await fs.mkdir(root, { recursive: true });
    const zipPath = path.join(root, `${pack.id}_v${normalizeVersion(pack.version)}.zip`);
    const extractDir = packFolder(pack.id);
    const staging = extractDir + '.staging';
    try {
      await this.downloadDriveFile(pack.googleDriveFileId!, zipPath);
      await fs.rm(staging, { recursive: true, force: true });
      await fs.mkdir(staging, { recursive: true });
      await execFileAsync('unzip', ['-o', '-q', zipPath, '-d', staging], { timeout: 120000 });
      await flattenExtractedFolder(staging);
      await removeJunk(staging);
      if (await isAutoDownloadSkipped(pack.id)) {
        job.status = 'idle';
        job.error = null;
        return;
      }
      if ((await listTracksIn(staging)).length === 0) {
        throw new Error(`${pack.name} zip did not contain any audio files.`);
      }
      await fs.rm(extractDir, { recursive: true, force: true });
      await fs.rename(staging, extractDir).catch(async () => {
        await fs.cp(staging, extractDir, { recursive: true });
        await fs.rm(staging, { recursive: true, force: true });
      });
      await writeInstallRecord(extractDir, pack);
      job.status = 'ready';
      job.error = null;
      this.logger.info('Installed music pack %s v%s', pack.id, pack.version);
    } catch (e) {
      job.status = 'error';
      job.error = e instanceof Error ? e.message : String(e);
      this.logger.warn(e, 'Music pack download failed for %s', pack.id);
    } finally {
      await fs.rm(zipPath, { force: true }).catch(() => {});
      await fs.rm(staging, { recursive: true, force: true }).catch(() => {});
    }
  }

  private async downloadDriveFile(fileId: string, destination: string): Promise<void> {
    const url = 'https://drive.google.com/uc?export=download&id=' + encodeURIComponent(fileId);
    const first = await downloadFile(url, destination);
    if (!looksLikeHtml(first.contentType)) {
      await ensureZipMagic(destination);
      return;
    }
    const downloadUrl = buildVirusScanDownloadUrl(first.bodyText ?? '', fileId);
    if (!downloadUrl) {
      throw new Error('Google Drive returned a web page instead of the zip. Check that the file is shared with anyone who has the link.');
    }
    const retry = await downloadFile(downloadUrl, destination);
    if (looksLikeHtml(retry.contentType)) {
      throw new Error('Google Drive returned a web page instead of the zip. Check that the file is shared with anyone who has the link.');
    }
    await ensureZipMagic(destination);
  }
}
