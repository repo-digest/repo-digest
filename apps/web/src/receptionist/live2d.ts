// The Live2D receptionist: Niziiro Mao, a Live2D Inc. sample model, rendered with PixiJS v8 and
// @naari3/pixi-live2d-display.
//
// Licensing: the Cubism Core runtime and the sample model can't live in this public repo. They sit in
// the private data repo under live2d/ (fetched per device, see live2d-assets.ts), and for local builds
// in the gitignored public/live2d/, both laid out as:
//   - live2dcubismcore.min.js: Core/ of the Cubism SDK for Web 5-r.4 (Core 5.x; the plugin can't run
//     the Core 6 that ships with 5-r.5)
//   - mao/: Niziiro Mao's runtime/ folder from Live2D's sample data, its texture downscaled to
//     mao_pro.2048/texture_00.png (model3.json updated to match)
// Without them the app falls back to the drawn SVG receptionist.
//
// Everything here is loaded on demand, so the Live2D code never weighs down the main bundle.
import type { Mood } from './lines';

const BASE = `${import.meta.env.BASE_URL}live2d/`;
const CORE_URL = `${BASE}live2dcubismcore.min.js`;
const MODEL_URL = `${BASE}mao/mao_pro.model3.json`;

/** Required by the sample data terms wherever content using the model is published. */
export const LIVE2D_CREDIT =
  'This content uses sample data owned and copyrighted by Live2D Inc. The sample data are utilized in accordance with terms and conditions set by Live2D Inc.';

/** Her moods, as the model's own expressions (see mao/expressions/*.exp3.json). */
const EXPRESSION: Record<Mood, string> = {
  smile: 'exp_01', // neutral
  happy: 'exp_02', // eye smile
  wink: 'exp_04', // sparkling eye smile
  worried: 'exp_05', // sad brows, mouth corners down
  surprised: 'exp_07', // wide eyes, small pupils
};

/** Gesture motions in the model's unnamed group: mtn_02..04 are short gestures, special_01..03 magic. */
const GESTURES = [0, 1, 2];
const MAGIC = [3, 4, 5];

/** Part of the model shown in the dock: from the hat down to the chest, as fractions of its height. */
const FRAME = { top: 0.06, height: 0.44 };

/** Live2D renders with WebGL 2. */
export const supportsLive2D = () =>
  typeof WebGL2RenderingContext !== 'undefined';

export interface Live2DAvatar {
  /** Show a mood; a new line also gets a gesture (or, for big news, a little magic). */
  say(mood: Mood, lineId: number): void;
  setTalking(talking: boolean): void;
  /** Look toward a point on screen, in client coordinates. */
  lookAt(clientX: number, clientY: number): void;
  destroy(): void;
}

let coreLoaded: Promise<void> | null = null;

function loadCore(): Promise<void> {
  coreLoaded ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CORE_URL;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Cubism Core failed to load'));
    document.head.appendChild(script);
  });
  return coreLoaded;
}

export async function mountLive2D(
  canvas: HTMLCanvasElement,
  options: { reducedMotion: boolean },
): Promise<Live2DAvatar> {
  await loadCore();
  // pixi.js/unsafe-eval swaps Pixi's generated code for static paths, so no 'unsafe-eval' is needed.
  const [pixi, , { Live2DModel, MotionPriority, cubism5Ready }] =
    await Promise.all([
      import('pixi.js'),
      import('pixi.js/unsafe-eval'),
      import('@naari3/pixi-live2d-display/cubism5'),
    ]);
  await cubism5Ready();
  // Pixi decodes images in blob: workers by default, which the CSP (worker-src 'self') blocks.
  pixi.Assets.setPreferences({ preferWorkers: false });

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const app = new pixi.Application();
  await app.init({
    canvas,
    width,
    height,
    backgroundAlpha: 0,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    preference: 'webgl',
    autoStart: true,
  });
  app.ticker.maxFPS = 30; // a dock character doesn't need more, and it saves battery
  // Cubism's mask pass leaves the clear color opaque white, and Pixi would clear the next frame with it.
  // Reset it before each render (this runs at normal priority, ahead of the app's render).
  const gl = (app.renderer as { gl?: WebGL2RenderingContext }).gl;
  app.ticker.add(() => gl?.clearColor(0, 0, 0, 0));

  const model = await Live2DModel.from(MODEL_URL, {
    ticker: app.ticker,
    autoHitTest: false,
    autoFocus: false,
    idleMotionGroup: options.reducedMotion ? 'None' : 'Idle',
  });
  // Without this the plugin looks for a global `app` to find the renderer, and draws nothing.
  model.setRenderer(app.renderer);
  app.stage.addChild(model);

  // Frame the bust: scale so FRAME.height of the model fills the canvas, centered.
  const natural = { w: model.width, h: model.height };
  const scale = height / (natural.h * FRAME.height);
  model.scale.set(scale);
  model.anchor.set(0.5, 0);
  model.position.set(width / 2, -natural.h * scale * FRAME.top);

  // Lip sync: drive the mouth's "A" shape every frame, after motions have set their values.
  const core = model.internalModel?.coreModel as
    | {
        getParameterCount(): number;
        getParameterId(i: number): { getString(): { s: string } };
        setParameterValueByIndex(i: number, value: number): void;
      }
    | undefined;
  let mouthIndex = -1;
  if (core)
    for (let i = 0; i < core.getParameterCount(); i++)
      if (core.getParameterId(i).getString().s === 'ParamA') mouthIndex = i;
  let talking = false;
  let mouth = 0;
  let clock = 0;
  model.internalModel?.on('beforeModelUpdate', () => {
    clock += app.ticker.deltaMS / 1000;
    const target = talking ? 0.35 + 0.45 * Math.abs(Math.sin(clock * 11)) : 0;
    mouth += (target - mouth) * 0.5;
    if (core && mouthIndex >= 0)
      core.setParameterValueByIndex(mouthIndex, mouth);
  });

  return {
    say(mood, lineId) {
      void model.expression(EXPRESSION[mood]);
      if (options.reducedMotion) return;
      const pool =
        mood === 'surprised' ? MAGIC : mood === 'smile' ? null : GESTURES;
      if (pool)
        void model.motion(
          '',
          pool[lineId % pool.length],
          MotionPriority.NORMAL,
        );
    },
    setTalking(next) {
      talking = next;
    },
    lookAt(clientX, clientY) {
      const box = canvas.getBoundingClientRect();
      // focus() takes stage coordinates; aim at a point relative to her face.
      model.focus(clientX - box.left, clientY - box.top);
    },
    destroy() {
      // The model first, while the ticker it unregisters from still exists. Its texture stays in Pixi's
      // asset cache for the next mount (e.g. setup's receptionist handing over to the app's).
      app.stage.removeChild(model);
      model.destroy({ children: true });
      app.destroy({ removeView: false }, { children: true });
    },
  };
}
