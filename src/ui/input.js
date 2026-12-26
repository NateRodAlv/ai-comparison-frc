// Keyboard + gamepad to a simple driver state.
export function createInput() {
  const down = new Set(), pressed = new Set();
  const typing = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName);
  addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey) return;
    if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    down.add(e.code);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());
  let prevButtons = [];
  const axis = (a, b) => (down.has(b) ? 1 : 0) - (down.has(a) ? 1 : 0);
  return {
    clear() { down.clear(); pressed.clear(); },
    read() {
      // MoSim-style layout: WASD drive, J/L turn, hold Shift to intake
      const s = {
        forward: axis('KeyS', 'KeyW'), left: axis('KeyD', 'KeyA'),
        turn: axis('KeyL', 'KeyJ') || axis('ArrowRight', 'ArrowLeft'),
        intake: down.has('ShiftLeft') || down.has('ShiftRight'),
        slow: down.has('KeyE'),
        shoot: down.has('Space') || down.has('KeyK'), place: down.has('KeyF'), eject: down.has('KeyO'),
      };
      const hit = (code) => pressed.has(code);
      s.stow = hit('KeyQ'); s.climb = hit('KeyC'); s.drop = hit('KeyX'); s.fieldToggle = hit('KeyR'); s.view = hit('KeyV'); s.pause = hit('Escape') || hit('KeyP');
      s.level = hit('Digit1') ? 0 : hit('Digit2') ? 1 : hit('Digit3') ? 2 : hit('Digit0') || s.stow ? -1 : null;
      const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
      if (pad) {
        const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v);
        s.forward ||= -dz(pad.axes[1]); s.left ||= -dz(pad.axes[0]); s.turn ||= -dz(pad.axes[2] || 0);
        const b = pad.buttons.map((x) => x.pressed), edge = (i) => b[i] && !prevButtons[i];
        s.intake ||= b[6]; s.shoot ||= b[7]; s.place ||= b[2]; s.eject ||= b[1];
        s.climb ||= edge(0); s.drop ||= edge(3); s.view ||= edge(9);
        if (edge(12)) s.level = 2; if (edge(15) || edge(14)) s.level = 1; if (edge(13)) s.level = 0; if (edge(4)) s.level = -1;
        prevButtons = b;
      }
      pressed.clear();
      return s;
    },
  };
}
