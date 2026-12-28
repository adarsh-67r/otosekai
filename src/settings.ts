import { KINDS, PLACES, type Kind } from './journey';

// What the player can change. Kept on this computer between visits.
const CHOICES = {
  difficulty: { label: 'Difficulty', of: { easy: 'Easy', normal: 'Normal', hard: 'Hard' }, start: 'normal' },
  world: {
    label: 'World',
    of: {
      song: 'Match the song',
      ...(Object.fromEntries(KINDS.map((k) => [k, PLACES[k].name])) as { [K in Kind]: string }),
    },
    start: 'song',
  },
  runner: {
    label: 'Runner',
    of: {
      song: 'Match the song',
      '#ffb02e': 'Amber',
      '#ff5fa8': 'Pink',
      '#9a7bff': 'Violet',
      '#4fc3ff': 'Blue',
      '#ffffff': 'White',
    },
    start: 'song',
  },
  picture: { label: 'Picture', of: { auto: 'Automatic', sharp: 'Sharpest', fast: 'Fastest' }, start: 'auto' },
  shake: { label: 'Camera shake', of: { on: 'On', off: 'Off' }, start: 'on' },
} as const;
const SLIDERS = {
  volume: { label: 'Volume', max: 100, step: 5, start: 100, unit: '%', hint: '' },
  delay: {
    label: 'Sound delay',
    max: 400,
    step: 10,
    start: 0,
    unit: ' ms',
    hint: 'Raise this if wireless headphones make the obstacles arrive before the beat.',
  },
} as const;
type Choice = keyof typeof CHOICES;
type Slider = keyof typeof SLIDERS;

export const options = Object.fromEntries(
  [...Object.entries(CHOICES), ...Object.entries(SLIDERS)].map(([k, v]) => [k, v.start]),
) as { [K in Choice]: keyof (typeof CHOICES)[K]['of'] } & Record<Slider, number>;
try {
  // only take back what still makes sense
  const kept = JSON.parse(localStorage.getItem('settings') ?? '{}') as Record<string, unknown>;
  for (const k in CHOICES)
    if (Object.hasOwn(CHOICES[k as Choice].of, String(kept[k]))) Object.assign(options, { [k]: kept[k] });
  for (const k in SLIDERS) {
    const v = Number(kept[k] ?? NaN);
    if (v >= 0 && v <= SLIDERS[k as Slider].max) Object.assign(options, { [k]: v });
  }
} catch {
  /* start fresh */
}

// Fills the settings window, and tells you whenever something changes.
export function settings(form: HTMLElement, changed: (k: string) => void) {
  const set = (k: string, v: string | number) => {
    Object.assign(options, { [k]: v });
    try {
      localStorage.setItem('settings', JSON.stringify(options));
    } catch {
      /* private windows may not keep them */
    }
    changed(k);
  };
  for (const [k, { label, of }] of Object.entries(CHOICES)) {
    const f = document.createElement('fieldset');
    f.innerHTML = `<legend>${label}</legend>`;
    for (const [v, text] of Object.entries(of)) {
      const l = document.createElement('label');
      l.innerHTML = `<input type="radio" name="${k}" value="${v}"${options[k as Choice] === v ? ' checked' : ''}><span>${v[0] === '#' ? `<i style="background:${v}"></i>` : ''}${text}</span>`;
      l.firstElementChild!.addEventListener('change', () => set(k, v));
      f.append(l);
    }
    form.append(f);
  }
  for (const [k, { label, max, step, unit, hint }] of Object.entries(SLIDERS)) {
    const l = document.createElement('label'),
      show = () => {
        l.querySelector('output')!.textContent = `${options[k as Slider]}${unit}`;
      };
    l.className = 'slide';
    l.innerHTML = `<b>${label}</b><input type="range" name="${k}" min="0" max="${max}" step="${step}" value="${options[k as Slider]}"><output></output>${hint ? `<small>${hint}</small>` : ''}`;
    show();
    l.querySelector('input')!.addEventListener('input', (e) => {
      set(k, Number((e.target as HTMLInputElement).value));
      show();
    });
    form.append(l);
  }
}
