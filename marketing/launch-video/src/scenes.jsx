// The eight scenes of the launch video. Each one is rendered inside its own <Sequence>,
// so useCurrentFrame() starts at 0 at the beginning of the scene.
import { AbsoluteFill } from 'remotion';
import { C, FONT, SCENES } from './theme';
import { Caption, Card, JobTile, Phone, clamp, ease, interpolate, useCurrentFrame, useLayout, useSceneFade, useSpring } from './ui';

const dur = (id) => SCENES.find((s) => s.id === id).dur;
const lerp = (a, b, t) => a + (b - a) * t;

// Job-board cards that appear in the first scenes, with where they rest in "Ten tabs?".
const BOARDS = [
  { label: 'Remote OK.', color: C.lime, text: C.ink, spot: [0.17, 0.27, -14] },
  { label: 'Himalayas.', color: C.lavender, text: C.ink, spot: [0.83, 0.73, 12] },
  { label: 'Company sites.', color: C.inkSoft, text: C.lime, spot: [0.81, 0.26, 9] },
  { label: 'Jobicy.', color: '#F4B48A', text: C.ink, spot: [0.19, 0.75, 10] },
  { label: 'Remotive.', color: '#9FD3F5', text: C.ink, spot: [0.6, 0.12, -6] },
  { label: 'Hacker News.', color: '#FF8A3D', text: '#fff', spot: [0.42, 0.89, 5] },
];
const SPOT_SCALE = 0.55;

// 1. "Remote OK." → "Himalayas." → "Company sites." cards land one after another.
export function Sources() {
  const frame = useCurrentFrame();
  const { W, H } = useLayout();
  const cards = BOARDS.slice(0, 3);
  return (
    <AbsoluteFill>
      {cards.map((b, i) => {
        const delay = i * 30;
        const enter = useSpring(delay, { damping: 16, stiffness: 110 });
        const away = i < 2 ? interpolate(frame, [delay + 28, delay + 46], [0, 1], { ...clamp, easing: ease }) : interpolate(frame, [88, 100], [0, 1], { ...clamp, easing: ease });
        const [sx, sy, srz] = b.spot;
        const x = lerp(W / 2, W * sx, away);
        const y = lerp(lerp(H * 1.45, H / 2, enter), H * sy, away);
        return (
          <Card
            key={b.label}
            label={b.label}
            color={b.color}
            text={b.text}
            x={x}
            y={y}
            rx={lerp(lerp(38, 10, enter), 0, away)}
            ry={lerp(-8, 0, away)}
            rz={lerp(lerp(-14, -3, enter), srz, away)}
            scale={lerp(1, SPOT_SCALE, away)}
            labelSize={64}
          />
        );
      })}
    </AbsoluteFill>
  );
}

// 2. "Ten tabs?" with every board floating around it.
export function Tabs() {
  const frame = useCurrentFrame();
  const { W, H, k } = useLayout();
  const t = useSpring(2, { damping: 14, stiffness: 140 });
  const fade = useSceneFade(dur('tabs'), 6);
  return (
    <AbsoluteFill>
      {BOARDS.map((b, i) => {
        const [sx, sy, srz] = b.spot;
        const enter = i < 3 ? 1 : useSpring(4 + (i - 3) * 5, { damping: 15, stiffness: 120 });
        const fromX = sx < 0.5 ? -0.25 : 1.25;
        const bob = Math.sin((frame + i * 17) / 14) * 7 * k;
        return (
          <Card
            key={b.label}
            label={b.label}
            color={b.color}
            text={b.text}
            x={W * lerp(fromX, sx, enter)}
            y={H * sy + bob}
            rz={srz + Math.sin((frame + i * 9) / 22) * 2}
            scale={SPOT_SCALE}
            labelSize={64}
          />
        );
      })}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: 150 * k,
          letterSpacing: -6 * k,
          color: '#57544F',
          opacity: t * fade,
          transform: `scale(${lerp(0.82, 1, t)})`,
          filter: `blur(${(1 - t) * 12 * k}px)`,
        }}
      >
        Ten tabs?
      </div>
    </AbsoluteFill>
  );
}

