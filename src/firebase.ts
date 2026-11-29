import { initializeApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache } from 'firebase/firestore';
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type InferenceMode as Mode } from 'firebase/ai';
import { RATE_SCHEMA, RECEIPT_SCHEMA } from './extract';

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
  provider: new ReCaptchaEnterpriseProvider(env.VITE_RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});

export const auth = getAuth(app);
// Local cache: the receipt list works offline and saves sync when back online.
export const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const ai = getAI(app, { backend: new GoogleAIBackend() });

const createOptions = { expectedInputs: [{ type: 'image' as const }, { type: 'text' as const, languages: ['en'] }] };

export type DeviceStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';
/** Chrome's on-device model state; browsers without the Prompt API (Brave, Android, Safari) report 'unavailable'. */
export const deviceStatus = (): Promise<DeviceStatus> =>
  'LanguageModel' in self ? (self as any).LanguageModel.availability(createOptions) : Promise.resolve('unavailable');

const model = (mode: Mode, schema: { [key: string]: unknown } = RECEIPT_SCHEMA) =>
  getGenerativeModel(ai, {
    mode,
    onDeviceParams: {
      createOptions,
      promptOptions: { responseConstraint: schema },
    },
    inCloudParams: {
      model: 'gemini-3.5-flash-lite',
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema },
    },
  });

export const hybridModel = model(InferenceMode.PREFER_ON_DEVICE);
export const deviceModel = model(InferenceMode.ONLY_ON_DEVICE);
export const cloudModel = model(InferenceMode.ONLY_IN_CLOUD);
// Lab experiment: the same models also reading the VAT rate (RATE_SCHEMA).
export const deviceRateModel = model(InferenceMode.ONLY_ON_DEVICE, RATE_SCHEMA);
export const cloudRateModel = model(InferenceMode.ONLY_IN_CLOUD, RATE_SCHEMA);
