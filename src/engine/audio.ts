// ─── Web Audio API Sound Effects ────────────────────────────────

let ctx: AudioContext | null = null;
const activeSoundTimers = new Set<ReturnType<typeof setTimeout>>();

const VOICE_MUTE_STORAGE_KEY = 'truco_audio_muted_v1';
let audioMuted: boolean = (() => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(VOICE_MUTE_STORAGE_KEY) === '1';
    }
  } catch {}
  return false;
})();

let cachedArgentineVoice: SpeechSynthesisVoice | null = null;

function pickArgentineVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  if (cachedArgentineVoice) return cachedArgentineVoice;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const lower = (s: string) => (s || '').toLowerCase();
  const findBy = (pred: (v: SpeechSynthesisVoice) => boolean) => voices.find(pred) || null;

  cachedArgentineVoice =
    // 1. Español de Argentina (es-AR) — preferir voz masculina/natural si existe
    findBy(v => lower(v.lang) === 'es-ar' && /tomas|elena|google|microsoft|argentina/i.test(v.name)) ||
    findBy(v => lower(v.lang) === 'es-ar') ||
    // 2. Español Rioplatense (Uruguay es-UY)
    findBy(v => lower(v.lang) === 'es-uy') ||
    // 3. Español Latinoamérica / genérico
    findBy(v => lower(v.lang).startsWith('es-419') || lower(v.lang) === 'es-cl' || lower(v.lang) === 'es-mx') ||
    findBy(v => lower(v.lang).startsWith('es')) ||
    null;

  return cachedArgentineVoice;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      cachedArgentineVoice = null;
      pickArgentineVoice();
    });
    pickArgentineVoice();
  } catch {}
}

export function isAudioMuted(): boolean {
  return audioMuted;
}

export function setAudioMuted(muted: boolean): void {
  audioMuted = Boolean(muted);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(VOICE_MUTE_STORAGE_KEY, audioMuted ? '1' : '0');
    }
  } catch {}
  if (audioMuted) {
    stopAllSounds();
  }
}

export function toggleAudioMuted(): boolean {
  setAudioMuted(!audioMuted);
  return audioMuted;
}

function scheduleSound(fn: () => void, delayMs: number) {
  const id = setTimeout(() => {
    activeSoundTimers.delete(id);
    if (!audioMuted) fn();
  }, delayMs);
  activeSoundTimers.add(id);
}

export function stopAllSounds() {
  for (const id of activeSoundTimers) {
    clearTimeout(id);
  }
  activeSoundTimers.clear();
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {}
}

const GAUCHO_CALL_LINES: Record<string, string[]> = {
  truco: ['¡Truco, che!', '¡Truco, paisano!', '¡Truco!'],
  retruco: ['¡Quiero retruco!', '¡Retruco, che!', '¡Retruco, hermano!'],
  vale4: ['¡Quiero vale cuatro!', '¡Vale cuatro, papá!', '¡Quiero vale cuatro, che!'],
  envido: ['¡Envido!', '¡Envido, che!'],
  real_envido: ['¡Real envido!', '¡Real envido, paisano!'],
  falta_envido: ['¡Falta envido!', '¡Falta envido, che!'],
  quiero: ['¡Quiero!', '¡Venga, quiero!'],
  no_quiero: ['No quiero.', 'Paso, no quiero.'],
  mazo: ['¡Me voy al mazo!', '¡Al mazo!'],
  son_buenas: ['Son buenas.'],
};

