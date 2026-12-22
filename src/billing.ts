/// <reference types="vite/client" />
// Pago único no consumible. Google Play es la fuente de verdad; una consulta fallida
// jamás revoca el último derecho local. Sin servidor, no es una protección antifraude completa.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { NativePurchases, PURCHASE_TYPE } from '@capgo/native-purchases';
import { classifyPurchases, nextOwnership, PRODUCT_ID, type Ownership } from './entitlement';
import { clearLegacyPurchase, store } from './store';

export { PRODUCT_ID };
interface Cache {
  read(): Promise<{ known: boolean; owned: boolean }>;
  write(options: { owned: boolean }): Promise<void>;
}
const cache = registerPlugin<Cache>('PremiumCache');
const listeners = new Set<() => void>();
export const onBillingChange = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((f) => f());

export let billingStatus = '';
let quote: { price: string; token?: string; full: string | null; pct: number | null } | null = null;
let started = false, busy = false, pending = false, ackNeeded = false, syncFailed = false;
let hydration: Promise<void> | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let lastCheck = 0;
const msg = (es: string, en: string, pt: string) => store.lang === 'es' ? es : store.lang === 'pt' ? pt : en;
export const isNativeApp = () => Capacitor.isNativePlatform();
export const isAndroid = () => Capacitor.getPlatform() === 'android';
export const testUnlockAllowed = () => !isNativeApp() && import.meta.env.DEV;
export const billingBusy = () => busy;
export const canBuy = () => isAndroid() && !!quote && !busy && !pending && !store.premium;
export const price = () => quote?.price ?? '—';
export const offer = () => quote?.full ? { full: quote.full, pct: quote.pct } : null;

function hydrate() {
  if (!hydration) hydration = (async () => {
    try {
      const saved = await cache.read();
      if (saved.known) {
        store.premium = saved.owned === true;
        store.purchased = store.premium;
        clearLegacyPurchase();
      } else {
        // Compatibilidad con instalaciones anteriores: mantener provisionalmente el acceso
        // existente hasta una consulta exitosa de Play. No es una validación de la compra.
        const legacy = store.premium === true && store.purchased === true;
        store.premium = legacy; store.purchased = legacy;
        // No escribir un estado negativo migrado ni eliminar la copia previa si la escritura falla.
        if (legacy) { await cache.write({ owned: true }); clearLegacyPurchase(); }
      }
    } catch { /* caché indisponible: mantener estado previo y consultar Play */ }
    emit();
  })();
  return hydration;
}

async function commitOwnership(result: Ownership) {
  if (result.kind === 'unknown') throw new Error('unrecognized purchase state');
  const owned = nextOwnership(store.premium, result);
  store.premium = owned; store.purchased = owned;
  pending = result.kind === 'pending';
  ackNeeded = result.kind === 'owned' && result.purchase.isAcknowledged !== true;
  try { await cache.write({ owned }); clearLegacyPurchase(); } catch { /* reintentar en la siguiente consulta */ }
  // Confirmación manual: el plugin resuelve purchaseProduct antes del callback de su auto-ack.
  if (result.kind === 'owned' && ackNeeded) {
    try {
      await NativePurchases.acknowledgePurchase({ purchaseToken: result.purchase.purchaseToken });
      ackNeeded = false;
    } catch { /* no retirar un pago completado; reintentar */ }
  }
  return owned;
}

async function queryOwnership() {
  const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
  const result = classifyPurchases(purchases);
  await commitOwnership(result);
  return result.kind;
}

async function loadProduct() {
  quote = null;
  try {
    const { products } = await NativePurchases.getProducts({ productIdentifiers: [PRODUCT_ID], productType: PURCHASE_TYPE.INAPP });
    const list = (products ?? []).filter((p) => p.identifier === PRODUCT_ID && typeof p.priceString === 'string' && p.priceString.trim() && Number.isFinite(p.price) && p.price >= 0);
    if (!list.length) return;
    const best = list.reduce((a, b) => b.price < a.price ? b : a);
    let full: string | null = null, pct: number | null = null;
    // Usar solo precio normal de esta oferta, no el máximo de otras opciones.
    if (typeof best.fullPrice === 'number' && best.fullPrice > best.price + 0.001 && best.currencyCode) {
      full = new Intl.NumberFormat(undefined, { style: 'currency', currency: best.currencyCode }).format(best.fullPrice);
      pct = best.discountDisplayInfo?.percentageDiscount ?? Math.round((1 - best.price / best.fullPrice) * 100);
    }
    quote = { price: best.priceString, token: best.offerToken, full, pct };
  } catch { /* sin precio inventado */ }
}

