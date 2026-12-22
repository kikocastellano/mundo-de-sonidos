import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPurchases, nextOwnership, PRODUCT_ID } from '../src/entitlement.ts';
const paid = { productIdentifier: PRODUCT_ID, purchaseState: '1', purchaseToken: 'test-token', isAcknowledged: true };
test('compra legítima y no consumible', () => {
  const result = classifyPurchases([paid]);
  assert.equal(result.kind, 'owned');
  assert.equal(nextOwnership(false, result), true);
});
test('revocación tras consulta exitosa sin producto', () => {
  assert.equal(nextOwnership(true, classifyPurchases([])), false);
  assert.equal(nextOwnership(true, classifyPurchases([{ ...paid, productIdentifier: 'other' }])), false);
});
test('respuesta incompleta preserva el estado', () => {
  for (const bad of [undefined, null, [{}], [{...paid, purchaseState: undefined}], [{...paid,purchaseToken:''}], [{...paid,purchaseState:'0'}]]) {
    const result = classifyPurchases(bad);
    assert.equal(result.kind,'unknown');
    assert.equal(nextOwnership(true,result),true);
    assert.equal(nextOwnership(false,result),false);
  }
});
test('pago pendiente no habilita Premium', () => {
  for (const state of ['2','PENDING']) {
    const result = classifyPurchases([{ ...paid, purchaseState: state }]);
    assert.equal(result.kind,'pending');
    assert.equal(nextOwnership(false,result),false);
  }
});
test('compra sin confirmar sigue requiriendo trabajo', () => {
  const result = classifyPurchases([{...paid,isAcknowledged:false}]);
  assert.equal(result.kind,'owned');
  assert.equal(result.purchase.isAcknowledged,false);
});
test('una compra válida prevalece sobre estados incompletos', () => {
  assert.equal(classifyPurchases([{}, {...paid, purchaseState:'PURCHASED'}]).kind,'owned');
});
