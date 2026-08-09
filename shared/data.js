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

  // --- Combine accounts (Topstep) ----------------------------------
  // No public API exists for Topstep, so DD remaining / distance to
  // target are entered manually per account and saved to localStorage.
  account: {
    accountSize: 25500,   // per-account balance
    ddLimit: 1500,        // trailing max drawdown per account
    profitTarget: 1500,   // profit target to pass the combine
    numAccounts: 7,        // number of combine accounts currently running
    scaleGoal: 5,          // number of accounts you're aiming to pass/fund
  },

  // --- Trading sessions (times are LOCAL to Europe/London) --------
  sessions: [
    { label: "ASIA",   startHour: 0,  endHour: 9 },
    { label: "LONDON", startHour: 8,  endHour: 16 },
    { label: "NY AM",  startHour: 14, endHour: 18 }, // 14:30–18:00 UK ≈ 9:30–13:00 ET
  ],

  // --- Habit tracker (Ops screen) ----------------------------------
  habits: [
    "Journal trade",
    "Gym",
    "AOSB prep",
    "Deep work block",
    "No junk food",
  ],

  // --- Fitness / running goals (Ops screen) -------------------------
  fitness: {
    weeklyGoal: 4,      // workout sessions per week
  },
  running: {
    weeklyGoalKm: 20,   // km per week
  },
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
