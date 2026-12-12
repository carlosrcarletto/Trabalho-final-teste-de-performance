import http from 'k6/http';
import { check } from 'k6';
import { url, params, trackServerError } from '../utils/http.js';

export function addItem(productId, quantity, token) {
  const name = 'POST /cart/items';
  const res = trackServerError(
    http.post(url('/cart/items'), JSON.stringify({ productId, quantity }), params(name, token)),
    name,
  );
  check(res, { 'cart add: status 201': (r) => r.status === 201 });
  return res;
}

export function getCart(token) {
  const name = 'GET /cart';
  const res = trackServerError(http.get(url('/cart'), params(name, token)), name);
  check(res, {
    'cart: status 200': (r) => r.status === 200,
    'cart: possui itens': (r) => r.status === 200 && r.json('items').length > 0,
  });
  return res;
}
