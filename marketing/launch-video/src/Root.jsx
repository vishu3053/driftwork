import { Composition } from 'remotion';
import { Launch } from './Launch';
import { FPS, TOTAL } from './theme';
import './fonts';

export function Root() {
  return (
    <>
      {/* 16:9, like the reference */}
      <Composition id="Launch" component={Launch} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
      {/* 4:5, fills more of the LinkedIn feed */}
      <Composition id="LaunchPortrait" component={Launch} durationInFrames={TOTAL} fps={FPS} width={1080} height={1350} />
    </>
  );
}
