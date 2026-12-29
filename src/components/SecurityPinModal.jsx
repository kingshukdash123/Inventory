import { useState, useRef, useEffect } from 'react';
import { Lock, Loader2, X, AlertCircle } from 'lucide-react';
import { verifySecurityPin } from '../services/settingsService';

export default function SecurityPinModal({
  isOpen,
  onClose,
  onSuccess,
  actionTitle = 'Security Authorization',
  actionDescription = 'Enter your 4-digit PIN to confirm this action.',
  requireReason = false,
  showReasonInput = true,
  reasonPlaceholder = 'State reason for this action (optional)...',
  verifyPinFn = verifySecurityPin
}) {
  const [pin, setPin] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const pinInputRef = useRef(null);

  // Sync state cleanly when modal opens
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setPin('');
      setReason('');
      setError('');
      setIsVerifying(false);
      setIsShaking(false);
    }
  }

  // Auto focus PIN input on open
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        pinInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePinChange = (e) => {
    const val = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPin(val);
    if (error) setError('');
  };

  const triggerShake = () => {
    setIsShaking(true);
    setTimeout(() => setIsShaking(false), 400);
  };

  const handleVerify = async (e) => {
    if (e) e.preventDefault();

    if (!pin || pin.length < 4) {
      setError('Please enter your 4-digit PIN');
      triggerShake();
      pinInputRef.current?.focus();
      return;
    }

    if (requireReason && !reason.trim()) {
      setError('Please provide a reason for this action');
      triggerShake();
      return;
    }

    try {
      setIsVerifying(true);
      setError('');

      const isValid = await verifyPinFn(pin);
      if (isValid) {
        onSuccess({ pin, reason: reason.trim() });
        onClose();
      } else {
        setError('Incorrect PIN. Please try again.');
        triggerShake();
        setPin('');
        pinInputRef.current?.focus();
      }
    } catch (err) {
      console.error('Error verifying PIN:', err);
      setError('Connection error. Could not verify PIN.');
      triggerShake();
    } finally {
      setIsVerifying(false);
    }
  };

  const slotCount = pin.length > 4 ? 6 : 4;
  const slots = Array.from({ length: slotCount });

  return (
    <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md select-none animate-fadeIn">
      <div 
        className={`bg-zinc-950 border border-zinc-800/90 w-full max-w-[360px] rounded-3xl p-6 shadow-2xl relative transition-transform ${
          isShaking ? 'animate-shake' : ''
        }`}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-full text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
          title="Close"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header Icon & Title */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="h-12 w-12 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-200 mb-3.5 shadow-sm">
            <Lock className="h-5 w-5 text-zinc-300" />
          </div>
          <h3 className="text-base font-bold text-zinc-100 tracking-tight">
            {actionTitle}
          </h3>
          <p className="text-xs text-zinc-400 mt-1 max-w-[280px] leading-relaxed">
            {actionDescription}
          </p>
        </div>

        {/* PIN Entry Area */}
        <form onSubmit={handleVerify} className="space-y-4">
          <div className="relative">
            {/* Visual Slots */}
            <div 
              className="flex justify-center items-center gap-2.5 cursor-pointer py-1"
              onClick={() => pinInputRef.current?.focus()}
            >
              {slots.map((_, idx) => {
                const isFilled = pin.length > idx;
                const isCurrent = pin.length === idx && isFocused;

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
              ref={pinInputRef}
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={pin}
              onChange={handlePinChange}
              onFocus={() => setIsFocused(true)}
              onBlur={() => setIsFocused(false)}
              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              autoComplete="off"
            />
          </div>

          {/* Reason Field (Optional by default) */}
          {showReasonInput && (
            <div className="space-y-1 pt-1">
              <label className="text-[11px] font-medium text-zinc-400 flex items-center justify-between">
                <span>Reason for Action</span>
                <span className="text-[10px] text-zinc-500 font-medium">
                  {requireReason ? (
                    <span className="text-amber-400 font-semibold">* Required</span>
                  ) : (
                    <span>(Optional)</span>
                  )}
                </span>
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (error) setError('');
                }}
                placeholder={reasonPlaceholder}
                className="w-full bg-zinc-900/90 border border-zinc-800 focus:border-zinc-500 rounded-xl px-3 py-2 text-xs text-zinc-200 outline-none transition-colors placeholder:text-zinc-600"
              />
            </div>
          )}

          {/* Clean Error Message */}
          {error && (
            <div className="flex items-center justify-center gap-1.5 text-rose-400 text-xs bg-rose-500/10 border border-rose-500/20 py-2 px-3 rounded-xl">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isVerifying}
              className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-zinc-800/80 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isVerifying || pin.length < 4 || (requireReason && !reason.trim())}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-zinc-100 hover:bg-white text-zinc-950 transition-all shadow-sm active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Checking...</span>
                </>
              ) : (
                <span>Confirm</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
