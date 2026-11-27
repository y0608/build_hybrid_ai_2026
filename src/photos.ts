import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { toJpegBase64 } from './extract';
import { db } from './firebase';

// Photos are archived in Firestore (the Spark plan has no Cloud Storage), compressed to fit its 1 MiB document limit,
// in their own collection so the receipt list never downloads them. Private mode photos stay in this browser
// only (IndexedDB). Either way a photo is never sent to a cloud AI unless the receipt is read in the cloud.
const local = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('receipt-photos', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('photos');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const store = async (mode: IDBTransactionMode) => (await local).transaction('photos', mode).objectStore('photos');
const photoDoc = (uid: string, id: string) => doc(db, 'users', uid, 'photos', id);

export async function putPhoto(uid: string, id: string, photo: Blob, keepLocal: boolean) {
  if (keepLocal) return void (await store('readwrite')).put(photo, id);
  let data = await toJpegBase64(photo, 1600, 0.75);
  if (data.length > 900_000) data = await toJpegBase64(photo, 1000, 0.6);
  setDoc(photoDoc(uid, id), { data });
}

export async function getPhoto(uid: string, id: string): Promise<string | undefined> {
  const req = (await store('readonly')).get(id);
  const blob = await new Promise<Blob | undefined>((resolve) => (req.onsuccess = () => resolve(req.result)));
  if (blob) return URL.createObjectURL(blob);
  const snap = await getDoc(photoDoc(uid, id));
  return snap.exists() ? `data:image/jpeg;base64,${snap.data().data}` : undefined;
}

export async function deletePhoto(uid: string, id: string) {
  (await store('readwrite')).delete(id);
  deleteDoc(photoDoc(uid, id));
}
