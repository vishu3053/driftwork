// The full launch video: eight scenes over a background that shifts colour between them.
import { AbsoluteFill, Html5Audio, Sequence, interpolateColors, staticFile, useCurrentFrame } from 'remotion';
import { SCENES, SCENE_BG, START } from './theme';
import { Copilot, Feed, Logo, Search, Sources, Tabs, Tailor, Track } from './scenes';

const COMPONENTS = { sources: Sources, tabs: Tabs, feed: Feed, search: Search, copilot: Copilot, tailor: Tailor, track: Track, logo: Logo };

// Background keyframes: hold each scene's colour, blend over 16 frames around each cut.
const input = [];
const output = [];
SCENES.forEach((s, i) => {
  const at = START[s.id];
  if (i === 0) {
    input.push(0);
  } else {
    input.push(at - 8, at + 8);
    output.push(SCENE_BG[SCENES[i - 1].id]);
  }
  output.push(SCENE_BG[s.id]);
});

export function Launch() {
  const frame = useCurrentFrame();
  const bg = interpolateColors(frame, input, output);
  return (
    <AbsoluteFill style={{ background: bg }}>
      {/* original soundtrack, composed by music/compose.mjs */}
      <Html5Audio src={staticFile('music.wav')} />
      {/* soft light from above, like a product stage */}
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 80% 60% at 50% 30%, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 70%)' }} />
      {SCENES.map((s) => {
        const Scene = COMPONENTS[s.id];
        return (
          <Sequence key={s.id} from={START[s.id]} durationInFrames={s.dur} name={s.id}>
            <Scene />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
}
