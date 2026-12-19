// Shared building blocks: layout units, captions, 3D cards, phone frame.
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import { C, FONT } from './theme';

/** Layout helpers. Sizes use k (1 at 1080 px on the short side); positions use fractions of the frame. */
export function useLayout() {
  const { width: W, height: H, fps } = useVideoConfig();
  const portrait = H > W;
  const k = Math.min(W, H) / 1080;
  return { W, H, k, fps, portrait };
}

export const ease = Easing.bezier(0.22, 1, 0.36, 1);

/** A 0→1 spring that starts at `delay` frames. */
export function useSpring(delay = 0, config = { damping: 18, stiffness: 120, mass: 0.9 }) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config });
}

/** Fades the whole scene out over its last `len` frames. */
export function useSceneFade(dur, len = 10) {
  const frame = useCurrentFrame();
  return interpolate(frame, [dur - len, dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
}

/** Grey headline at the top; words rise in one after another with a soft blur. */
export function Caption({ text, delay = 4, color = '#5F5C57', size = 60, y = 0.13 }) {
  const frame = useCurrentFrame();
  const { k, H } = useLayout();
  const words = text.split(' ');
  return (
    <div
      style={{
        position: 'absolute',
        top: H * y,
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: `0 ${0.28 * size * k}px`,
        padding: `0 ${60 * k}px`,
        fontFamily: FONT,
        fontWeight: 800,
        fontSize: size * k,
        letterSpacing: -0.03 * size * k,
        color,
      }}
    >
      {words.map((w, i) => {
        const t = interpolate(frame - delay - i * 3, [0, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease });
        return (
          <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 28 * k}px)`, filter: `blur(${(1 - t) * 10 * k}px)`, display: 'inline-block' }}>
            {w}
          </span>
        );
      })}
    </div>
  );
}

/** A glossy rounded card with a big label, drawn in 3D. */
export function Card({ label, color, text = C.ink, w = 520, h = 330, x, y, rx = 0, ry = 0, rz = 0, scale = 1, opacity = 1, labelSize = 58, small, children }) {
  const { k } = useLayout();
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w * k,
        height: h * k,
        marginLeft: (-w * k) / 2,
        marginTop: (-h * k) / 2,
        transform: `perspective(${1800 * k}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${scale})`,
        opacity,
        borderRadius: 34 * k,
        background: `linear-gradient(145deg, ${shade(color, 0.12)} 0%, ${color} 55%, ${shade(color, -0.08)} 100%)`,
        boxShadow: `0 ${40 * k}px ${80 * k}px rgba(30,25,15,0.20), 0 ${6 * k}px ${16 * k}px rgba(30,25,15,0.10), inset 0 ${2 * k}px 0 rgba(255,255,255,0.35)`,
        overflow: 'hidden',
        fontFamily: FONT,
      }}
    >
      {/* sheen */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(115deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 38%)' }} />
      {label && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            display: 'flex',
            alignItems: small ? 'flex-start' : 'center',
            justifyContent: small ? 'flex-start' : 'center',
            padding: small ? 30 * k : 0,
            fontWeight: 800,
            fontSize: labelSize * k,
            letterSpacing: -0.03 * labelSize * k,
            color: text,
          }}
        >
          {label}
        </div>
      )}
      {children}
    </div>
  );
}

/** An iPhone-style frame showing one of the app's screenshots. */
export function Phone({ src, x, y, h = 760, rx = 0, ry = 0, rz = 0, scale = 1, opacity = 1, imgY = 0 }) {
  const { k } = useLayout();
  const H = h * k;
  const W = H * 0.462;
  const bezel = 13 * k;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: W,
        height: H,
        marginLeft: -W / 2,
        marginTop: -H / 2,
        transform: `perspective(${2200 * k}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${scale})`,
        opacity,
        borderRadius: 72 * k,
        background: '#111',
        padding: bezel,
        boxShadow: `0 ${60 * k}px ${110 * k}px rgba(25,20,10,0.28), 0 ${10 * k}px ${24 * k}px rgba(25,20,10,0.16), inset 0 0 0 ${2.5 * k}px #3a3a3e`,
      }}
    >
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: 60 * k, overflow: 'hidden', background: '#F4F3EE' }}>
        <Img src={staticFile(`screens/${src}`)} style={{ width: '100%', position: 'absolute', top: imgY * k, left: 0 }} />
        <div style={{ position: 'absolute', top: 14 * k, left: '50%', width: 118 * k, height: 34 * k, marginLeft: -59 * k, borderRadius: 20 * k, background: '#000' }} />
      </div>
    </div>
  );
}

/** Lightens (amt > 0) or darkens (amt < 0) a hex colour. */
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt))));
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Small white job card, like the app's list. */
export function JobTile({ title, company, meta, logo, x, y, w = 560, rz = 0, scale = 1, opacity = 1, tags = [] }) {
  const { k } = useLayout();
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w * k,
        marginLeft: (-w * k) / 2,
        transform: `rotateZ(${rz}deg) scale(${scale})`,
        opacity,
        background: '#fff',
        borderRadius: 30 * k,
        padding: `${24 * k}px ${26 * k}px`,
        boxShadow: `0 ${24 * k}px ${50 * k}px rgba(30,25,15,0.14), 0 ${3 * k}px ${8 * k}px rgba(30,25,15,0.06)`,
        border: `${1.5 * k}px solid ${C.line}`,
        fontFamily: FONT,
        display: 'flex',
        gap: 20 * k,
        alignItems: 'center',
      }}
    >
      <div style={{ width: 70 * k, height: 70 * k, borderRadius: 20 * k, background: logo, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 800, fontSize: 30 * k, flexShrink: 0 }}>
        {company[0]}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 27 * k, color: C.ink, letterSpacing: -0.5 * k, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
        <div style={{ fontWeight: 600, fontSize: 21 * k, color: C.grey, marginTop: 4 * k }}>
          {company} · {meta}
        </div>
        {tags.length > 0 && (
          <div style={{ display: 'flex', gap: 8 * k, marginTop: 12 * k }}>
            {tags.map((t) => (
              <span key={t} style={{ fontWeight: 600, fontSize: 17 * k, color: '#55524C', background: '#EFEDE6', borderRadius: 999, padding: `${5 * k}px ${13 * k}px` }}>
                {t}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' };
export { interpolate, useCurrentFrame };
