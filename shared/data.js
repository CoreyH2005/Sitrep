/* ================================
   THE GLOBAL MONITOR — Command Suite
   Shared data layer

   EDIT THE CONFIG BLOCK BELOW to change dates, targets, and
   session times. Everything else pulls from localStorage so
   your entries persist between reloads on this PC.
   ================================ */

const CONFIG = {
  // --- SITREP milestones -----------------------------------------
  milestones: [
    { label: "AOSB BRIEFING",      date: "2026-10-12T08:00:00" },
    { label: "SANDHURST",          date: "2027-09-07T08:00:00" }, // intake if AOSB is passed
  ],

  // --- Trading sessions (times are LOCAL to Europe/London) --------
  sessions: [
    { label: "ASIA",   startHour: 0,  endHour: 9 },
    { label: "LONDON", startHour: 8,  endHour: 16 },
    { label: "NY AM",  startHour: 14, endHour: 18 }, // 14:30–18:00 UK ≈ 9:30–13:00 ET
  ],
};

// ---------------------------------------------------------------
// Local persistence — small wrapper so both screens read/write
// the same keys consistently.
// ---------------------------------------------------------------
const Store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem('gm_' + key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  },
  set(key, value) {
    localStorage.setItem('gm_' + key, JSON.stringify(value));
  }
};

// ---------------------------------------------------------------
// Countdown helper — returns {days, hours, mins} until a date
// ---------------------------------------------------------------
function countdownParts(targetIso) {
  const now = new Date();
  const target = new Date(targetIso);
  let diff = target - now;
  if (diff < 0) diff = 0;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  return { days, hours, mins };
}

// ---------------------------------------------------------------
// Current trading session (returns active session labels)
// ---------------------------------------------------------------
function activeSessions() {
  const hour = new Date().getHours() + new Date().getMinutes() / 60;
  return CONFIG.sessions.filter(s => {
    if (s.startHour < s.endHour) return hour >= s.startHour && hour < s.endHour;
    return hour >= s.startHour || hour < s.endHour; // wraps midnight
  }).map(s => s.label);
}
