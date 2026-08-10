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
  recognition.interimResults = false;
  recognition.lang = 'en-GB';

  let armed = false;
  let armTimeout = null;
  let manuallyStopped = false;
  let conversationHistory = [];
  const AI_MODEL = 'claude-sonnet-4-6';
  const AI_KEY_STORAGE = 'sitrep_claude_key';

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

  function getApiKey(forcePrompt) {
    let key = localStorage.getItem(AI_KEY_STORAGE);
    if (!key || forcePrompt) {
      const entered = prompt(
        (key ? 'Update' : 'Enter') + ' your Anthropic API key so Jarvis can hold a real conversation.\n' +
        'It is stored only in this browser (localStorage) — never sent anywhere except directly to Anthropic\'s API.\n' +
        'Leave blank to cancel.'
      );
      if (entered && entered.trim()) {
        key = entered.trim();
        localStorage.setItem(AI_KEY_STORAGE, key);
      } else if (!key) {
        return null;
      }
    }
    return key;
  }

  // Re-arm the mic for a follow-up reply without needing the wake word
  // again, so a back-and-forth conversation feels natural.
  function rearmForFollowUp(ms) {
    armed = true;
    setState('armed');
    clearTimeout(armTimeout);
    armTimeout = setTimeout(() => { armed = false; setState('idle'); }, ms || 8000);
  }

  async function askAI(text) {
    if (!text || text.length < 2) {
      // Nothing usable to send — don't waste an API call or trip a 400.
      speak("Didn't catch that, try again.");
      setState('idle');
      return;
    }

    const key = getApiKey(false);
    if (!key) {
      speak("I need an API key before I can hold a proper conversation. Click set A I key to add one.");
      setState('idle');
      return;
    }

    setState('processing');
    conversationHistory.push({ role: 'user', content: text });
    if (conversationHistory.length > 20) conversationHistory = conversationHistory.slice(-20);

    const contextBlock = (opts.getContext ? opts.getContext() : '') || 'No live data supplied.';

    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: AI_MODEL,
          max_tokens: 300,
          system:
            "You are Jarvis, the voice assistant built into Corey's SITREP command console — a personal " +
            "trading, Sandhurst-prep and daily-ops HUD. You're speaking to Corey out loud, so replies are " +
            "converted to speech. Keep every reply SHORT: one to three plain spoken sentences, no lists, " +
            "no markdown, no asterisks, no headers — just natural spoken English. Be direct, calm and " +
            "useful, like a sharp aide, not chatty or gushing. You can see a snapshot of his live SITREP " +
            "data below — use it when relevant, and say if something isn't in view.\n\n" +
            "Live data:\n" + contextBlock,
          messages: conversationHistory
        })
      });

      if (!res.ok) {
        const errBody = await res.text();
        console.warn('Claude API error', res.status, errBody);
        if (res.status === 401 || res.status === 403) {
          localStorage.removeItem(AI_KEY_STORAGE);
          speak("That API key was rejected. Please set a new one.");
        } else if (res.status === 429) {
          speak("Rate limited for a moment there — try again shortly.");
        } else {
          speak("Sorry, I couldn't reach the AI just then.");
        }
        conversationHistory.pop(); // don't keep a failed turn in history
        setState('idle');
        return;
      }

      const data = await res.json();
      const reply = (data.content || [])
        .filter(b => b.type === 'text')
        .map(b => b.text)
        .join(' ')
        .trim() || "I didn't get anything back there.";

      conversationHistory.push({ role: 'assistant', content: reply });
      speak(reply);
      rearmForFollowUp(8000);
    } catch (e) {
      console.warn('AI request failed:', e);
      speak("Something went wrong reaching the AI — check your connection.");
      conversationHistory.pop();
      setState('idle');
    }
  }

  function processCommand(text) {
    setState('processing');
    const cmd = text.trim().toLowerCase();

    if (cmd.includes('clear conversation') || cmd.includes('forget our conversation') || cmd.includes('reset conversation')) {
      conversationHistory = [];
      speak("Conversation cleared.");
      setTimeout(() => setState('idle'), 500);
      return;
    }

    let handled = false;
    for (const key in commandHandlers) {
      if (cmd.includes(key)) {
        const response = commandHandlers[key](cmd, text.trim());
        speak(response);
        handled = true;
        break;
      }
    }
    if (handled) {
      setTimeout(() => setState('idle'), 500);
      return;
    }

    // No fixed command matched — hand it to the AI for real conversation.
    askAI(text.trim());
  }

  recognition.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (!result.isFinal) return;
    const transcript = result[0].transcript.trim().toLowerCase();

    if (armed) {
      // Ignore empty/near-empty results (stray noise) rather than consuming
      // the armed window and sending blank content to the AI — Claude's API
      // rejects empty messages outright, which was surfacing as "couldn't
      // reach the AI" errors.
      if (transcript.length < 2) return;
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
    // 'no-speech' and 'aborted' fire constantly in continuous mode — not real errors
    if (e.error !== 'no-speech' && e.error !== 'aborted') {
      console.warn('Speech recognition error:', e.error);
    }
  };

  recognition.onend = () => {
    if (manuallyStopped) return;
    // Small delay before restarting — an immediate synchronous restart can
    // create a tight crash loop with unstable audio devices (e.g. Bluetooth
    // headsets renegotiating), never giving the stream a chance to settle.
    setTimeout(() => {
      if (manuallyStopped) return;
      try { recognition.start(); } catch (e) { /* already running */ }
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
    stop: () => { manuallyStopped = true; recognition.stop(); },
    setApiKey: () => getApiKey(true),
    clearConversation: () => { conversationHistory = []; }
  };
}
