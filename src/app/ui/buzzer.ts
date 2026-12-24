/** The sound at the end of a period. Browsers allow it only once `ready` was called from a tap. */
export class Buzzer {
  #audio: AudioContext | undefined;

  ready() {
    this.#audio ??= new AudioContext();
    void this.#audio.resume();
  }

  sound() {
    const audio = this.#audio;
    if (!audio) return;
    const volume = audio.createGain();
    const end = audio.currentTime + 1.2;
    volume.gain.setValueAtTime(0.25, end - 0.1);
    volume.gain.linearRampToValueAtTime(0, end);
    volume.connect(audio.destination);
    // Two low notes slightly apart, like the horn in a hall.
    for (const pitch of [233, 247]) {
      const tone = audio.createOscillator();
      tone.type = 'sawtooth';
      tone.frequency.value = pitch;
      tone.connect(volume);
      tone.start();
      tone.stop(end);
    }
  }

  close() {
    void this.#audio?.close();
  }
}
