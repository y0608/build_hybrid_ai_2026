import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import type { Extraction, Receipt } from './extract';

export interface Client { id: string; name: string }

export interface SavedReceipt extends Receipt {
  id: string;
  clientId: string;
  month: string;
  source: Extraction['source'];
  retriedInCloud: boolean;
}

const clients = (uid: string) => collection(db, 'users', uid, 'clients');
const receipts = (uid: string) => collection(db, 'users', uid, 'receipts');

/** Returns the new id right away (not awaited, like saveReceipt): the offline cache lands the write locally first. */
export function addClient(uid: string, name: string) {
  const ref = doc(clients(uid));
  setDoc(ref, { name, createdAt: serverTimestamp() });
  return ref.id;
}

export const watchClients = (uid: string, cb: (list: Client[]) => void) =>
  onSnapshot(query(clients(uid), orderBy('name')), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, name: d.data().name }))),
  );

export function saveReceipt(uid: string, clientId: string, receipt: Receipt, e: Extraction) {
  return addDoc(receipts(uid), {
    ...receipt,
    clientId,
    month: receipt.date.slice(0, 7),
    source: e.source,
    retriedInCloud: !!e.retriedInCloud,
    createdAt: serverTimestamp(),
  });
}

export const deleteReceipt = (uid: string, id: string) => deleteDoc(doc(receipts(uid), id));

// Sorted here rather than with orderBy: equality filter + orderBy on another field would need a composite index.
export const watchReceipts = (uid: string, clientId: string, cb: (list: SavedReceipt[]) => void) =>
  onSnapshot(query(receipts(uid), where('clientId', '==', clientId)), (snap) =>
    cb(
      snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as SavedReceipt)
        .sort((a, b) => b.date.localeCompare(a.date)),
    ),
  );
