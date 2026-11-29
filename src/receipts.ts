import { collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import type { Extraction, Receipt } from './extract';
import { deletePhoto, putPhoto } from './photos';
import { validate } from './validate';

export interface Client { id: string; name: string }

export interface SavedReceipt extends Receipt {
  id: string;
  clientId: string;
  month: string;
  source: Extraction['source'];
  retriedInCloud: boolean;
  retryReason?: string;
  totalCorrectedFrom?: number;
  seconds?: number;
  needsReview: boolean;
}

const clients = (uid: string) => collection(db, 'users', uid, 'clients');
const receipts = (uid: string) => collection(db, 'users', uid, 'receipts');

// Writes are not awaited: the offline cache lands them locally first and the lists update immediately.

export function addClient(uid: string, name: string) {
  const ref = doc(clients(uid));
  setDoc(ref, { name, createdAt: serverTimestamp() });
  return ref.id;
}

export const watchClients = (uid: string, cb: (list: Client[]) => void) =>
  onSnapshot(query(clients(uid), orderBy('name')), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, name: d.data().name }))),
  );

// Derived fields, recomputed on every save: a receipt still failing checks stays flagged for review.
const derived = (r: Receipt) => ({ month: r.date.slice(0, 7), needsReview: Object.keys(validate(r)).length > 0 });

/** `keepLocal`: Private mode, so the photo stays in this browser instead of the account's archive. */
export function saveReceipt(uid: string, clientId: string, receipt: Receipt, e: Extraction, photo: Blob, keepLocal: boolean) {
  const ref = doc(receipts(uid));
  putPhoto(uid, ref.id, photo, keepLocal);
  setDoc(ref, {
    ...receipt,
    ...derived(receipt),
    clientId,
    source: e.source,
    retriedInCloud: !!e.retriedInCloud,
    retryReason: e.retryReason ?? null,
    totalCorrectedFrom: e.totalCorrectedFrom ?? null,
    seconds: e.seconds ?? null,
    createdAt: serverTimestamp(),
  });
}

export const updateReceipt = (uid: string, id: string, receipt: Receipt) =>
  updateDoc(doc(receipts(uid), id), { ...receipt, ...derived(receipt) });

export function deleteReceipt(uid: string, id: string) {
  deletePhoto(uid, id);
  deleteDoc(doc(receipts(uid), id));
}

// Sorted here rather than with orderBy: equality filter + orderBy on another field would need a composite index.
// Receipts that need review come first, then newest date first.
export const watchReceipts = (uid: string, clientId: string, cb: (list: SavedReceipt[]) => void) =>
  onSnapshot(query(receipts(uid), where('clientId', '==', clientId)), (snap) =>
    cb(
      snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as SavedReceipt)
        .sort((a, b) => Number(!!b.needsReview) - Number(!!a.needsReview) || b.date.localeCompare(a.date)),
    ),
  );
