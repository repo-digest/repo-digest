// Mira, the guild receptionist: an original character drawn as layered SVG. Layers move on their own
// (breathing, blinking, hair sway, head tilt) through CSS, her eyes and head follow the pointer, and her
// face changes with her mood and while she talks.
import { useEffect, useId, useRef } from 'react';
import type { Mood } from './lines';

const C = {
  hair: '#f6b8a8',
  hairShade: '#e0928a',
  hairDeep: '#c4716b',
  hairLine: '#8a4446',
  hairShine: '#ffe6dc',
  skin: '#fdebe0',
  skinShade: '#f3c9b8',
  line: '#43222a',
  irisTop: '#0b4a41',
  irisMid: '#1e8a71',
  irisLow: '#8ae6c6',
  mouth: '#8e2f3b',
  tongue: '#ec8a8f',
  blouse: '#fbf6ee',
  blouseShade: '#e2d6c4',
  vest: '#2c5a45',
  vestShade: '#1c3d2e',
  ribbon: '#b8372d',
  ribbonShade: '#86241d',
  gold: '#e7b652',
  goldLine: '#8a6216',
  gem: '#c0392b',
};

/** Eye white, in the eye's own coordinates; also clips the iris. */
const SCLERA =
  'M-12.5 -3 Q-4 -13 11 -7.5 Q13.5 3 9 10 Q2 14.5 -5 12.5 Q-12 9 -12.5 -3Z';

/** Face outline, also used to keep the bangs' shadow on the skin. */
const FACE =
  'M65 92 C65 121 80 139 100 148 C120 139 135 121 135 92 C135 63 120 51 100 51 C80 51 65 63 65 92Z';

/** Crown and bangs: the hair over the head, ending in swept strands above the eyes. */
const BANGS =
  'M61 104 Q52 70 62 50 Q76 32 100 32 Q124 32 138 50 Q148 70 139 104 ' +
  'Q137 92 132 84 Q131 95 127 100 Q124 86 118 76 Q117 89 112 96 Q108 84 102 74 ' +
  'Q100 87 95 95 Q92 84 86 77 Q83 89 78 97 Q76 86 71 80 Q69 91 66 99 Q64 100 61 104Z';

const LOCK_LEFT =
  'M64 84 Q52 112 55 150 Q57 178 47 204 Q58 205 66 190 Q74 166 72 128 Q71 104 70 92Z';
const LOCK_LEFT_SHADE =
  'M66 102 Q60 130 62 160 Q63 178 57 196 Q65 188 68 168 Q71 140 68 106Z';

