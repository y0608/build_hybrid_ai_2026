// Receipt photos stay in this browser (IndexedDB), never uploaded: only the extracted data goes to Firestore.
const db = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('receipt-photos', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('photos');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const store = async (mode: IDBTransactionMode) => (await db).transaction('photos', mode).objectStore('photos');

export const putPhoto = async (id: string, photo: Blob) => void (await store('readwrite')).put(photo, id);
export const deletePhoto = async (id: string) => void (await store('readwrite')).delete(id);
export const getPhoto = async (id: string) => {
  const req = (await store('readonly')).get(id);
  return new Promise<Blob | undefined>((resolve) => (req.onsuccess = () => resolve(req.result)));
};
