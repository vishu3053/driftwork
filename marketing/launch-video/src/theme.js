// Driftwork brand, matching the app (mobile/src/theme.js).
export const C = {
  ink: '#0A0A0B',
  inkSoft: '#1C1D23',
  lime: '#C8F560',
  lavender: '#B9A8FF',
  violet: '#7B61FF',
  cream: '#F2EFE7',
  paper: '#FBFAF6',
  grey: '#6E6B66',
  line: '#E4E0D6',
  // soft scene backgrounds
  bgCream: '#EFEBE2',
  bgLime: '#E6F6C2',
  bgLavender: '#E7E1FF',
  bgPeach: '#F9E2D2',
  bgWhite: '#F7F6F2',
};

export const FONT = 'Plus Jakarta Sans';

// Scene timing in frames (30 fps). Each scene starts where the previous one ends.
export const FPS = 30;
export const SCENES = [
  { id: 'sources', dur: 100 },
  { id: 'tabs', dur: 62 },
  { id: 'feed', dur: 92 },
  { id: 'search', dur: 92 },
  { id: 'copilot', dur: 96 },
  { id: 'tailor', dur: 92 },
  { id: 'track', dur: 96 },
  { id: 'logo', dur: 150 },
];
let at = 0;
export const START = {};
for (const s of SCENES) {
  START[s.id] = at;
  at += s.dur;
}
export const TOTAL = at;

// Background colour at the start of each scene.
export const SCENE_BG = {
  sources: C.bgCream,
  tabs: C.bgCream,
  feed: C.bgCream,
  search: C.bgCream,
  copilot: C.bgLime,
  tailor: C.bgLavender,
  track: C.bgPeach,
  logo: C.bgWhite,
};
