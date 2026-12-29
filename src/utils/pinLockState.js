const SETTINGS_KEY = 'settings_pin_unlocked';
const ANALYTICS_KEY = 'analytics_pin_unlocked';

// In-memory only: intentionally resets to locked on every page refresh or reopen.
let settingsUnlocked = false;
let analyticsUnlocked = false;

// Clear any legacy sessionStorage unlock flags on initial module load.
try {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    window.sessionStorage.removeItem(SETTINGS_KEY);
    window.sessionStorage.removeItem(ANALYTICS_KEY);
  }
} catch {
  // Ignore storage access errors
}

function notify(eventName) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(eventName));
  }
}

export function getSettingsUnlocked() {
  return settingsUnlocked;
}

export function setSettingsUnlocked(unlocked) {
  settingsUnlocked = Boolean(unlocked);
  notify('settings-lock-changed');
}

export function getAnalyticsUnlocked() {
  return analyticsUnlocked;
}

export function setAnalyticsUnlocked(unlocked) {
  analyticsUnlocked = Boolean(unlocked);
  notify('analytics-lock-changed');
}

export function resetAllPinLocks() {
  settingsUnlocked = false;
  analyticsUnlocked = false;
  notify('settings-lock-changed');
  notify('analytics-lock-changed');
}
