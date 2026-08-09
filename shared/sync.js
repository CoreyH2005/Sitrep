/* ================================
   SITREP — Personal Command Suite
   Cross-device sync (Firebase Realtime Database)

   Every Store.set() push-writes to Firebase in the background.
   A background poll pulls remote changes down and calls your
   onUpdate callback so the screen can re-render with fresh data
   from the other device.

   This does NOT change how Store.get()/Store.set() are called
   anywhere else in the app — it just makes them reach further.
   ================================ */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA9mmyaqyKBSItLMaRWy1Hs6koyZPsWlnY",
  authDomain: "sitrep-sync.firebaseapp.com",
  databaseURL: "https://sitrep-sync-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "sitrep-sync",
};

const SYNC_BASE = FIREBASE_CONFIG.databaseURL + '/sitrep';
const SYNC_KEY_PREFIX = 'gm_'; // must match the prefix Store uses in localStorage

let _syncEnabled = true;
let _idToken = null;
let _uid = null;
let _expiresAt = 0;
let _authDisabled = false;
let _authInFlight = null;
let _lastPullOk = false;

// Deliberately NOT gm_-prefixed: seedCloudIfEmpty() uploads every gm_ key,
// which would publish this device's refresh token into the database.
const AUTH_STORE_KEY = 'sitrep_auth';

function _readStoredAuth() {
  try { return JSON.parse(localStorage.getItem(AUTH_STORE_KEY)) || {}; }
  catch (e) { return {}; }
}

function _writeStoredAuth(refreshToken, uid) {
  try { localStorage.setItem(AUTH_STORE_KEY, JSON.stringify({ refreshToken, uid })); }
  catch (e) {}
}

async function _authPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = (json && json.error && json.error.message) || ('HTTP ' + res.status);
    const err = new Error(msg);
    // A console setting, not a transient failure — stop retrying it.
    err.fatal = /OPERATION_NOT_ALLOWED|ADMIN_ONLY_OPERATION|CONFIGURATION_NOT_FOUND/.test(msg);
    throw err;
  }
  return json;
}

// Resolves to an ID token, or null when auth is unavailable. Reuses the stored
// refresh token so this device keeps ONE uid across reloads: accounts:signUp
// creates a new anonymous user on every call, which makes a uid allowlist
// impossible to maintain. Also renews the token, which otherwise expires after
// an hour and starts failing as soon as the rules require auth.
async function ensureAuth() {
  if (_authDisabled) return null;
  if (_idToken && Date.now() < _expiresAt) return _idToken;
  if (_authInFlight) return _authInFlight;

  _authInFlight = (async () => {
    const stored = _readStoredAuth();
    const signUp = () => _authPost(
      `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE_CONFIG.apiKey}`,
      { returnSecureToken: true }
    );

    try {
      let data;
      if (stored.refreshToken) {
        // A stored refresh token can be revoked or stale; taking a new
        // identity beats never syncing again.
        try {
          data = await _authPost(
            `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_CONFIG.apiKey}`,
            { grant_type: 'refresh_token', refresh_token: stored.refreshToken }
          );
        } catch (e) {
          data = await signUp();
        }
      } else {
        data = await signUp();
      }

      _idToken = data.idToken || data.id_token;
      _uid = data.localId || data.user_id || stored.uid || null;
      // Renewed a minute early so a token cannot expire mid-request.
      const ttl = Number(data.expiresIn || data.expires_in || 3600);
      _expiresAt = Date.now() + (ttl - 60) * 1000;
      _writeStoredAuth(data.refreshToken || data.refresh_token, _uid);
      console.log('[sync] authenticated, uid:', _uid);
      return _idToken;
    } catch (e) {
      if (e && e.fatal) _authDisabled = true;
      console.warn('[sync] auth failed, continuing unauthenticated:', e);
      return null;
    } finally {
      _authInFlight = null;
    }
  })();

  return _authInFlight;
}

function authedUrl(suffix) {
  const base = `${SYNC_BASE}${suffix}`;
  return _idToken ? `${base}${base.includes('?') ? '&' : '?'}auth=${encodeURIComponent(_idToken)}` : base;
}

function getSyncDeviceId() {
  return _uid || _readStoredAuth().uid || null;
}

