// The pointer is a small light (a CSS cursor, so it never lags). A ring of dots trails it, spins as fast as you move and opens over buttons.
export function cursor(gate: HTMLElement) {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const ring = document.createElement('div');
  ring.id = 'ring';
  ring.ariaHidden = 'true';
  gate.append(ring);
  let mx = 0,
    my = 0,
    x = 0,
    y = 0,
    size = 1,
    turn = 0,
    speed = 0,
    over = false;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    if (!ring.classList.contains('on')) {
      x = mx = e.clientX;
      y = my = e.clientY;
      ring.classList.add('on');
    }
    speed = Math.min(22, speed + Math.hypot(e.clientX - mx, e.clientY - my) * 0.05);
    mx = e.clientX;
    my = e.clientY;
  });
  document.documentElement.addEventListener('pointerleave', () => ring.classList.remove('on'));
  gate.addEventListener('pointerover', (e) => {
    over = !!(e.target as Element).closest('button');
  });
  gate.addEventListener('pointerdown', () => {
    size = 0.45;
    speed = 22;
  });
  return (dt: number) => {
    const k = 1 - Math.exp(-dt * 15);
    x += (mx - x) * k;
    y += (my - y) * k;
    size += ((over ? 1.7 : 1) - size) * k;
    speed += (1 - speed) * Math.min(1, dt * 3);
    turn += speed * dt;
    ring.style.transform = `translate(${x}px,${y}px) rotate(${turn}rad) scale(${size})`;
  };
}