// 3. "Just one feed." The boards fly into the phone.
export function Feed() {
  const frame = useCurrentFrame();
  const { W, H, portrait } = useLayout();
  const rise = useSpring(4, { damping: 17, stiffness: 90 });
  const fade = useSceneFade(dur('feed'), 8);
  const phoneY = H * (portrait ? 0.6 : 0.61);
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Caption text="Just one feed." />
      {BOARDS.map((b, i) => {
        const [sx, sy, srz] = b.spot;
        const t = interpolate(frame, [i * 2, 20 + i * 2], [0, 1], { ...clamp, easing: ease });
        return (
          <Card
            key={b.label}
            label={b.label}
            color={b.color}
            text={b.text}
            x={lerp(W * sx, W / 2, t)}
            y={lerp(H * sy, phoneY, t)}
            rz={lerp(srz, 0, t)}
            scale={lerp(SPOT_SCALE, 0.12, t)}
            opacity={interpolate(t, [0.7, 1], [1, 0], clamp)}
            labelSize={64}
          />
        );
      })}
      <Phone src="discover-light.png" x={W / 2} y={lerp(H * 1.5, phoneY, rise)} h={portrait ? 860 : 700} rx={lerp(30, 0, rise)} scale={interpolate(frame, [30, 92], [1, 1.06], clamp)} />
    </AbsoluteFill>
  );
}

const JOBS = [
  { title: 'Senior React Native Engineer', company: 'Northbeam', meta: 'Worldwide', logo: '#7B61FF', tags: ['react native', 'typescript'] },
  { title: 'Frontend Developer', company: 'Lumen', meta: 'Europe', logo: '#2E9E5B', tags: ['react', 'next.js'] },
  { title: 'Full-Stack Engineer', company: 'Harbor', meta: 'Remote (US)', logo: '#E2683C', tags: ['node.js', 'postgresql'] },
  { title: 'Mobile Engineer', company: 'Fieldnote', meta: 'Anywhere', logo: '#2F7DE1', tags: ['expo', 'ios'] },
  { title: 'AI Product Engineer', company: 'Quill', meta: 'Remote', logo: '#1C1D23', tags: ['python', 'llms'] },
];

// 4. "Same search. Less scrolling." Scattered jobs line up into one list; the count climbs.
export function Search() {
  const frame = useCurrentFrame();
  const { W, H, k, portrait } = useLayout();
  const fade = useSceneFade(dur('search'), 8);
  const settle = interpolate(frame, [26, 52], [0, 1], { ...clamp, easing: ease });
  const count = Math.round(interpolate(frame, [16, 64], [0, 775], { ...clamp, easing: ease }));
  const listX = portrait ? W / 2 : W * 0.36;
  const listTop = portrait ? H * 0.25 : H * 0.29;
  const gap = portrait ? 146 : 140;
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Caption text="Same search. Less scrolling." />
      {JOBS.map((j, i) => {
        const enter = useSpring(i * 4, { damping: 16, stiffness: 120 });
        const scatter = [
          [-0.16, -0.05, -9],
          [0.12, 0.08, 7],
          [-0.08, 0.16, -5],
          [0.16, -0.08, 10],
          [0.02, 0.24, -3],
        ][i];
        const sx = listX + W * scatter[0] * (portrait ? 0.7 : 1);
        const sy = H * (0.52 + scatter[1]);
        return (
          <JobTile
            key={j.title}
            {...j}
            w={portrait ? 820 : 640}
            x={lerp(sx, listX, settle)}
            y={lerp(lerp(H * 1.3, sy, enter), listTop + i * gap * k, settle)}
            rz={lerp(scatter[2], 0, settle)}
            opacity={enter}
          />
        );
      })}
      <div
        style={{
          position: 'absolute',
          left: portrait ? 0 : W * 0.6,
          right: portrait ? 0 : W * 0.04,
          top: portrait ? H * 0.8 : H * 0.38,
          textAlign: portrait ? 'center' : 'left',
          fontFamily: FONT,
          opacity: interpolate(frame, [12, 24], [0, 1], clamp),
        }}
      >
        <div style={{ fontWeight: 800, fontSize: (portrait ? 150 : 190) * k, letterSpacing: -8 * k, color: C.ink, lineHeight: 1 }}>{count}</div>
        <div style={{ fontWeight: 700, fontSize: 40 * k, color: '#4A4743', marginTop: 10 * k }}>remote jobs in one feed</div>
        <div style={{ fontWeight: 600, fontSize: 28 * k, color: C.grey, marginTop: 14 * k }}>10 sources, refreshed every few hours</div>
      </div>
    </AbsoluteFill>
  );
}