const purchasedStatus = () => ackNeeded
  ? msg('Compra recibida; confirmación en curso', 'Purchase received; confirmation in progress', 'Compra recebida; confirmação em curso')
  : msg('Compra confirmada', 'Purchase confirmed', 'Compra confirmada');
const pendingStatus = () => msg('Pago pendiente de confirmación de Google Play', 'Payment pending Google Play confirmation', 'Pagamento a aguardar confirmação do Google Play');
const offlineStatus = () => msg('No se pudo consultar Google Play. Inténtalo de nuevo.', 'Could not reach Google Play. Try again.', 'Não foi possível consultar o Google Play. Tente novamente.');
function finish() {
  busy = false; emit();
  clearTimeout(retry);
  if (pending || ackNeeded || syncFailed || !quote) retry = setTimeout(() => {
    if (!document.hidden) void refreshBilling(true);
  }, 30000);
}

export async function refreshBilling(force = false) {
  if (!isAndroid() || busy || (!force && Date.now() - lastCheck < 1500)) return;
  busy = true; lastCheck = Date.now(); emit();
  try {
    await hydrate();
    const kind = await queryOwnership();
    syncFailed = false;
    await loadProduct();
    billingStatus = kind === 'owned' ? purchasedStatus() : kind === 'pending' ? pendingStatus() :
      quote ? msg('Listo', 'Ready', 'Pronto') : offlineStatus();
  } catch {
    syncFailed = true;
    // Conservamos estado previo; el catálogo es independiente de la posesión.
    billingStatus = offlineStatus();
    await loadProduct();
  } finally { finish(); }
}

export function initBilling() {
  if (!isAndroid() || started) return;
  started = true;
  // Deshabilitar confirmación automática también en la recuperación de compras.
  void refreshBilling(true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshBilling(true); });
  window.addEventListener('focus', () => void refreshBilling());
  window.addEventListener('online', () => void refreshBilling(true));
  setInterval(() => { if (!document.hidden) void refreshBilling(true); }, 120000);
}

export async function buy(): Promise<boolean> {
  if (!canBuy()) return false;
  const shown = quote!;
  busy = true; emit();
  try {
    await hydrate();
    // Una compra ya existente o pendiente no debe iniciar otro pago.
    const kind = await queryOwnership();
    syncFailed = false;
    if (kind === 'owned' || kind === 'pending') {
      billingStatus = kind === 'owned' ? purchasedStatus() : pendingStatus();
      return kind === 'owned';
    }
    await loadProduct();
    if (!quote || quote.price !== shown.price || quote.token !== shown.token) {
      billingStatus = msg('El precio o la oferta ha cambiado. Revisa y vuelve a pulsar.', 'Price or offer changed. Review and tap again.', 'O preço ou a oferta mudou. Reveja e toque novamente.');
      return false;
    }
    const tx = await NativePurchases.purchaseProduct({
      productIdentifier: PRODUCT_ID, productType: PURCHASE_TYPE.INAPP,
      quantity: 1, isConsumable: false, autoAcknowledgePurchases: false,
      ...(quote.token ? { offerToken: quote.token } : {}),
    });
    const result = classifyPurchases([tx]);
    if (result.kind === 'owned') { await commitOwnership(result); billingStatus = purchasedStatus(); return true; }
    if (result.kind === 'pending') { pending = true; billingStatus = pendingStatus(); return false; }
    billingStatus = offlineStatus();
    return false;
  } catch (e) {
    const error = e as { message?: string; code?: string };
    const detail = `${error?.code ?? ''} ${error?.message ?? ''}`;
    if (/pending/i.test(detail)) { pending = true; billingStatus = pendingStatus(); return false; }
    else if (/cancel/i.test(detail)) billingStatus = msg('Compra cancelada', 'Purchase cancelled', 'Compra cancelada');
    else billingStatus = offlineStatus();
    // ITEM_ALREADY_OWNED, interrupciones y confirmaciones tardías se resuelven desde Play.
    try {
      const kind = await queryOwnership();
      if (kind === 'owned') { billingStatus = purchasedStatus(); return true; }
      if (kind === 'pending') billingStatus = pendingStatus();
    } catch { syncFailed = true; /* no borrar el estado previo ante fallo de Play */ }
    return false;
  } finally { finish(); }
}

export async function restore() {
  if (!isAndroid() || busy) return;
  busy = true; emit();
  try {
    await hydrate();
    const kind = await queryOwnership();
    syncFailed = false;
    billingStatus = kind === 'owned' ? purchasedStatus() : kind === 'pending' ? pendingStatus() :
      msg('No hay compras que restaurar con esta cuenta', 'No purchases to restore with this account', 'Não há compras para restaurar nesta conta');
  } catch { syncFailed = true; billingStatus = offlineStatus(); }
  finally { finish(); }
}
