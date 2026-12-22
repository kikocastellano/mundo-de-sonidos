// Simula únicamente la frontera Capacitor/Google Play. No realiza transacciones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const P = 'desbloquear_todo';
const tx = { productIdentifier: P, purchaseState: '1', purchaseToken: 'test-token', isAcknowledged: false };
let purchases = [], product = { identifier: P, price: 3.99, priceString: '3,99 €', currencyCode: 'EUR', offerToken: 'offer' };
let queryFails = false, ackFails = false, checkout = 'pay', ackCount = 0, purchaseCount = 0;
let saved = { known: false, owned: false };
const raw = new Map([['mundo-sonidos-v1', JSON.stringify({ premium:true, purchased:true })]]);
globalThis.localStorage = { getItem: k => raw.get(k) ?? null, setItem: (k,v) => raw.set(k,v) };
globalThis.document = Object.assign(new EventTarget(), { hidden: true });
globalThis.window = new EventTarget();
globalThis.capMock = {
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
  registerPlugin: () => ({
    read: async () => ({ ...saved }),
    write: async ({owned}) => { saved = {known:true, owned}; },
  }),
};
globalThis.playMock = {
  getPurchases: async () => { if (queryFails) throw Error('offline'); return {purchases}; },
  getProducts: async () => ({ products: product ? [product] : [] }),
  purchaseProduct: async options => {
    purchaseCount++;
    assert.equal(options.productType, 'inapp');
    assert.equal(options.isConsumable,false);
    assert.equal(options.autoAcknowledgePurchases,false);
    assert.equal(options.offerToken,product.offerToken);
    if (checkout === 'pending') throw Error('Purchase is pending');
    if (checkout === 'cancel') throw Object.assign(Error('Purchase is not purchased'),{code:'USER_CANCELED'});
    purchases = [{ ...tx }];
    return {...tx};
  },
  acknowledgePurchase: async ({purchaseToken}) => {
    ackCount++;
    assert.equal(purchaseToken,tx.purchaseToken);
    if (ackFails) throw Error('temporarily unavailable');
    purchases = purchases.map(p => ({...p,isAcknowledged:true}));
  },
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@capacitor/core') return { url:'data:text/javascript,export const {Capacitor,registerPlugin}=globalThis.capMock',shortCircuit:true };
    if (specifier === '@capgo/native-purchases') return { url:'data:text/javascript,export const NativePurchases=globalThis.playMock;export const PURCHASE_TYPE={INAPP:"inapp"}',shortCircuit:true };
    if (context.parentURL?.endsWith('.ts') && specifier.startsWith('.') && !specifier.endsWith('.ts')) return next(specifier+'.ts',context);
    return next(specifier,context);
  },
});
const originalSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (...args) => originalSetTimeout(...args).unref();
const billing = await import('../src/billing.ts');
const { store } = await import('../src/store.ts');

test('flujo completo: migración, sin red, revocación, compra, confirmación y restauración', async () => {
  queryFails = true;
  await billing.refreshBilling(true);
  assert.equal(store.premium,true);
  assert.equal(saved.owned,true);
  assert.equal(JSON.parse(raw.get('mundo-sonidos-v1')).premium,undefined);
  queryFails = false;
  await billing.refreshBilling(true);
  assert.equal(store.premium,false);
  assert.equal(saved.owned,false);
  assert.equal(billing.canBuy(),true);
  checkout = 'cancel';
  assert.equal(await billing.buy(),false);
  assert.equal(store.premium,false);
  checkout = 'pending';
  assert.equal(await billing.buy(),false);
  assert.equal(billing.canBuy(),false);
  purchases = [{...tx,purchaseState:'2'}];
  await billing.refreshBilling(true);
  assert.equal(store.premium,false);
  purchases = [{...tx}]; ackFails = true;
  await billing.refreshBilling(true);
  assert.equal(store.premium,true);
  assert.equal(ackCount,1);
  ackFails = false;
  await billing.refreshBilling(true);
  assert.equal(ackCount,2);
  assert.equal(purchases[0].isAcknowledged,true);
  queryFails = true;
  await billing.restore();
  assert.equal(store.premium,true);
  queryFails = false;
  purchases = [];
  await billing.restore();
  assert.equal(store.premium,false);
  product = {...product,price:2.99,priceString:'2,99 €',offerToken:'new-offer'};
  const before = purchaseCount;
  assert.equal(await billing.buy(),false);
  assert.equal(purchaseCount,before);
  checkout = 'pay';
  assert.equal(await billing.buy(),true);
  assert.equal(store.premium,true);
  assert.equal(saved.owned,true);
  // Restauración independiente de la consulta del catálogo.
  product = null;
  await billing.refreshBilling(true);
  assert.equal(billing.price(),'—');
  assert.equal(await billing.restore(),undefined);
  assert.equal(store.premium,true);
});
