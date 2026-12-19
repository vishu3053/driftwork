// Plus Jakarta Sans, the app's font, loaded from public/fonts.
import { loadFont } from '@remotion/fonts';
import { staticFile } from 'remotion';
import { FONT } from './theme';

const WEIGHTS = { 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold' };
for (const [weight, name] of Object.entries(WEIGHTS)) {
  loadFont({ family: FONT, url: staticFile(`fonts/PlusJakartaSans_${weight}${name}.ttf`), weight });
}
