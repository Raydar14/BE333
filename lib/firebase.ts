import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// App Check intentionally not initialized. A prior build gated the init
// on an env var, but App Check enforcement in the Firebase console is
// off and we have no reCAPTCHA v3 site key registered under App Check
// → Apps, so any attempt to init just produced invalid tokens that
// Firebase Auth rejected with `firebase-app-check-token-is-invalid`.
// Re-add this later only after:
//   1. Registering a reCAPTCHA v3 provider under Firebase Console →
//      App Check → Apps, and
//   2. Testing the token round-trip against Authentication with
//      enforcement set to Unenforced first.

const firebaseConfig = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const app = initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

export { auth, db, storage };
