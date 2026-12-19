// Renders review stills of every scene for both formats into out/stills/.
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

// A frame near the end of each scene, when its animation has settled.
const FRAMES = { sources: 52, tabs: 130, feed: 230, search: 330, copilot: 430, tailor: 523, track: 612, logo: 724 };

const serveUrl = await bundle({ entryPoint: path.resolve('src/index.js') });
mkdirSync('out/stills', { recursive: true });
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : ['Launch', 'LaunchPortrait']) {
  const composition = await selectComposition({ serveUrl, id });
  for (const [scene, frame] of Object.entries(FRAMES)) {
    const output = `out/stills/${id}-${scene}.png`;
    await renderStill({ composition, serveUrl, output, frame, scale: id === 'Launch' ? 0.5 : 0.5 });
    console.log('saved', output);
  }
}
