/** Visible, focused home time only. Never queue missed reactions. */
export class HomeSocialMotion {
  private greeting = true;
  private editingTime = 0;
  private tiltAt = -1;
  private side = 1;
  get inputSeconds() {
    return this.editingTime;
  }
  acknowledgeGreeting() {
    this.greeting = false;
  }
  requestGreeting() {
    this.greeting = true;
  }
  suspend() {
    this.greeting = false;
    this.editingTime = 0;
    this.tiltAt = -1;
  }
  update(
    delta: number,
    state: { enabled: boolean; editing: boolean; busy: boolean },
  ) {
    if (!state.enabled) {
      this.suspend();
      return { wave: false, roll: 0 };
    }
    const dt = Number.isFinite(delta) ? Math.max(0, delta) : 0;
    if (!state.editing) {
      this.editingTime = 0;
      this.tiltAt = -1;
      const wave = this.greeting && !state.busy;
      if (wave) this.greeting = false;
      return { wave, roll: 0 };
    }
    this.greeting = false;
    const previous = Math.floor(this.editingTime / 15);
    this.editingTime += dt;
    const interval = Math.floor(this.editingTime / 15);
    if (interval > previous) {
      this.tiltAt = state.busy || dt > 2 ? -1 : interval * 15;
      this.side = interval % 2 === 1 ? 1 : -1;
    }
    if (state.busy) this.tiltAt = -1;
    const phase = this.editingTime - this.tiltAt;
    const roll =
      this.tiltAt < 0 || phase >= 2
        ? 0
        : this.side * 0.14 * Math.sin((Math.PI * phase) / 2) ** 2;
    return { wave: false, roll };
  }
}
