import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../config/firebase';
import { SellerDetails } from '../models/settingsModel';

const COLLECTION_NAME = 'settings';
const DOCUMENT_ID = 'store_profile';
const SECURITY_DOC_ID = 'security_settings';
const ANALYTICS_SECURITY_DOC_ID = 'analytics_security_settings';
const DEFAULT_PIN = '1234';
const DEFAULT_ANALYTICS_PIN = '5678';

/**
 * Hash a PIN using SHA-256 via Web Crypto API with a salt
 */
export async function hashPin(pin, saltSuffix = '_inv_salt_2026') {
  const clean = String(pin || '').trim();
  const salted = clean + saltSuffix;
  const encoder = new TextEncoder();
  const data = encoder.encode(salted);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Simple deterministic fallback hash if crypto.subtle unavailable
  let hash = 0;
  for (let i = 0; i < salted.length; i++) {
    hash = (hash << 5) - hash + salted.charCodeAt(i);
    hash |= 0;
  }
  return String(Math.abs(hash));
}

/**
 * Fetch seller details from Firestore
 */
export async function fetchSellerDetailsFromFirestore() {
  try {
    const docRef = doc(db, COLLECTION_NAME, DOCUMENT_ID);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return SellerDetails.fromJson(docSnap.data());
    }
    return null;
  } catch (error) {
    console.error('Error fetching seller details from Firestore:', error);
    return null;
  }
}

/**
 * Save seller details to Firestore
 */
export async function saveSellerDetailsToFirestore(details) {
  try {
    const docRef = doc(db, COLLECTION_NAME, DOCUMENT_ID);
    const sellerDetails = new SellerDetails({
      name: (details.name || '').toUpperCase().trim(),
      address: (details.address || '').trim(),
      gstin: (details.gstin || '').toUpperCase().trim(),
      dlNo: (details.dlNo || '').toUpperCase().trim(),
      contact: (details.contact || '').trim(),
      updatedAt: serverTimestamp()
    });

    await setDoc(docRef, sellerDetails.toJson());
    return sellerDetails;
  } catch (error) {
    console.error('Error saving seller details to Firestore:', error);
    throw error;
  }
}

/**
 * Fetch security settings (PIN hash & options)
 */
export async function fetchSecuritySettings() {
  try {
    const docRef = doc(db, COLLECTION_NAME, SECURITY_DOC_ID);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data();
    }
    return {
      hasCustomPin: false,
      requireOnPublish: true,
      requireOnDelete: true,
      requireOnEdit: true
    };
  } catch (error) {
    console.error('Error fetching security settings:', error);
    return { hasCustomPin: false };
  }
}

/**
 * Save / Update Security PIN (must differ from Analytics PIN)
 */
export async function saveSecurityPin(newPin) {
  try {
    const matchesAnalytics = await verifyAnalyticsPin(newPin);
    if (matchesAnalytics) {
      throw new Error('Settings PIN must be different from the Analytics PIN.');
    }

    const hashed = await hashPin(newPin);
    const docRef = doc(db, COLLECTION_NAME, SECURITY_DOC_ID);
    await setDoc(docRef, {
      pinHash: hashed,
      hasCustomPin: true,
      requireOnPublish: true,
      requireOnDelete: true,
      requireOnEdit: true,
      updatedAt: serverTimestamp()
    }, { merge: true });
    return true;
  } catch (error) {
    console.error('Error saving security PIN:', error);
    throw error;
  }
}

/**
 * Verify whether an entered PIN is valid
 */
export async function verifySecurityPin(enteredPin) {
  try {
    const hashedInput = await hashPin(enteredPin);
    const docRef = doc(db, COLLECTION_NAME, SECURITY_DOC_ID);
    const snap = await getDoc(docRef);

    if (snap.exists() && snap.data().pinHash) {
      return snap.data().pinHash === hashedInput;
    }

    // Default PIN fallback if not configured yet in Firestore
    const defaultHashed = await hashPin(DEFAULT_PIN);
    return hashedInput === defaultHashed;
  } catch (error) {
    console.error('Error verifying security PIN:', error);
    return false;
  }
}

/**
 * Fetch Analytics PIN settings (separate from Settings Security PIN)
 */
export async function fetchAnalyticsSecuritySettings() {
  try {
    const docRef = doc(db, COLLECTION_NAME, ANALYTICS_SECURITY_DOC_ID);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data();
    }
    return { hasCustomPin: false };
  } catch (error) {
    console.error('Error fetching analytics security settings:', error);
    return { hasCustomPin: false };
  }
}

/**
 * Save / Update Analytics PIN (strictly separate and must differ from Settings PIN)
 */
export async function saveAnalyticsSecurityPin(newPin) {
  try {
    const matchesSettings = await verifySecurityPin(newPin);
    if (matchesSettings) {
      throw new Error('Analytics PIN must be different from the Settings Security PIN.');
    }

    const hashed = await hashPin(newPin, '_inv_analytics_salt_2026');
    const docRef = doc(db, COLLECTION_NAME, ANALYTICS_SECURITY_DOC_ID);
    await setDoc(docRef, {
      pinHash: hashed,
      hasCustomPin: true,
      updatedAt: serverTimestamp()
    }, { merge: true });
    return true;
  } catch (error) {
    console.error('Error saving analytics PIN:', error);
    throw error;
  }
}

/**
 * Verify whether an entered Analytics PIN is valid
 */
export async function verifyAnalyticsPin(enteredPin) {
  try {
    const hashedInput = await hashPin(enteredPin, '_inv_analytics_salt_2026');
    const docRef = doc(db, COLLECTION_NAME, ANALYTICS_SECURITY_DOC_ID);
    const snap = await getDoc(docRef);

    if (snap.exists() && snap.data().pinHash) {
      return snap.data().pinHash === hashedInput;
    }

    // Default Analytics PIN fallback if not configured yet in Firestore
    const defaultHashed = await hashPin(DEFAULT_ANALYTICS_PIN, '_inv_analytics_salt_2026');
    return hashedInput === defaultHashed;
  } catch (error) {
    console.error('Error verifying analytics PIN:', error);
    return false;
  }
}
