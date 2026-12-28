import { analyse } from './analysis';
self.onmessage = (e: MessageEvent<{ mono: Float32Array; sr: number }>) =>
  self.postMessage(analyse(e.data.mono, e.data.sr));
