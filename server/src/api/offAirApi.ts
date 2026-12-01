import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { globalOptions } from '@/globals.js';
import { DefaultOffAirSettings, type OffAirSettings } from '@tunarr/types';

function normalize(s: any): OffAirSettings {
  const base: any = { ...DefaultOffAirSettings, ...(s ?? {}) };
  const dm = ['slate_image', 'color_bars', 'static'];
  const sv = ['usa', 'international'];
  const am = ['background_music', 'white_noise', 'silence', 'beep_tone'];
  const ms = ['all_music_libraries', 'named_library', 'local_packs'];
  base.displayMode = dm.includes(base.displayMode) ? base.displayMode : 'slate_image';
  base.slateVariant = sv.includes(base.slateVariant) ? base.slateVariant : 'usa';
  base.audioMode = am.includes(base.audioMode) ? base.audioMode : 'background_music';
  base.musicSource = ms.includes(base.musicSource) ? base.musicSource : 'all_music_libraries';
  base.musicLibraryName = base.musicLibraryName ?? '';
  base.musicLibraryId = base.musicLibraryId ?? '';
  return base;
}

function slatesDir() {
  return path.join(globalOptions().databaseDirectory, 'offair', 'slates');
}

async function customSlate(variant: string): Promise<string | null> {
  for (const ext of ['png', 'jpg']) {
    const p = path.join(slatesDir(), `${variant}.${ext}`);
    try { await fs.access(p); return p; } catch {}
  }
  return null;
}

async function customSlatesMap() {
  const out: Record<string, string | null> = {};
  for (const v of ['usa', 'international']) {
    const p = await customSlate(v);
    out[v] = p ? path.basename(p) : null;
  }
  return out;
}

export const offAirApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

  fastify.get('/offair', { schema: { tags: ['OffAir'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    return res.send({
      settings: normalize(sys.offAir),
      options: {
        display_modes: ['slate_image', 'color_bars', 'static'],
        slate_variants: ['usa', 'international'],
        audio_modes: ['background_music', 'white_noise', 'silence', 'beep_tone'],
        music_sources: ['all_music_libraries', 'named_library', 'local_packs'],
      },
      custom_slates: await customSlatesMap(),
    });
  });

  fastify.put('/offair', { schema: { tags: ['OffAir'], body: z.any() } }, async (req, res) => {
    const body = req.body as any;
    const next = normalize(body);
    if (next.audioMode === 'background_music' && next.musicSource === 'named_library' && !next.musicLibraryName.trim() && !next.musicLibraryId.trim()) {
      return res.status(400).send({ error: 'choose a music library, or pick another music source' });
    }
    await req.serverCtx.settings.directUpdate((file) => {
      file.system.offAir = next as any;
      return file;
    });
    return res.send({ settings: next });
  });

  fastify.post('/offair/slates/:variant', { schema: { tags: ['OffAir'] } }, async (req, res) => {
    const { variant } = req.params as { variant: string };
    if (variant !== 'usa' && variant !== 'international') return res.status(400).send({ error: 'variant must be usa or international' });
    const bytes = await req.body as any;
    // raw buffer
    let buf: Buffer;
    if (Buffer.isBuffer(bytes)) buf = bytes;
    else if (bytes && typeof bytes === 'object' && bytes.type === 'Buffer' && Array.isArray(bytes.data)) buf = Buffer.from(bytes.data);
    else if (typeof bytes === 'string') buf = Buffer.from(bytes);
    else {
      // try to read raw
      const chunks: Buffer[] = [];
      for await (const c of req.raw) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      buf = Buffer.concat(chunks);
    }
    if (!buf || buf.length === 0) return res.status(400).send({ error: 'an image file is required' });
    if (buf.length > 2 * 1024 * 1024) return res.status(400).send({ error: 'the slate image is larger than 2 MB' });
    let ext: string;
    if (buf[0] === 0x89 && buf[1] === 0x50) ext = 'png';
    else if (buf[0] === 0xff && buf[1] === 0xd8) ext = 'jpg';
    else return res.status(400).send({ error: 'the slate must be a PNG or JPEG image' });

    const dir = slatesDir();
    await fs.mkdir(dir, { recursive: true });
    for (const old of ['png', 'jpg']) { if (old !== ext) try { await fs.unlink(path.join(dir, `${variant}.${old}`)); } catch {} }
    await fs.writeFile(path.join(dir, `${variant}.${ext}`), buf);
    return res.send({ variant, custom_slates: await customSlatesMap() });
  });

  fastify.delete('/offair/slates/:variant', { schema: { tags: ['OffAir'] } }, async (req, res) => {
    const { variant } = req.params as { variant: string };
    if (variant !== 'usa' && variant !== 'international') return res.status(400).send({ error: 'variant must be usa or international' });
    const dir = slatesDir();
    for (const ext of ['png', 'jpg']) { try { await fs.unlink(path.join(dir, `${variant}.${ext}`)); } catch {} }
    return res.send({ custom_slates: await customSlatesMap() });
  });

  fastify.get('/offair/slates/:variant/image', { schema: { tags: ['OffAir'] } }, async (req, res) => {
    const { variant } = req.params as { variant: string };
    if (variant !== 'usa' && variant !== 'international') {
      return res.status(400).send({ error: 'variant must be usa or international' });
    }
    const aspect = Number((req.query as any)?.aspect ?? 0);
    const useDefault = (req.query as any)?.default === '1' || (req.query as any)?.default === 'true';
    const custom = await customSlate(variant);
    if (custom && !useDefault) {
      const mime = custom.endsWith('.png') ? 'image/png' : 'image/jpeg';
      const data = await fs.readFile(custom);
      return res.type(mime).send(data);
    }
    const wide = variant === 'usa' ? 'offline_usa_16_9.jpg' : 'offline_world_16_9.jpg';
    const square = variant === 'usa' ? 'offline_usa_4_3.jpg' : 'offline_world_4_3.jpg';
    const file = aspect === 1 ? square : wide;
    return res.redirect(`/web/offair/media/${file}`);
  });
};
