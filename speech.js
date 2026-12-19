/** Text-to-speech narration and hands-free voice commands. */

let cachedVoice = null;
let voicesReady = false;

export function ttsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function recognitionSupported() {
  return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

function scoreVoice(voice) {
  const name = `${voice.name || ""} ${voice.voiceURI || ""}`.toLowerCase();
  const lang = String(voice.lang || "").toLowerCase();
  let score = 0;
  if (lang.startsWith("en-us") || lang === "en_us") score += 8;
  else if (lang.startsWith("en-gb")) score += 6;
  else if (lang.startsWith("en")) score += 4;
  else return -100;
  if (/(natural|neural|premium|enhanced|studio|wavenet|siri)/.test(name)) score += 12;
  if (/(google|samantha|karen|daniel|moira|samantha|aaron|nicky|samantha|ava|allison|susan|tom|fred)/.test(name)) score += 6;
  if (voice.localService === false) score += 2;
  if (/(compact|eloquence|whisper|novelty|zarvox|trinoids|cellos)/.test(name)) score -= 10;
  if (voice.default) score += 1;
  return score;
}

export function pickBestVoice() {
  if (!ttsSupported()) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return cachedVoice;
  const ranked = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  cachedVoice = ranked[0] && scoreVoice(ranked[0]) > 0 ? ranked[0] : ranked.find((voice) => /^en/i.test(voice.lang)) || ranked[0];
  voicesReady = true;
  return cachedVoice;
}

export function warmVoices() {
  if (!ttsSupported()) return;
  pickBestVoice();
  if (!voicesReady) {
    window.speechSynthesis.addEventListener("voiceschanged", () => pickBestVoice(), { once: true });
  }
}

export function currentVoiceName() {
  return cachedVoice?.name || pickBestVoice()?.name || "Browser default";
}

export function speak(text, { rate = 1, enabled = true, pitch = 1 } = {}) {
  if (!enabled || !ttsSupported() || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(String(text));
  utterance.rate = Math.min(1.6, Math.max(0.6, Number(rate) || 1));
  utterance.pitch = pitch;
  const voice = pickBestVoice();
  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang || "en-US";
  } else {
    utterance.lang = "en-US";
  }
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

export function createVoiceController({ onCommand, onStatus }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    return {
      supported: false,
      start() {
        onStatus?.({ listening: false, message: "Voice control is not supported in this browser." });
      },
      stop() {},
    };
  }

  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = "en-US";

  let active = false;
  let restartTimer = null;

  function emit(listening, message, transcript = "") {
    onStatus?.({ listening, message, transcript });
  }

  function handleTranscript(transcript) {
    const text = transcript.toLowerCase().trim();
    if (!text) return;
    if (/\b(next|continue|done|forward)\b/.test(text)) onCommand?.("next");
    else if (/\b(back|previous|undo)\b/.test(text)) onCommand?.("back");
    else if (/\b(repeat|again|say that)\b/.test(text)) onCommand?.("repeat");
    else if (/\b(pause|hold)\b/.test(text)) onCommand?.("pause");
    else if (/\b(resume|unpause|continue timer)\b/.test(text)) onCommand?.("resume");
    else if (/\b(time|clock|how long)\b/.test(text)) onCommand?.("time");
    else if (/\b(plan|game plan)\b/.test(text)) onCommand?.("plan");
    else if (/\b(mise|mise en place)\b/.test(text)) onCommand?.("mise");
  }

  recognition.onstart = () => emit(true, "Listening for next, repeat, pause, resume, back, or time");
  recognition.onerror = (event) => {
    emit(false, event.error === "not-allowed" ? "Microphone permission is needed for voice control." : `Voice error: ${event.error}`);
  };
  recognition.onend = () => {
    if (active) {
      restartTimer = setTimeout(() => {
        try {
          recognition.start();
        } catch {
          emit(false, "Voice listening stopped. Tap Listen to try again.");
        }
      }, 250);
    } else {
      emit(false, "Voice control off");
    }
  };
  recognition.onresult = (event) => {
    let finalText = "";
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += piece;
      else interim += piece;
    }
    if (interim) emit(true, "Hearing…", interim);
    if (finalText) {
      emit(true, "Listening", finalText);
      handleTranscript(finalText);
    }
  };

  return {
    supported: true,
    start() {
      active = true;
      try {
        recognition.start();
      } catch {
        emit(true, "Already listening");
      }
    },
    stop() {
      active = false;
      clearTimeout(restartTimer);
      try {
        recognition.stop();
      } catch {
        /* ignore */
      }
      emit(false, "Voice control off");
    },
  };
}
