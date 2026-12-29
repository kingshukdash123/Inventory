import { useState, useEffect, useRef } from 'react';
import { 
  Settings, 
  Save, 
  ShieldAlert, 
  Loader2, 
  User, 
  LogOut, 
  KeyRound, 
  ShieldCheck, 
  Check,
  Lock,
  AlertCircle
} from 'lucide-react';
import { useDialog } from '../context/DialogContext';
import { useAuth } from '../context/AuthContext';
import { 
  fetchSellerDetailsFromFirestore, 
  saveSellerDetailsToFirestore,
  fetchSecuritySettings,
  saveSecurityPin,
  verifySecurityPin,
  fetchAnalyticsSecuritySettings,
  saveAnalyticsSecurityPin,
  verifyAnalyticsPin
} from '../services/settingsService';
import { recordSystemActivity } from '../services/systemAuditService';
import {
  getSettingsUnlocked,
  setSettingsUnlocked,
  resetAllPinLocks
} from '../utils/pinLockState';

export default function SettingsPage() {
  // Settings PIN Gate: require security PIN to enter Settings tab (resets on every refresh/reopen)
  const [isUnlocked, setIsUnlocked] = useState(() => getSettingsUnlocked());
  const [gatePin, setGatePin] = useState('');
  const [gateError, setGateError] = useState('');
  const [isGateVerifying, setIsGateVerifying] = useState(false);
  const [isGateShaking, setIsGateShaking] = useState(false);
  const [isGateFocused, setIsGateFocused] = useState(false);
  const gatePinInputRef = useRef(null);

  // Form states
  const [storeName, setStoreName] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [dlNo, setDlNo] = useState('');
  const [contact, setContact] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isFetching, setIsFetching] = useState(false);

  // Security PIN states
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isPinSaving, setIsPinSaving] = useState(false);
  const [hasCustomPin, setHasCustomPin] = useState(false);

  // Analytics PIN states (strictly separate from Settings PIN)
  const [currentAnalyticsPin, setCurrentAnalyticsPin] = useState('');
  const [newAnalyticsPin, setNewAnalyticsPin] = useState('');
  const [confirmAnalyticsPin, setConfirmAnalyticsPin] = useState('');
  const [isAnalyticsPinSaving, setIsAnalyticsPinSaving] = useState(false);
  const [hasCustomAnalyticsPin, setHasCustomAnalyticsPin] = useState(false);

  const { triggerAlert, triggerConfirm } = useDialog();
  const { currentUser, logout } = useAuth();

  useEffect(() => {
    const syncLockState = () => {
      setIsUnlocked(getSettingsUnlocked());
    };
    window.addEventListener('settings-lock-changed', syncLockState);
    return () => window.removeEventListener('settings-lock-changed', syncLockState);
  }, []);

  // Focus gate input when locked
  useEffect(() => {
    if (!isUnlocked) {
      const timer = setTimeout(() => {
        gatePinInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isUnlocked]);

  const handleUnlockSettings = async (e) => {
    if (e) e.preventDefault();
    if (!gatePin || gatePin.length < 4) {
      setGateError('Please enter at least 4 digits');
      setIsGateShaking(true);
      setTimeout(() => setIsGateShaking(false), 400);
      gatePinInputRef.current?.focus();
      return;
    }

    try {
      setIsGateVerifying(true);
      setGateError('');
      const isValid = await verifySecurityPin(gatePin);
      if (isValid) {
        setSettingsUnlocked(true);
        setIsUnlocked(true);
        setGatePin('');
      } else {
        setGateError('Incorrect PIN. Please try again.');
        setIsGateShaking(true);
        setTimeout(() => setIsGateShaking(false), 400);
        setGatePin('');
        gatePinInputRef.current?.focus();
      }
    } catch (err) {
      console.error('Error verifying gate PIN:', err);
      setGateError('Verification error. Check connection.');
    } finally {
      setIsGateVerifying(false);
    }
  };

  const handleLockSettings = () => {
    setSettingsUnlocked(false);
    setIsUnlocked(false);
    setGatePin('');
    setGateError('');
  };

  const handleLogoutFromSettings = async () => {
    const confirmed = await triggerConfirm('Sign Out', 'Are you sure you want to log out?', 'warning', 'Sign Out');
    if (confirmed) {
      resetAllPinLocks();
      logout();
    }
  };



  useEffect(() => {
    async function loadSettings() {
      try {
        setIsFetching(true);
        // 1. Try fetching from Firestore
        const details = await fetchSellerDetailsFromFirestore();
        if (details) {
          setStoreName(details.name || '');
          setAddress(details.address || '');
          setGstin(details.gstin || '');
          setDlNo(details.dlNo || '');
          setContact(details.contact || '');
          // Keep localStorage in sync
          localStorage.setItem('seller_details', JSON.stringify(details.toJson()));
        } else {
          // 2. Fallback to localStorage
          const stored = localStorage.getItem('seller_details');
          if (stored) {
            const parsed = JSON.parse(stored);
            setStoreName(parsed.name || '');
            setAddress(parsed.address || '');
            setGstin(parsed.gstin || '');
            setDlNo(parsed.dlNo || '');
            setContact(parsed.contact || '');
          } else {
            setStoreName('');
            setAddress('');
            setGstin('');
            setDlNo('');
            setContact('');
          }
        }

        // 3. Fetch security PIN config
        const [sec, analyticsSec] = await Promise.all([
          fetchSecuritySettings(),
          fetchAnalyticsSecuritySettings()
        ]);
        if (sec) {
          setHasCustomPin(Boolean(sec.hasCustomPin));
        }
        if (analyticsSec) {
          setHasCustomAnalyticsPin(Boolean(analyticsSec.hasCustomPin));
        }
      } catch (err) {
        console.error('Error fetching settings:', err);
      } finally {
        setIsFetching(false);
      }
    }
    loadSettings();
  }, []);

  const handleUpdatePin = async (e) => {
    e.preventDefault();

    if (!currentPin || currentPin.length < 4) {
      triggerAlert('Current PIN Required', 'Please enter your previous/current Security PIN.', 'warning');
      return;
    }

    if (!newPin || newPin.length < 4) {
      triggerAlert('Invalid New PIN', 'New Security PIN must be at least 4 digits.', 'warning');
      return;
    }

    if (newPin !== confirmPin) {
      triggerAlert('PIN Mismatch', 'The New PIN and Confirm New PIN do not match. Please re-enter.', 'warning');
      return;
    }

    try {
      setIsPinSaving(true);

      // 1. Verify previous PIN first
      const isPreviousValid = await verifySecurityPin(currentPin);
      if (!isPreviousValid) {
        triggerAlert('Incorrect Previous PIN', 'The previous Security PIN you entered is incorrect. Please try again.', 'danger');
        return;
      }

      // 2. Save new PIN
      await saveSecurityPin(newPin);
      setHasCustomPin(true);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      await recordSystemActivity({
        actionType: 'SECURITY_PIN_CHANGE',
        targetCollection: 'settings',
        targetDocId: 'security_config',
        reason: 'User verified previous PIN and updated administrative security PIN'
      }).catch(err => console.warn('Activity logging warning:', err));

      triggerAlert(
        'PIN Updated',
        'Security PIN updated successfully! The new PIN is now active across all operations.',
        'success'
      );
    } catch (err) {
      console.error('Failed to update PIN:', err);
      triggerAlert('Error Updating PIN', err.message || 'Failed to update PIN. Check connection.', 'danger');
    } finally {
      setIsPinSaving(false);
    }
  };

  const handleUpdateAnalyticsPin = async (e) => {
    e.preventDefault();

    if (!currentAnalyticsPin || currentAnalyticsPin.length < 4) {
      triggerAlert('Current Analytics PIN Required', 'Please enter your previous/current Analytics PIN.', 'warning');
      return;
    }

    if (!newAnalyticsPin || newAnalyticsPin.length < 4) {
      triggerAlert('Invalid New PIN', 'New Analytics PIN must be at least 4 digits.', 'warning');
      return;
    }

    if (newAnalyticsPin !== confirmAnalyticsPin) {
      triggerAlert('PIN Mismatch', 'The New Analytics PIN and Confirm PIN do not match.', 'warning');
      return;
    }

    try {
      setIsAnalyticsPinSaving(true);

      const isPreviousValid = await verifyAnalyticsPin(currentAnalyticsPin);
      if (!isPreviousValid) {
        triggerAlert('Incorrect Previous PIN', 'The previous Analytics PIN you entered is incorrect. Please try again.', 'danger');
        return;
      }

      const matchesSettingsPin = await verifySecurityPin(newAnalyticsPin);
      if (matchesSettingsPin) {
        triggerAlert('Must Be Different', 'Analytics PIN must be different from your Settings Security PIN.', 'warning');
        return;
      }

      await saveAnalyticsSecurityPin(newAnalyticsPin);
      setHasCustomAnalyticsPin(true);
      setCurrentAnalyticsPin('');
      setNewAnalyticsPin('');
      setConfirmAnalyticsPin('');
      await recordSystemActivity({
        actionType: 'ANALYTICS_PIN_CHANGE',
        targetCollection: 'settings',
        targetDocId: 'analytics_security_settings',
        reason: 'Updated separate Analytics PIN'
      }).catch(err => console.warn('Activity logging warning:', err));

      triggerAlert(
        'Analytics PIN Updated',
        'Analytics PIN updated successfully! Use this new PIN to expand and access Analytics.',
        'success'
      );
    } catch (err) {
      console.error('Failed to update Analytics PIN:', err);
      triggerAlert('Error Updating PIN', err.message || 'Failed to update Analytics PIN. Check connection.', 'danger');
    } finally {
      setIsAnalyticsPinSaving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const sellerDetails = {
        name: (storeName || '').toUpperCase().trim(),
        address: (address || '').trim(),
        gstin: (gstin || '').toUpperCase().trim(),
        dlNo: (dlNo || '').toUpperCase().trim(),
        contact: (contact || '').trim()
      };

      // 1. Save to Firestore
      await saveSellerDetailsToFirestore(sellerDetails);

      // 2. Save to localStorage for instant local backup
      localStorage.setItem('seller_details', JSON.stringify(sellerDetails));
      
      triggerAlert(
        'Settings Saved',
        'Store details updated successfully! These details will now appear on all new invoices.',
        'success'
      );
    } catch (err) {
      console.error('Failed to save settings to Firestore:', err);
      triggerAlert(
        'Error Saving',
        'Failed to save settings. Please check your network connection.',
        'danger'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!isUnlocked) {
    const slotCount = gatePin.length > 4 ? 6 : 4;
    const slots = Array.from({ length: slotCount });

    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <div 
          className={`bg-zinc-950 border border-zinc-800/90 w-full max-w-[360px] rounded-3xl p-6 sm:p-7 shadow-2xl relative transition-transform ${
            isGateShaking ? 'animate-shake' : ''
          }`}
        >
          {/* Header Icon & Title */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="h-12 w-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-200 mb-3.5 shadow-sm">
              <Lock className="h-5 w-5 text-zinc-300" />
            </div>
            <h3 className="text-base font-bold text-zinc-100 tracking-tight">
              Settings Protected
            </h3>
            <p className="text-xs text-zinc-400 mt-1 max-w-[280px] leading-relaxed">
              Enter your Security PIN to access store settings and administrative configuration.
            </p>
          </div>

          <form onSubmit={handleUnlockSettings} className="space-y-4">
            <div className="relative">
              {/* Visual Slots */}
              <div 
                className="flex justify-center items-center gap-2.5 cursor-pointer py-1"
                onClick={() => gatePinInputRef.current?.focus()}
              >
                {slots.map((_, idx) => {
                  const isFilled = gatePin.length > idx;
                  const isCurrent = gatePin.length === idx && isGateFocused;

                  return (
                    <div
                      key={idx}
                      className={`w-11 h-13 rounded-xl flex items-center justify-center font-mono text-xl transition-all duration-150 border ${
                        isCurrent
                          ? 'border-zinc-400 bg-zinc-900 ring-2 ring-zinc-500/20 shadow-md scale-105'
                          : isFilled
                            ? 'border-zinc-750 bg-zinc-900 text-zinc-100'
                            : 'border-zinc-800/80 bg-zinc-950/60 text-zinc-700'
                      }`}
                    >
                      {isFilled ? (
                        <span className="w-2.5 h-2.5 rounded-full bg-zinc-100 shadow-sm" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-zinc-800" />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Hidden Input Layer */}
              <input
                ref={gatePinInputRef}
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={gatePin}
                onChange={(e) => {
                  setGatePin(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (gateError) setGateError('');
                }}
                onFocus={() => setIsGateFocused(true)}
                onBlur={() => setIsGateFocused(false)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                autoComplete="off"
              />
            </div>

            {/* Error Message */}
            {gateError && (
              <div className="flex items-center justify-center gap-1.5 text-rose-400 text-xs bg-rose-500/10 border border-rose-500/20 py-2 px-3 rounded-xl">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{gateError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isGateVerifying || gatePin.length < 4}
              className="w-full py-2.5 rounded-xl text-xs font-bold bg-zinc-100 hover:bg-white text-zinc-950 transition-all shadow-sm active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer mt-2"
            >
              {isGateVerifying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-950" />
                  <span>Checking...</span>
                </>
              ) : (
                <span>Unlock Settings</span>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-zinc-100 tracking-tight flex items-center gap-2">
            <Settings className="h-5 w-5 text-zinc-400" />
            System Settings
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Configure business details, pharmaceutical profile, tax settings, and security.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLockSettings}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-400 hover:text-zinc-200 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 transition-colors cursor-pointer"
          title="Lock Settings"
        >
          <Lock className="h-3.5 w-3.5" />
          <span>Lock</span>
        </button>
      </div>

      {isFetching ? (
        <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="h-8 w-8 text-zinc-500 animate-spin" />
          <span className="text-xs text-zinc-450 font-mono">Fetching store profile...</span>
        </div>
      ) : (
        <form onSubmit={handleSave} className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-6 space-y-6 shadow-xl">
          <div className="flex items-center gap-3 border-b border-zinc-800 pb-4">
            <div className="h-9 w-9 rounded-lg bg-zinc-850 border border-zinc-700/60 flex items-center justify-center text-zinc-200">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-zinc-100">Store Profile (Distributor Details)</h4>
              <p className="text-[11px] text-zinc-500">All fields are optional. Any field left empty will not appear on printed bills.</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Store / Business Name <span className="text-[10px] lowercase text-zinc-500 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="E.G. YOUR PHARMACY NAME"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none uppercase font-semibold"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Store Address <span className="text-[10px] lowercase text-zinc-500 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="E.G. 12, BROAD STREET, CITY, STATE - PINCODE"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Contact Number <span className="text-[10px] lowercase text-zinc-500 font-normal">(optional)</span>
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="E.G. +91 99999 99999"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                  Tax ID / GSTIN <span className="text-[10px] lowercase text-zinc-500 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value)}
                  placeholder="E.G. 19AABCA1234F1Z0"
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                  DL No. (Drug License) <span className="text-[10px] lowercase text-zinc-500 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={dlNo}
                  onChange={(e) => setDlNo(e.target.value)}
                  placeholder="E.G. 20B/1234, 21B/1234"
                  className="w-full bg-zinc-950 border border-zinc-800 focus:border-zinc-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono uppercase"
                />
              </div>
            </div>
          </div>

          {/* Info Box */}
          <div className="p-3 bg-zinc-950 border border-zinc-800/80 rounded-lg text-[11px] text-zinc-500 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-zinc-650 shrink-0 mt-0.5" />
            <span>
              Fill in only the details you wish to display. Any blank fields will automatically be hidden from printed selling bills.
            </span>
          </div>

          {/* Submit */}
          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-bold px-5 py-2.5 rounded-lg shadow-sm transition-all active:scale-95 disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin text-zinc-950" />
              ) : (
                <Save className="h-4 w-4 text-zinc-950" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Security PIN Protection Section */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-zinc-100 flex items-center gap-2">
                <span>Security PIN Protection</span>
                {hasCustomPin ? (
                  <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-mono">
                    Custom PIN Active
                  </span>
                ) : (
                  <span className="text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-2 py-0.5 rounded font-mono">
                    Default PIN (1234)
                  </span>
                )}
              </h4>
              <p className="text-[11px] text-zinc-500">
                Required to publish bills to inventory, edit published financial figures, and delete invoices.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleUpdatePin} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Previous / Current PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono tracking-widest"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                New Security PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono tracking-widest"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Confirm New PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-amber-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono tracking-widest"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-zinc-500 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />
              PIN is salted and hashed securely before storing.
            </span>
            <button
              type="submit"
              disabled={isPinSaving || !currentPin || currentPin.length < 4 || !newPin || newPin.length < 4}
              className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-750 text-zinc-200 text-xs font-semibold px-4 py-2 rounded-lg border border-zinc-700 transition-all disabled:opacity-40 cursor-pointer"
            >
              {isPinSaving ? (
                <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
              ) : (
                <Check className="h-4 w-4 text-emerald-400" />
              )}
              <span>{isPinSaving ? 'Updating PIN...' : 'Update Security PIN'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Analytics PIN Protection Section (Separate Password) */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-zinc-100 flex flex-wrap items-center gap-2">
                <span>Analytics PIN Protection</span>
                {hasCustomAnalyticsPin ? (
                  <span className="text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded font-mono">
                    Custom PIN Active
                  </span>
                ) : (
                  <span className="text-[10px] bg-zinc-800 text-zinc-400 border border-zinc-700 px-2 py-0.5 rounded font-mono">
                    Default PIN (5678)
                  </span>
                )}
              </h4>
              <p className="text-[11px] text-zinc-500">
                Separate PIN required to expand and view the Analytics section. Must be different from the Settings PIN.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleUpdateAnalyticsPin} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Previous / Current PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={currentAnalyticsPin}
                onChange={(e) => setCurrentAnalyticsPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono tracking-widest"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                New Analytics PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={newAnalyticsPin}
                onChange={(e) => setNewAnalyticsPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono tracking-widest"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase text-zinc-400 mb-1">
                Confirm New PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={confirmAnalyticsPin}
                onChange={(e) => setConfirmAnalyticsPin(e.target.value.replace(/\D/g, ''))}
                placeholder="••••"
                className="w-full bg-zinc-950 border border-zinc-800 focus:border-cyan-500 rounded-lg px-3 py-2 text-xs text-zinc-200 outline-none font-mono tracking-widest"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-zinc-500 flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-400" />
              Stored separately with its own salt and SHA-256 hash.
            </span>
            <button
              type="submit"
              disabled={isAnalyticsPinSaving || !currentAnalyticsPin || currentAnalyticsPin.length < 4 || !newAnalyticsPin || newAnalyticsPin.length < 4}
              className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold px-4 py-2 rounded-lg border border-zinc-700 transition-all disabled:opacity-40 cursor-pointer"
            >
              {isAnalyticsPinSaving ? (
                <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
              ) : (
                <Check className="h-4 w-4 text-cyan-400" />
              )}
              <span>{isAnalyticsPinSaving ? 'Updating PIN...' : 'Update Analytics PIN'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Account Section */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-zinc-850 border border-zinc-700/60 flex items-center justify-center text-zinc-200">
              <User className="h-5 w-5 text-emerald-400" />
            </div>
            <div>
              <div className="text-xs font-semibold text-zinc-100 font-mono">
                {currentUser?.email || 'Admin'}
              </div>
              <div className="text-[11px] text-zinc-500">
                Logged In (Firebase)
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogoutFromSettings}
            className="flex items-center gap-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-medium px-3.5 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}


