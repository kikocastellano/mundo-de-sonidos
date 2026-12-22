// Política local de acceso Android: una lista de compras exitosa NO equivale a un fallo de consulta.
export const PRODUCT_ID = 'desbloquear_todo';

export interface PurchaseRecord {
  productIdentifier?: string;
  purchaseState?: string;
  purchaseToken?: string;
  isAcknowledged?: boolean;
}

export type Ownership =
  | { kind: 'owned'; purchase: PurchaseRecord & { purchaseToken: string } }
  | { kind: 'pending' | 'none' | 'unknown' };

export function classifyPurchases(list: unknown): Ownership {
  if (!Array.isArray(list)) return { kind: 'unknown' };
  let pending = false, unknown = false;
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || typeof raw.productIdentifier !== 'string') {
      unknown = true;
      continue;
    }
    const tx = raw as PurchaseRecord;
    if (tx.productIdentifier !== PRODUCT_ID) continue;
    if (tx.purchaseState === '1' || tx.purchaseState === 'PURCHASED') {
      if (typeof tx.purchaseToken === 'string' && tx.purchaseToken.trim()) {
        return { kind: 'owned', purchase: { ...tx, purchaseToken: tx.purchaseToken } };
      }
      unknown = true;
    } else if (tx.purchaseState === '2' || tx.purchaseState === 'PENDING') {
      pending = true;
    } else {
      unknown = true;
    }
  }
  return { kind: unknown ? 'unknown' : pending ? 'pending' : 'none' };
}

export function nextOwnership(previous: boolean, result: Ownership): boolean {
  if (result.kind === 'owned') return true;
  if (result.kind === 'unknown') return previous;
  return false;
}
