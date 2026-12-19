// Renders the finished videos into out/. Same Remotion renderer as the CLI, via the Node API.
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import path from 'node:path';

const OUT = { Launch: 'out/driftwork-launch-16x9.mp4', LaunchPortrait: 'out/driftwork-launch-4x5.mp4' };
const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(OUT);
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.js') });
for (const id of ids) {
  const composition = await selectComposition({ serveUrl, id });
  let last = -1;
  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    crf: 18,
    audioBitrate: '256k',
    outputLocation: OUT[id],
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 10);
      if (p !== last) console.log(`${id} ${p * 10}%`), (last = p);
    },
  });
  console.log('saved', OUT[id]);
}
