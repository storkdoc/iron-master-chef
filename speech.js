/** Text-to-speech narration and hands-free voice commands. */

export function ttsSupported() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function recognitionSupported() {
  return typeof window !== "undefined" && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function speak(text, { rate = 1, enabled = true } = {}) {
  if (!enabled || !ttsSupported() || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = Math.min(1.6, Math.max(0.6, Number(rate) || 1));
  utterance.pitch = 1;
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
