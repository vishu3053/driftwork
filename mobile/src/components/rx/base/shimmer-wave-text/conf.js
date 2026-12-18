const DEFAULT_SHIMMER_CONFIG = {
  duration: 1900,
  width: 0.8,
  colors: [
    "transparent",
    "rgba(239, 68, 68, 0.3)",
    "rgba(239, 68, 68, 0.8)",
    "rgba(239, 68, 68, 1)",
    "rgba(239, 68, 68, 0.5)",
    "transparent",
  ],
};

const DEFAULT_FLOAT_CONFIG = {
  duration: 100,
  distance: 10,
  scaleAmount: 0.28,
  characterDelay: 10,
};

const DEFAULT_ROUND_CONFIG = {
  total: -1,
  delayBetween: 2000,
};

const DEFAULT_TEXT_COLOR = "#18181b";
const DEFAULT_TEXT = "Try Reacticx With Expo and React Native";
const MASK_COLOR = "white";
const PADDING = 20;

export {
  DEFAULT_SHIMMER_CONFIG,
  DEFAULT_FLOAT_CONFIG,
  DEFAULT_ROUND_CONFIG,
  DEFAULT_TEXT_COLOR,
  DEFAULT_TEXT,
  MASK_COLOR,
  PADDING,
};