/** Reproduce con voz criolla/argentina (Web Speech API es-AR) los cantos del Truco */
export function speakCanto(
  callKeyOrText: string,
  options?: { isBot?: boolean; seatIndex?: number; rawText?: boolean }
) {
  if (audioMuted) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    let text = callKeyOrText;
    if (!options?.rawText) {
      const variants = GAUCHO_CALL_LINES[callKeyOrText];
      if (variants && variants.length > 0) {
        text = variants[Math.floor(Math.random() * variants.length)];
      }
    }
    if (!text || !text.trim()) return;

    const utter = new SpeechSynthesisUtterance(text);
    const voice = pickArgentineVoice();
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    } else {
      utter.lang = 'es-AR';
    }

    // Variar levemente el timbre según asiento para diferenciar jugador y gauchos en la mesa
    const seatOffset = typeof options?.seatIndex === 'number' ? (options.seatIndex % 4) : 0;
    utter.pitch = options?.isBot ? 0.84 + seatOffset * 0.06 : 0.96;
    utter.rate = options?.isBot ? 1.04 : 1.08;
    utter.volume = 0.95;

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  } catch {
    // Silencioso si el navegador bloquea speechSynthesis
  }
}

function getCtx(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(
  freq: number,
  type: OscillatorType = 'sine',
  duration = 0.15,
  vol = 0.2,
) {
  if (audioMuted) return;
  try {
    const c = getCtx();
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, c.currentTime);
    gain.gain.setValueAtTime(vol, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc.stop(c.currentTime + duration);
  } catch {
    // Silently fail if audio is not available
  }
}

export function soundCardPlay() {
  tone(320, 'triangle', 0.1, 0.25);
  scheduleSound(() => tone(500, 'sine', 0.06, 0.15), 50);
}

export function soundCardDeal() {
  tone(280, 'triangle', 0.06, 0.15);
}

export function soundShuffle() {
  // Fase 1: Entrelazado rápido de cartas (riffle) durante 1.4s
  const freqs = [
    220, 280, 240, 310, 260, 330, 250, 300,
    230, 290, 270, 320, 240, 310, 280, 340,
    260, 320, 290, 350, 270, 330, 280, 340
  ];
  freqs.forEach((freq, idx) => {
    scheduleSound(() => tone(freq, 'triangle', 0.035, 0.08), idx * 55);
  });

  // Fase 2: Puente y arqueo de naipes (bridge arch) a los 1.5s
  scheduleSound(() => {
    tone(380, 'sine', 0.08, 0.12);
    scheduleSound(() => tone(460, 'triangle', 0.09, 0.14), 90);
    scheduleSound(() => tone(520, 'triangle', 0.11, 0.16), 180);
  }, 1450);

  // Fase 3: Corte y cierre del mazo (cut & snap) a los 1.9s y 2.1s
  scheduleSound(() => {
    tone(190, 'triangle', 0.08, 0.12);
    scheduleSound(() => tone(230, 'triangle', 0.1, 0.15), 170);
  }, 1900);
}

export function soundCall() {
  tone(440, 'square', 0.07, 0.12);
  scheduleSound(() => tone(660, 'square', 0.15, 0.18), 80);
}

export function soundTruco() {
  tone(350, 'sawtooth', 0.1, 0.15);
  scheduleSound(() => tone(550, 'sawtooth', 0.1, 0.2), 100);
  scheduleSound(() => tone(700, 'sawtooth', 0.2, 0.25), 200);
}

export function soundWinRound() {
  tone(523.25, 'triangle', 0.12, 0.2);
  scheduleSound(() => tone(659.25, 'triangle', 0.12, 0.2), 100);
  scheduleSound(() => tone(783.99, 'triangle', 0.25, 0.25), 200);
}

export function soundLoseRound() {
  tone(300, 'sawtooth', 0.2, 0.15);
  scheduleSound(() => tone(220, 'sawtooth', 0.3, 0.2), 150);
}

export function soundMatchWin() {
  tone(523, 'triangle', 0.15, 0.25);
  scheduleSound(() => tone(659, 'triangle', 0.15, 0.25), 120);
  scheduleSound(() => tone(784, 'triangle', 0.15, 0.25), 240);
  scheduleSound(() => tone(1047, 'triangle', 0.4, 0.3), 360);
}

export function soundButton() {
  tone(500, 'sine', 0.04, 0.08);
}
