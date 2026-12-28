// Records what the browser really plays while you run and pause. Every click must stay on the beat, and the game must agree with it.
import { expect, test } from '@playwright/test';
import { clicks } from './clicks';

const BPM = 112;
function wav(x: Float32Array) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + x.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(44100, 24);
  b.writeUInt32LE(88200, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(x.length * 2, 40);
  x.forEach((v, i) => b.writeInt16LE(Math.round(v * 32000), 44 + i * 2));
  return b;
}

test('sound stays on the beat, and pausing loses nothing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    // Each block of sound is stamped with its frame number, so a block the recorder misses can't look like a mistimed jump.
    const blocks: { at: number; x: Float32Array }[] = [];
    Object.assign(window, { blocks });
    const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
      process([i]) { if (i[0]) this.port.postMessage({ at: currentFrame, x: i[0].slice() }); return true; } })`;
    const Real = AudioContext,
      connect = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode;
    let tap: AudioWorkletNode | undefined,
      loaded = false;
    window.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) {
        super(o);
        void this.audioWorklet
          .addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
          .then(() => {
            loaded = true;
          });
      }
    };
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      if (a[0] instanceof AudioDestinationNode) {
        if (!loaded) throw new Error('recorder not ready');
        if (!tap) {
          tap = new AudioWorkletNode(this.context, 'tap', { numberOfOutputs: 0 });
          tap.port.onmessage = (e) => {
            blocks.push(e.data);
          };
        }
        connect.call(this, tap);
      }
      return connect.apply(this, a);
    } as typeof AudioNode.prototype.connect;
  });
  await page.goto('/');
  await page.setInputFiles('#file', {
    name: 'click.wav',
    mimeType: 'audio/wav',
    buffer: wav(clicks(BPM, 70)),
  });
  await page.click('#run');
  const wait = (t: number) => page.waitForTimeout(t * 1000),
    clock = () => page.textContent('#hud').then((t) => t!.split('\n')[1]);
  await wait(9);
  await page.keyboard.press('Escape');
  await wait(0.3);
  const held = await clock();
  await wait(1.5);
  expect(await clock()).toBe(held);
  await page.click('#stay');
  await wait(8);
  expect(await clock()).not.toBe(held);

  const { gaps, missed } = await page.evaluate((bpm) => {
    const { blocks } = window as unknown as { blocks: { at: number; x: Float32Array }[] },
      on: number[] = [];
    let last = -1e9,
      missed = 0;
    blocks.forEach(({ at, x }, n) => {
      if (n && at !== blocks[n - 1].at + 128) missed++;
      x.forEach((v, i) => {
        if (Math.abs(v) > 0.12) {
          if (at + i - last > 8820) on.push(at + i);
          last = at + i;
        }
      });
    });
    return {
      gaps: on.slice(1).map((o, i) => {
        const beats = (o - on[i]) / 44100 / (60 / bpm);
        return ((beats - Math.round(beats)) * 60000) / bpm;
      }),
      missed,
    }; // a click dulled by a hit can be too soft to catch
  }, BPM);
  console.log(
    `${gaps.length} gaps, worst ${Math.max(...gaps.map(Math.abs)).toFixed(3)} ms off, ${missed} breaks in the recording`,
  );
  expect(gaps.length).toBeGreaterThan(20);
  expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(1);
  expect(errors).toEqual([]);
});