function Bubble({ children, x, y, delay, align = 'left', style }) {
  const t = useSpring(delay, { damping: 15, stiffness: 150 });
  const { k } = useLayout();
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        transform: `translate(${align === 'center' ? '-50%' : align === 'right' ? '-100%' : '0'}, -50%) translateY(${(1 - t) * 30 * k}px) scale(${lerp(0.85, 1, t)})`,
        transformOrigin: 'left center',
        opacity: t,
        fontFamily: FONT,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// 5. "Ask the Copilot." A question, the agent's steps, and a saved job.
export function Copilot() {
  const frame = useCurrentFrame();
  const { W, H, k, portrait } = useLayout();
  const fade = useSceneFade(dur('copilot'), 8);
  const rise = useSpring(0, { damping: 18, stiffness: 100 });
  const bx = portrait ? W * 0.07 : W * 0.1;
  const rows = portrait ? [0.25, 0.335, 0.425] : [0.36, 0.52, 0.68];
  const tick = useSpring(62, { damping: 10, stiffness: 180 });
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Caption text="Ask the Copilot." />
      <Phone src="copilot-light.png" x={portrait ? W * 0.5 : W * 0.7} y={lerp(H * 1.4, H * (portrait ? 0.735 : 0.61), rise)} h={portrait ? 640 : 700} ry={portrait ? 0 : -10} />
      <Bubble x={bx} y={H * rows[0]} delay={8}>
        <div style={{ background: C.ink, color: C.lime, fontWeight: 700, fontSize: 30 * k, padding: `${22 * k}px ${30 * k}px`, borderRadius: 34 * k, maxWidth: (portrait ? 860 : 700) * k, boxShadow: `0 ${20 * k}px ${40 * k}px rgba(0,0,0,0.18)` }}>
          Find remote React Native jobs and save the best one
        </div>
      </Bubble>
      <Bubble x={bx} y={H * rows[1]} delay={28}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 * k, background: '#fff', borderRadius: 30 * k, padding: `${18 * k}px ${24 * k}px`, boxShadow: `0 ${16 * k}px ${36 * k}px rgba(0,0,0,0.10)` }}>
          <span style={{ fontWeight: 800, fontSize: 26 * k, color: C.violet, marginRight: 6 * k }}>Agent</span>
          {['search_jobs', 'get_job_details', 'save_job'].map((s, i) => (
            <span
              key={s}
              style={{
                fontWeight: 700,
                fontSize: 22 * k,
                color: '#3C3958',
                background: '#EFEBFF',
                borderRadius: 999,
                padding: `${8 * k}px ${16 * k}px`,
                opacity: interpolate(frame, [34 + i * 7, 42 + i * 7], [0, 1], clamp),
              }}
            >
              {s}
            </span>
          ))}
        </div>
      </Bubble>
      <Bubble x={bx} y={H * rows[2]} delay={58}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 * k, background: '#fff', borderRadius: 30 * k, padding: `${18 * k}px ${28 * k}px ${18 * k}px ${18 * k}px`, boxShadow: `0 ${16 * k}px ${36 * k}px rgba(0,0,0,0.10)` }}>
          <div style={{ width: 52 * k, height: 52 * k, borderRadius: 999, background: C.lime, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${tick})` }}>
            <svg width={28 * k} height={28 * k} viewBox="0 0 24 24">
              <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={C.ink} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span style={{ fontWeight: 800, fontSize: 28 * k, color: C.ink }}>Saved to your tracker</span>
        </div>
      </Bubble>
    </AbsoluteFill>
  );
}

// 6. "Tailor the resume." Matched skills light up; the match ring fills.
export function Tailor() {
  const frame = useCurrentFrame();
  const { W, H, k, portrait } = useLayout();
  const fade = useSceneFade(dur('tailor'), 8);
  const enter = useSpring(2, { damping: 17, stiffness: 100 });
  const pct = interpolate(frame, [20, 64], [0, 86], { ...clamp, easing: ease });
  const docX = portrait ? W * 0.5 : W * 0.34;
  const docY = portrait ? H * 0.45 : H * 0.6;
  const docScale = portrait ? 0.82 : 1;
  const ringX = portrait ? W * 0.27 : W * 0.66;
  const ringY = portrait ? H * 0.82 : H * 0.48;
  const R = 92 * k;
  const skills = [
    { s: 'React', ok: true },
    { s: 'TypeScript', ok: true },
    { s: 'Node.js', ok: true },
    { s: 'GraphQL', ok: false },
  ];
  const lines = [0.9, 0.72, 0.84, 0.6, 0.88, 0.7, 0.8, 0.55];
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Caption text="Tailor the resume." />
      {/* resume page */}
      <div
        style={{
          position: 'absolute',
          left: docX,
          top: lerp(H * 1.3, docY, enter),
          width: 520 * k,
          height: 600 * k,
          marginLeft: -260 * k,
          marginTop: -300 * k,
          transform: `perspective(${1800 * k}px) rotateY(${portrait ? 0 : 10}deg) rotateZ(-3deg) scale(${docScale})`,
          background: '#fff',
          borderRadius: 26 * k,
          padding: 44 * k,
          boxShadow: `0 ${40 * k}px ${80 * k}px rgba(40,30,80,0.20)`,
          fontFamily: FONT,
        }}
      >
        <div style={{ fontWeight: 800, fontSize: 34 * k, color: C.ink }}>Alex Morgan</div>
        <div style={{ fontWeight: 600, fontSize: 21 * k, color: C.grey, marginTop: 6 * k }}>React Native developer</div>
        <div style={{ height: 2 * k, background: C.line, margin: `${24 * k}px 0` }} />
        {lines.map((w, i) => {
          const hl = [1, 3, 5].includes(i) ? interpolate(frame, [24 + i * 5, 34 + i * 5], [0, 1], clamp) : 0;
          return (
            <div key={i} style={{ position: 'relative', height: 16 * k, marginBottom: 22 * k, width: `${w * 100}%` }}>
              <div style={{ position: 'absolute', inset: 0, borderRadius: 8 * k, background: '#E9E6DE' }} />
              <div style={{ position: 'absolute', top: -5 * k, bottom: -5 * k, left: -6 * k, width: `calc(${hl * 100}% + ${12 * k}px)`, borderRadius: 10 * k, background: C.lime, opacity: 0.85 * Math.min(1, hl * 3) }} />
            </div>
          );
        })}
      </div>
      {/* match ring */}
      <div style={{ position: 'absolute', left: ringX, top: ringY, transform: 'translate(-50%, -50%)', opacity: interpolate(frame, [10, 22], [0, 1], clamp), fontFamily: FONT, textAlign: 'center' }}>
        <svg width={R * 2 + 30 * k} height={R * 2 + 30 * k}>
          <circle cx={R + 15 * k} cy={R + 15 * k} r={R} fill="none" stroke="rgba(123,97,255,0.18)" strokeWidth={22 * k} />
          <circle
            cx={R + 15 * k}
            cy={R + 15 * k}
            r={R}
            fill="none"
            stroke={C.violet}
            strokeWidth={22 * k}
            strokeLinecap="round"
            strokeDasharray={2 * Math.PI * R}
            strokeDashoffset={2 * Math.PI * R * (1 - pct / 100)}
            transform={`rotate(-90 ${R + 15 * k} ${R + 15 * k})`}
          />
          <text x="50%" y="52%" textAnchor="middle" dominantBaseline="middle" fontFamily={FONT} fontWeight="800" fontSize={56 * k} fill={C.ink}>
            {Math.round(pct)}%
          </text>
        </svg>
        <div style={{ fontWeight: 800, fontSize: 30 * k, color: '#3C3958', marginTop: 6 * k }}>match</div>
      </div>
      {/* skills */}
      <div
        style={{
          position: 'absolute',
          left: portrait ? W * 0.47 : W * 0.56,
          top: portrait ? H * 0.75 : H * 0.7,
          width: (portrait ? 520 : 640) * k,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14 * k,
          fontFamily: FONT,
        }}
      >
        {skills.map((sk, i) => {
          const t = useSpring(34 + i * 7, { damping: 13, stiffness: 170 });
          return (
            <span
              key={sk.s}
              style={{
                fontWeight: 800,
                fontSize: 28 * k,
                padding: `${12 * k}px ${22 * k}px`,
                borderRadius: 999,
                background: sk.ok ? C.lime : 'transparent',
                color: sk.ok ? C.ink : C.violet,
                border: sk.ok ? 'none' : `${3 * k}px dashed ${C.violet}`,
                opacity: t,
                transform: `scale(${lerp(0.6, 1, t)})`,
              }}
            >
              {sk.ok ? `${sk.s} ✓` : `${sk.s} · add it`}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

// 7. "Track every application." A job moves Saved → Applied → Interview, then lands in the calendar.
export function Track() {
  const frame = useCurrentFrame();
  const { W, H, k, portrait } = useLayout();
  const fade = useSceneFade(dur('track'), 8);
  const cols = ['Saved', 'Applied', 'Interview'];
  const colX = portrait ? [0.18, 0.5, 0.82] : [0.24, 0.5, 0.76];
  const paneW = portrait ? 320 : 480;
  const paneH = portrait ? 520 : 520;
  const top = H * (portrait ? 0.56 : 0.6);
  const step1 = interpolate(frame, [26, 42], [0, 1], { ...clamp, easing: ease });
  const step2 = interpolate(frame, [52, 68], [0, 1], { ...clamp, easing: ease });
  const pos = step2 > 0 ? lerp(colX[1], colX[2], step2) : lerp(colX[0], colX[1], step1);
  const enter = useSpring(6, { damping: 16, stiffness: 130 });
  const cal = useSpring(70, { damping: 13, stiffness: 150 });
  const status = step2 > 0.5 ? cols[2] : step1 > 0.5 ? cols[1] : cols[0];
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      <Caption text="Track every application." />
      {cols.map((c, i) => (
        <div
          key={c}
          style={{
            position: 'absolute',
            left: W * colX[i],
            top,
            width: paneW * k,
            height: paneH * k,
            marginLeft: (-paneW * k) / 2,
            marginTop: (-paneH * k) / 2,
            borderRadius: 34 * k,
            background: 'rgba(255,255,255,0.45)',
            border: `${2 * k}px solid rgba(255,255,255,0.7)`,
            fontFamily: FONT,
            padding: 28 * k,
            opacity: interpolate(frame, [i * 4, i * 4 + 12], [0, 1], clamp),
          }}
        >
          <div style={{ fontWeight: 800, fontSize: 32 * k, color: '#5B4A40' }}>{c}</div>
        </div>
      ))}
      {[[0, 'Frontend Dev', 'Lumen', '#2E9E5B'], [0, 'Full-Stack', 'Harbor', '#E2683C'], [1, 'AI Engineer', 'Quill', '#1C1D23']].map(([c, t, co, lg], i) => (
        <JobTile key={t} title={t} company={co} meta={cols[c]} logo={lg} w={paneW - 36} x={W * colX[c]} y={top + (c === 0 ? -5 + i * 150 : -5) * k} opacity={0.5 * interpolate(frame, [8 + i * 4, 20 + i * 4], [0, 1], clamp)} scale={0.96} />
      ))}
      <JobTile
        title="Mobile Engineer"
        company="Northbeam"
        meta={status}
        logo="#7B61FF"
        w={paneW - 36}
        x={W * pos}
        y={lerp(H * 1.3, top - 150 * k, enter)}
        rz={Math.sin(step1 * Math.PI) * 4 + Math.sin(step2 * Math.PI) * 4}
        scale={1 + Math.sin(step1 * Math.PI) * 0.06 + Math.sin(step2 * Math.PI) * 0.06}
      />
      <div
        style={{
          position: 'absolute',
          left: W * colX[2],
          top: top - 20 * k,
          transform: `translateX(-50%) scale(${lerp(0.6, 1, cal)})`,
          opacity: cal,
          background: '#fff',
          borderRadius: 26 * k,
          padding: `${18 * k}px ${22 * k}px`,
          boxShadow: `0 ${20 * k}px ${40 * k}px rgba(60,30,10,0.16)`,
          fontFamily: FONT,
          display: 'flex',
          gap: 16 * k,
          alignItems: 'center',
          whiteSpace: 'nowrap',
        }}
      >
        <div style={{ width: 64 * k, borderRadius: 14 * k, overflow: 'hidden', textAlign: 'center', border: `${2 * k}px solid ${C.line}` }}>
          <div style={{ background: '#E5483B', color: '#fff', fontWeight: 800, fontSize: 15 * k, padding: `${3 * k}px 0` }}>THU</div>
          <div style={{ fontWeight: 800, fontSize: 30 * k, color: C.ink, padding: `${2 * k}px 0` }}>21</div>
        </div>
        <div>
          <div style={{ fontWeight: 800, fontSize: 24 * k, color: C.ink }}>Interview, 10:30</div>
          <div style={{ fontWeight: 600, fontSize: 19 * k, color: C.grey }}>Added to your calendar</div>
        </div>
      </div>
    </AbsoluteFill>
  );
}

// 8. The icon draws itself, then the name, tagline and link.
export function Logo() {
  const frame = useCurrentFrame();
  const { W, H, k } = useLayout();
  const box = useSpring(0, { damping: 14, stiffness: 120 });
  const wave = interpolate(frame, [10, 34], [0, 1], { ...clamp, easing: ease });
  const arrow = interpolate(frame, [20, 42], [0, 1], { ...clamp, easing: ease });
  const dot = useSpring(38, { damping: 9, stiffness: 200 });
  const name = useSpring(46, { damping: 16, stiffness: 120 });
  const tag = interpolate(frame, [58, 72], [0, 1], { ...clamp, easing: ease });
  const foot = interpolate(frame, [74, 90], [0, 1], { ...clamp, easing: ease });
  const S = 260 * k;
  const iconY = H * 0.36 - lerp(0, 30 * k, name);
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <div
        style={{
          position: 'absolute',
          left: W / 2,
          top: iconY,
          width: S,
          height: S,
          marginLeft: -S / 2,
          marginTop: -S / 2,
          borderRadius: 62 * k,
          overflow: 'hidden',
          transform: `scale(${box}) rotate(${lerp(-12, 0, box)}deg)`,
          boxShadow: `0 ${40 * k}px ${80 * k}px rgba(10,10,11,0.25)`,
        }}
      >
        <svg viewBox="0 0 1024 1024" width={S} height={S}>
          <defs>
            <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#1C1D23" />
              <stop offset="1" stopColor="#08080A" />
            </linearGradient>
          </defs>
          <rect width="1024" height="1024" fill="url(#g)" />
          <path d="M232 640 C 330 560, 420 720, 520 640 S 700 560, 792 640" fill="none" stroke={C.lime} strokeWidth="56" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - wave} />
          <path d="M300 520 L 700 300" stroke={C.lime} strokeWidth="64" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - arrow} />
          <path d="M520 280 L 712 294 L 640 470" fill="none" stroke={C.lime} strokeWidth="64" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - interpolate(arrow, [0.5, 1], [0, 1], clamp)} />
          <circle cx="300" cy="520" r={44 * dot} fill={C.lavender} />
        </svg>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: H * 0.56, textAlign: 'center' }}>
        <div style={{ fontWeight: 800, fontSize: 120 * k, letterSpacing: -5 * k, color: C.ink, opacity: name, transform: `translateY(${(1 - name) * 40 * k}px)`, lineHeight: 1 }}>Driftwork</div>
        <div style={{ fontWeight: 700, fontSize: 42 * k, color: '#5F5C57', marginTop: 22 * k, opacity: tag, transform: `translateY(${(1 - tag) * 20 * k}px)` }}>
          Remote jobs, steered by <span style={{ color: C.violet }}>AI</span>.
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 16 * k, marginTop: 44 * k, opacity: foot, flexWrap: 'wrap', padding: `0 ${40 * k}px` }}>
          {['iOS · Android · Web', 'React Native · Node.js · Gemini', 'github.com/vishu3053/driftwork'].map((t, i) => (
            <span key={t} style={{ fontWeight: 700, fontSize: 24 * k, color: i === 2 ? C.ink : '#5F5C57', background: i === 2 ? C.lime : 'rgba(10,10,11,0.06)', borderRadius: 999, padding: `${12 * k}px ${24 * k}px` }}>
              {t}
            </span>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
}
