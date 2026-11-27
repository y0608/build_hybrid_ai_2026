import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache } from 'firebase/firestore';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type InferenceMode as Mode } from 'firebase/ai';
import { RECEIPT_SCHEMA } from './extract';

const env = import.meta.env;

export const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});

// On localhost the SDK prints a debug token to the console; register it in Firebase console → App Check.
if (env.DEV) (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
initializeAppCheck(app, {
  provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

export const auth = getAuth(app);
// Local cache: the receipt list works offline and saves sync when back online.
export const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const ai = getAI(app, { backend: new GoogleAIBackend() });

const model = (mode: Mode) =>
  getGenerativeModel(ai, {
    mode,
    onDeviceParams: {
      createOptions: { expectedInputs: [{ type: 'image' }, { type: 'text', languages: ['en'] }] },
      promptOptions: { responseConstraint: RECEIPT_SCHEMA },
    },
    inCloudParams: {
      model: 'gemini-3.5-flash-lite',
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: RECEIPT_SCHEMA },
    },
  });

export const hybridModel = model(InferenceMode.PREFER_ON_DEVICE);
export const deviceModel = model(InferenceMode.ONLY_ON_DEVICE);
export const cloudModel = model(InferenceMode.ONLY_IN_CLOUD);