// ---- push: wrap Store.set so every local write also goes to the cloud ----
if (typeof Store !== 'undefined' && !Store._syncWrapped) {
  const _originalSet = Store.set.bind(Store);
  Store.set = function (key, value) {
    _originalSet(key, value);
    if (!_syncEnabled) return;
    ensureAuth().then(() => {
      fetch(authedUrl('/' + encodeURIComponent(key) + '.json'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      }).catch(e => console.warn('[sync] push failed for', key, e));
    });
  };
  Store._syncWrapped = true;
}

// ---- pull: fetch the whole remote blob, merge into localStorage ----
async function pullAllFromCloud() {
  try {
    await ensureAuth();
    const res = await fetch(authedUrl('.json'));
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    _lastPullOk = true;
    if (!data) return false;

    let changed = false;
    for (const key in data) {
      const remoteRaw = JSON.stringify(data[key]);
      const localRaw = localStorage.getItem(SYNC_KEY_PREFIX + key);
      if (remoteRaw !== localRaw) {
        localStorage.setItem(SYNC_KEY_PREFIX + key, remoteRaw);
        changed = true;
      }
    }
    return changed;
  } catch (e) {
    _lastPullOk = false;
    console.warn('[sync] pull failed:', e);
    return false;
  }
}

// ---- seed: on first-ever run, push whatever's already local up to the cloud ----
async function seedCloudIfEmpty() {
  try {
    await ensureAuth();
    const res = await fetch(authedUrl('.json?shallow=true'));
    const data = await res.json();
    if (data) return; // cloud already has data, don't overwrite it
    // push every local gm_ key up
    for (let i = 0; i < localStorage.length; i++) {
      const fullKey = localStorage.key(i);
      if (!fullKey.startsWith(SYNC_KEY_PREFIX)) continue;
      const key = fullKey.slice(SYNC_KEY_PREFIX.length);
      const value = JSON.parse(localStorage.getItem(fullKey));
      await fetch(authedUrl('/' + encodeURIComponent(key) + '.json'), {
        method: 'PUT',
        body: JSON.stringify(value),
      });
    }
  } catch (e) {
    console.warn('[sync] seed failed:', e);
  }
}

// ---- shared milestone dates (aosbDate / sandhurstDate) ----
// These two keys are the single source of truth shared with Daily
// Tracker — date-only ISO strings ("2027-09-07"). SITREP appends its
// own display time when rendering. If they're missing from the cloud
// entirely (fresh setup), seed from CONFIG.milestones' defaults.
function applySyncedMilestones() {
  const aosb = Store.get('aosbDate', null);
  const sandhurst = Store.get('sandhurstDate', null);
  if (aosb) {
    const m = CONFIG.milestones.find(m => m.label.includes('AOSB'));
    if (m) m.date = aosb + 'T08:00:00';
  }
  if (sandhurst) {
    const m = CONFIG.milestones.find(m => m.label.includes('SANDHURST'));
    if (m) m.date = sandhurst + 'T08:00:00';
  }
}

async function seedMilestonesIfMissing() {
  if (!_lastPullOk) return;
  if (Store.get('aosbDate', null) === null) {
    const m = CONFIG.milestones.find(m => m.label.includes('AOSB'));
    if (m) Store.set('aosbDate', m.date.slice(0, 10));
  }
  if (Store.get('sandhurstDate', null) === null) {
    const m = CONFIG.milestones.find(m => m.label.includes('SANDHURST'));
    if (m) Store.set('sandhurstDate', m.date.slice(0, 10));
  }
}

// ---- public entry point ----
// Call once per page after all render functions exist. onUpdate is
// called whenever a pull detects a remote change, so you can
// re-render whatever's currently on screen.
async function startSync(onUpdate, intervalMs) {
  intervalMs = intervalMs || 15000;

  await ensureAuth();
  await seedCloudIfEmpty();

  const firstPullChanged = await pullAllFromCloud();
  applySyncedMilestones();
  await seedMilestonesIfMissing(); // only pushes if still absent after the pull
  if (firstPullChanged && onUpdate) onUpdate();

  setInterval(async () => {
    const changed = await pullAllFromCloud();
    if (changed) {
      applySyncedMilestones();
      if (onUpdate) onUpdate();
    }
  }, intervalMs);

  // also sync right before the tab closes / loses focus, best-effort
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      pullAllFromCloud().then(changed => {
        if (changed) {
          applySyncedMilestones();
          if (onUpdate) onUpdate();
        }
      });
    }
  });
}
