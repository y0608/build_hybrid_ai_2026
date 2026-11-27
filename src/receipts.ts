import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import type { Extraction, Receipt } from './extract';

export interface SavedReceipt extends Receipt {
  id: string;
  month: string;
  source: Extraction['source'];
  retriedInCloud: boolean;
}

const receipts = (uid: string) => collection(db, 'users', uid, 'receipts');

export function saveReceipt(uid: string, receipt: Receipt, e: Extraction) {
  return addDoc(receipts(uid), {
    ...receipt,
    month: receipt.date.slice(0, 7),
    source: e.source,
    retriedInCloud: !!e.retriedInCloud,
    createdAt: serverTimestamp(),
  });
}

export const deleteReceipt = (uid: string, id: string) => deleteDoc(doc(receipts(uid), id));

export const watchReceipts = (uid: string, cb: (list: SavedReceipt[]) => void) =>
  onSnapshot(query(receipts(uid), orderBy('date', 'desc')), (snap) =>
    cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SavedReceipt)),
  );
