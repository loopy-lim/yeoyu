import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';

const site = new URL('../site/', import.meta.url);

test('both landing pages request the current stylesheet revision', async () => {
  const css = await Bun.file(new URL('style.css', site)).arrayBuffer();
  const revision = createHash('sha256').update(new Uint8Array(css)).digest('hex').slice(0, 8);
  for (const page of ['index.html', 'ko/index.html']) {
    const url = new URL(page, site);
    const html = await Bun.file(url).text();
    const href = html.match(/<link rel="stylesheet" href="([^"]+)"/u)?.[1];
    expect(new URL(href ?? '', url).href).toBe(new URL(`style.css?v=${revision}`, site).href);
  }
});
