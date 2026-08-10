/* ================================
   THE GLOBAL MONITOR — Command Suite
   Voice module — wake word "Jarvis"

   Usage: initVoice({ 'status report': () => 'some text', ... }, {
     onStateChange: (state) => { ... }  // 'idle' | 'armed' | 'processing'
   });

   Say "Jarvis" then a command, or say them together in one breath
   ("Jarvis, status report"). Matching is substring-based against the
   keys of the commands object you pass in, checked in the order
   given — put more specific phrases first.
   ================================ */

function initVoice(commandHandlers, opts) {
  opts = opts || {};
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

  if (!SpeechRecognition) {
    console.warn('Speech recognition not supported in this browser — voice control disabled.');
    if (opts.onUnsupported) opts.onUnsupported();
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.continuous = true;
  recognition.interimResults = true; // debug — was false, testing if finalization is the issue
  recognition.lang = 'en-GB';

  let armed = false;
  let armTimeout = null;
  let manuallyStopped = false;

  let voicesReady = speechSynthesis.getVoices().length > 0;
  if (!voicesReady) {
    speechSynthesis.onvoiceschanged = () => { voicesReady = true; };
  }

  function speak(text) {
    try {
      speechSynthesis.cancel(); // don't stack replies
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.02;
      utter.pitch = 0.92;

      const voices = speechSynthesis.getVoices();
      // Prefer higher-quality network/natural voices Chrome exposes,
      // in priority order, before falling back to whatever's local.
      const preferredNames = [
        'Google UK English Male',
        'Google UK English Female',
        'Microsoft Ryan Online (Natural)',
        'Microsoft Sonia Online (Natural)',
        'Microsoft George',
        'Microsoft Hazel',
        'Google US English',
      ];
      let chosen = null;
      for (const name of preferredNames) {
        chosen = voices.find(v => v.name === name);
        if (chosen) break;
      }
      if (!chosen) chosen = voices.find(v => v.lang === 'en-GB');
      if (!chosen) chosen = voices.find(v => v.lang && v.lang.startsWith('en'));
      if (chosen) utter.voice = chosen;

      speechSynthesis.speak(utter);
    } catch (e) { console.warn('TTS failed:', e); }
  }

  function setState(state) {
    if (opts.onStateChange) opts.onStateChange(state);
  }

  function processCommand(text) {
    setState('processing');
    const cmd = text.trim().toLowerCase();
    let handled = false;
    for (const key in commandHandlers) {
      if (cmd.includes(key)) {
        const response = commandHandlers[key](cmd, text.trim());
        speak(response);
        handled = true;
        break;
      }
    }
    if (!handled) {
      speak("Didn't catch a command in that.");
    }
    setTimeout(() => setState('idle'), 500);
  }

  recognition.onstart = () => console.log('[voice] recognition STARTED');
  recognition.onaudiostart = () => console.log('[voice] audio capture started');
  recognition.onsoundstart = () => console.log('[voice] sound detected');
  recognition.onspeechstart = () => console.log('[voice] speech detected');

  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    const transcript = result[0].transcript.trim().toLowerCase();
    console.log('[voice] heard (' + (result.isFinal ? 'FINAL' : 'interim') + '):', transcript); // debug
    if (!result.isFinal) return;

    if (armed) {
      clearTimeout(armTimeout);
      armed = false;
      processCommand(transcript);
      return;
    }

    if (transcript.includes('jarvis')) {
      const afterWake = transcript.split('jarvis').slice(1).join('jarvis').trim();
      if (afterWake.length > 2) {
        processCommand(afterWake);
      } else {
        armed = true;
        setState('armed');
        armTimeout = setTimeout(() => {
          armed = false;
          setState('idle');
        }, 6000);
      }
    }
  };

  recognition.onerror = (e) => {
    console.log('[voice] recognition error event:', e.error); // debug — remove once confirmed working
  };

  recognition.onend = () => {
    console.log('[voice] recognition ENDED (will auto-restart)'); // debug
    if (manuallyStopped) return;
    // Small delay before restarting — an immediate synchronous restart can
    // create a tight crash loop with unstable audio devices (e.g. Bluetooth
    // headsets renegotiating), never giving the stream a chance to settle.
    setTimeout(() => {
      if (manuallyStopped) return;
      try { recognition.start(); } catch (e) { console.log('[voice] restart failed:', e); }
    }, 300);
  };

  try {
    recognition.start();
    setState('idle');
  } catch (e) {
    console.warn('Could not start recognition:', e);
  }

  return {
    speak,
    stop: () => { manuallyStopped = true; recognition.stop(); }
  };
}