/** Mirror a path across the face's center line (x = 100). */
const mirror = (d: string) =>
  d.replace(
    /(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g,
    (_, x: string, y: string) => `${200 - Number(x)} ${y}`,
  );

/** One eye, drawn around (0, 0); `closed` draws the happy ^ arc instead. */
function Eye({
  irisId,
  clipId,
  closed,
}: {
  irisId: string;
  clipId: string;
  closed: boolean;
}) {
  if (closed)
    return (
      <path
        d="M-11.5 3 Q0 -8.5 11.5 3"
        fill="none"
        stroke={C.line}
        strokeWidth={2.8}
        strokeLinecap="round"
      />
    );
  return (
    <g className="mira-eye">
      <path d={SCLERA} fill="#fff" />
      <g clipPath={`url(#${clipId})`}>
        <g className="mira-iris">
          <ellipse
            cx="0"
            cy="1.5"
            rx="9.2"
            ry="12"
            fill={`url(#${irisId})`}
            stroke={C.irisTop}
            strokeWidth={1}
          />
          <ellipse cx="0" cy="3" rx="4" ry="6" fill="#082824" />
          <circle cx="-3.5" cy="-3.5" r="3.6" fill="#fff" />
          <circle cx="4" cy="7" r="1.7" fill="#fff" opacity="0.9" />
          <circle cx="5" cy="-2" r="0.9" fill="#fff" opacity="0.8" />
        </g>
        {/* Shadow of the upper lid across the top of the eye. */}
        <path
          d="M-13 -4 Q-3 -13 12 -7 L12 -3 Q-2 -8 -13 0Z"
          fill={C.line}
          opacity={0.18}
        />
      </g>
      {/* Upper lash line with an outer flick, a soft lid crease and the lower lash. */}
      <path
        d="M-15 -0.5 Q-6 -15.5 12 -8.5 Q14 -7 14.5 -4 Q12 -5.8 10.5 -5.2 Q-3 -11.5 -12.5 1.5 Q-14.5 2 -15 -0.5Z"
        fill={C.line}
      />
      <path d="M-12.5 -1 L-17 1.5 L-13 2.5Z" fill={C.line} />
      <path
        d="M-10 -11.5 Q1 -17 11 -11"
        fill="none"
        stroke={C.line}
        strokeWidth={0.8}
        opacity={0.4}
      />
      <path
        d="M-6 12.8 Q1 14.5 7 11.2"
        fill="none"
        stroke={C.line}
        strokeWidth={1}
        strokeLinecap="round"
        opacity={0.5}
      />
    </g>
  );
}

const BROWS: Record<Mood, string> = {
  smile: 'M-10 -22 Q0 -27 10 -23.5',
  happy: 'M-10 -23 Q0 -28 10 -24.5',
  wink: 'M-10 -22 Q0 -27 10 -23.5',
  surprised: 'M-10 -26 Q0 -31 10 -27',
  worried: 'M-10 -21.5 Q0 -23 10 -27.5',
};

function Mouth({ mood, open }: { mood: Mood; open: boolean }) {
  if (mood === 'surprised')
    return (
      <ellipse
        cx="100"
        cy="131"
        rx={open ? 3.6 : 2.8}
        ry={open ? 4.6 : 3.6}
        fill={C.mouth}
      />
    );
  if (open || mood === 'happy' || mood === 'wink')
    return (
      <g>
        <path
          d={
            open && mood !== 'happy'
              ? 'M94.5 127.5 Q100 126.5 105.5 127.5 Q104 134.5 100 134.5 Q96 134.5 94.5 127.5Z'
              : 'M93 127 Q100 127.5 107 127 Q105 136 100 136 Q95 136 93 127Z'
          }
          fill={C.mouth}
        />
        <path
          d="M96.5 132.8 Q100 130 103.5 132.8 Q102 135.2 100 135.2 Q98 135.2 96.5 132.8Z"
          fill={C.tongue}
        />
      </g>
    );
  if (mood === 'worried')
    return (
      <path
        d="M94 130 Q97 127.5 100 130 Q103 132.5 106 130"
        fill="none"
        stroke={C.line}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
    );
  return (
    <path
      d="M94 128 Q100 133.5 106 128"
      fill="none"
      stroke={C.line}
      strokeWidth={1.6}
      strokeLinecap="round"
    />
  );
}

export function Mira({ mood, talking }: { mood: Mood; talking: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ids = {
    iris: `mira-iris-${uid}`,
    hair: `mira-hair-${uid}`,
    backHair: `mira-backhair-${uid}`,
    sclera: `mira-sclera-${uid}`,
    face: `mira-face-${uid}`,
  };
  const svgRef = useRef<SVGSVGElement>(null);

  // Look toward the pointer: sets --look-x/--look-y in [-1, 1] for the CSS to turn her head and eyes.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svg.getBoundingClientRect();
        const cx = box.left + box.width / 2;
        const cy = box.top + box.height * 0.4;
        const clamp = (v: number) => Math.max(-1, Math.min(1, v));
        svg.style.setProperty(
          '--look-x',
          String(clamp((event.clientX - cx) / 400)),
        );
        svg.style.setProperty(
          '--look-y',
          String(clamp((event.clientY - cy) / 400)),
        );
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  const happyEyes = mood === 'happy';
  const blush = mood === 'happy' || mood === 'wink' ? 0.55 : 0.32;
  const hair = `url(#${ids.hair})`;

  return (
    <svg
      ref={svgRef}
      className={`mira mood-${mood}`}
      viewBox="0 0 200 240"
      role="img"
      aria-label="Mira, the guild receptionist"
    >
      <defs>
        <linearGradient id={ids.iris} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.irisTop} />
          <stop offset="0.5" stopColor={C.irisMid} />
          <stop offset="1" stopColor={C.irisLow} />
        </linearGradient>
        <linearGradient id={ids.hair} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.hair} />
          <stop offset="1" stopColor={C.hairShade} />
        </linearGradient>
        <linearGradient id={ids.backHair} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={C.hairShade} />
          <stop offset="1" stopColor={C.hairDeep} />
        </linearGradient>
        {/* userSpaceOnUse: applies in each eye's own (mirrored) coordinates. */}
        <clipPath id={ids.sclera} clipPathUnits="userSpaceOnUse">
          <path d={SCLERA} />
        </clipPath>
        <clipPath id={ids.face} clipPathUnits="userSpaceOnUse">
          <path d={FACE} />
        </clipPath>
      </defs>

      <g className="mira-breath">
        {/* Long hair behind the shoulders. */}
        <g className="mira-hair-back">
          <path
            d="M58 68 Q40 120 39 196 Q37 226 47 240 L153 240 Q163 226 161 196 Q160 120 142 68 Q130 32 100 30 Q70 32 58 68Z"
            fill={`url(#${ids.backHair})`}
            stroke={C.hairLine}
            strokeWidth={1.2}
          />
        </g>

        {/* Shoulders: blouse, guild vest, collar, ribbon tie and badge. */}
        <g className="mira-body">
          <path d="M90 136 L90 162 Q100 169 110 162 L110 136Z" fill={C.skin} />
          <path
            d="M90 142 Q100 154 110 142 L110 154 Q100 162 90 154Z"
            fill={C.skinShade}
          />
          <path
            d="M88 160 Q68 166 48 174 Q28 184 22 210 L16 240 L184 240 L178 210 Q172 184 152 174 Q132 166 112 160 Q100 170 88 160Z"
            fill={C.blouse}
            stroke={C.line}
            strokeWidth={1.1}
            strokeLinejoin="round"
          />
          <path
            d="M48 176 Q62 190 72 202 L90 240 L16 240 L22 210 Q28 186 48 176Z"
            fill={C.vest}
            stroke={C.vestShade}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <path
            d="M152 176 Q138 190 128 202 L110 240 L184 240 L178 210 Q172 186 152 176Z"
            fill={C.vest}
            stroke={C.vestShade}
            strokeWidth={1.2}
            strokeLinejoin="round"
          />
          <path
            d="M72 202 L90 240 M128 202 L110 240"
            stroke={C.gold}
            strokeWidth={1.4}
          />
          <path
            d="M100 196 Q99 218 100 240"
            fill="none"
            stroke={C.blouseShade}
            strokeWidth={1.2}
          />
          <path
            d="M88 159 L100 172 L93 184 L80 168Z"
            fill={C.blouse}
            stroke={C.blouseShade}
            strokeWidth={1.1}
            strokeLinejoin="round"
          />
          <path
            d="M112 159 L100 172 L107 184 L120 168Z"
            fill={C.blouse}
            stroke={C.blouseShade}
            strokeWidth={1.1}
            strokeLinejoin="round"
          />
          <g className="mira-ribbon">
            <path
              d="M98 176 L91 196 L96.5 193 L100.5 178Z"
              fill={C.ribbonShade}
            />
            <path
              d="M102 176 L109 196 L103.5 193 L99.5 178Z"
              fill={C.ribbonShade}
            />
            <path
              d="M100 175 Q87 164 83 172 Q85 183 100 175Z"
              fill={C.ribbon}
            />
            <path
              d="M100 175 Q113 164 117 172 Q115 183 100 175Z"
              fill={C.ribbon}
            />
            <rect
              x="96.5"
              y="171.5"
              width="7"
              height="7"
              rx="2.2"
              fill={C.ribbonShade}
            />
          </g>
          {/* Guild badge: a gold diamond set with a garnet. */}
          <path
            d="M58 203 L64.5 211 L58 219 L51.5 211Z"
            fill={C.gold}
            stroke={C.goldLine}
            strokeWidth={1}
          />
          <path d="M58 207 L61.2 211 L58 215 L54.8 211Z" fill={C.gem} />
        </g>

        <g className="mira-look">
          <g className="mira-head">
            {/* Ears and face. */}
            <path
              d="M66 99 Q57 96 59 108 Q61 118 69 118Z"
              fill={C.skin}
              stroke={C.line}
              strokeWidth={1}
            />
            <path
              d={mirror('M66 99 Q57 96 59 108 Q61 118 69 118Z')}
              fill={C.skin}
              stroke={C.line}
              strokeWidth={1}
            />
            <path d={FACE} fill={C.skin} stroke={C.line} strokeWidth={1.2} />
            {/* The bangs cast a soft shadow on the forehead. */}
            <path
              d={BANGS}
              transform="translate(1.5 3.5)"
              fill={C.skinShade}
              opacity={0.75}
              clipPath={`url(#${ids.face})`}
            />

            {/* Blush, a little stronger when she's happy. */}
            <g opacity={blush}>
              <ellipse cx="79" cy="121" rx="8.5" ry="3.6" fill="#ff8c8c" />
              <ellipse cx="121" cy="121" rx="8.5" ry="3.6" fill="#ff8c8c" />
              {happyEyes && (
                <path
                  d="M75 119.5 l-2 3 M79 119.5 l-2 3 M83 119.5 l-2 3 M117 119.5 l-2 3 M121 119.5 l-2 3 M125 119.5 l-2 3"
                  stroke="#e0606a"
                  strokeWidth={0.9}
                  strokeLinecap="round"
                />
              )}
            </g>

            {/* Eyes: blink together; the right one closes for a wink. */}
            <g className="mira-eyes">
              <g transform="translate(83 107)">
                <Eye irisId={ids.iris} clipId={ids.sclera} closed={happyEyes} />
              </g>
              <g transform="translate(117 107) scale(-1 1)">
                <Eye
                  irisId={ids.iris}
                  clipId={ids.sclera}
                  closed={happyEyes || mood === 'wink'}
                />
              </g>
            </g>

            <path
              d="M100 118 l-1.3 3.4"
              stroke="#d6988a"
              strokeWidth={1.3}
              strokeLinecap="round"
            />
            <Mouth mood={mood} open={talking} />

            {/* Crown and bangs, with strand lines and a shine. */}
            <path
              d={BANGS}
              fill={hair}
              stroke={C.hairLine}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
            <path
              d="M84 40 Q78 56 80 76 M100 34 Q98 54 102 72 M116 40 Q122 56 118 74 M70 54 Q66 70 70 84 M130 54 Q134 70 131 82"
              fill="none"
              stroke={C.hairDeep}
              strokeWidth={0.9}
              strokeLinecap="round"
              opacity={0.5}
            />
            <path
              d="M70 60 Q83 47 97 46 M107 46 Q121 48 131 60"
              fill="none"
              stroke={C.hairShine}
              strokeWidth={3.2}
              strokeLinecap="round"
              opacity={0.85}
            />

            <g className="mira-lock mira-lock-left">
              <path
                d={LOCK_LEFT}
                fill={hair}
                stroke={C.hairLine}
                strokeWidth={1.1}
                strokeLinejoin="round"
              />
              <path d={LOCK_LEFT_SHADE} fill={C.hairShade} opacity={0.6} />
              <rect
                x="55"
                y="156"
                width="13"
                height="6"
                rx="2"
                fill={C.gold}
                stroke={C.goldLine}
                strokeWidth={0.8}
                transform="rotate(8 61 159)"
              />
            </g>
            <g className="mira-lock mira-lock-right">
              <path
                d={mirror(LOCK_LEFT)}
                fill={hair}
                stroke={C.hairLine}
                strokeWidth={1.1}
                strokeLinejoin="round"
              />
              <path
                d={mirror(LOCK_LEFT_SHADE)}
                fill={C.hairShade}
                opacity={0.6}
              />
              <rect
                x="132"
                y="156"
                width="13"
                height="6"
                rx="2"
                fill={C.gold}
                stroke={C.goldLine}
                strokeWidth={0.8}
                transform="rotate(-8 139 159)"
              />
            </g>
            <path
              className="mira-ahoge"
              d="M99 35 Q101 15 117 10 Q107 19 106 35Z"
              fill={C.hair}
              stroke={C.hairLine}
              strokeWidth={1.1}
              strokeLinejoin="round"
            />

            {/* Brows sit over the bangs, as anime brows do. */}
            <g
              fill="none"
              stroke={C.hairLine}
              strokeWidth={1.7}
              strokeLinecap="round"
            >
              <path d={BROWS[mood]} transform="translate(83 107)" />
              <path
                d={BROWS[mood]}
                transform="translate(117 107) scale(-1 1)"
              />
            </g>

            {/* Crimson bow with a gold clasp. */}
            <g className="mira-bow">
              <path
                d="M130 46 Q142 30 152 40 Q147 53 130 46Z"
                fill={C.ribbon}
                stroke={C.ribbonShade}
                strokeWidth={1}
              />
              <path
                d="M130 46 Q124 28 112 34 Q115 49 130 46Z"
                fill={C.ribbon}
                stroke={C.ribbonShade}
                strokeWidth={1}
              />
              <circle
                cx="130"
                cy="45.5"
                r="3.6"
                fill={C.gold}
                stroke={C.goldLine}
                strokeWidth={0.8}
              />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
