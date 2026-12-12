import http from 'k6/http';
import { check } from 'k6';
import { url, params, trackServerError } from '../utils/http.js';
import { productsCreated } from '../utils/metrics.js';

export function listCategories() {
  const name = 'GET /categories';
  const res = trackServerError(http.get(url('/categories'), params(name)), name);
  check(res, { 'categories: status 200': (r) => r.status === 200 });
  return res;
}

export function listProducts({ category, minPrice, maxPrice, page = 1, limit = 10 }) {
  const name = 'GET /products';
  const qs = `category=${encodeURIComponent(category)}&minPrice=${minPrice}&maxPrice=${maxPrice}&page=${page}&limit=${limit}`;
  const res = trackServerError(http.get(url(`/products?${qs}`), params(name)), name);
  check(res, {
    'products: status 200': (r) => r.status === 200,
    'products: retorna lista paginada': (r) => r.status === 200 && Array.isArray(r.json('items')),
  });
  return res;
}

export function searchProducts(term) {
  const name = 'GET /search/products';
  const res = trackServerError(http.get(url(`/search/products?q=${encodeURIComponent(term)}&limit=10`), params(name)), name);
  check(res, { 'search: status 200': (r) => r.status === 200 });
  return res;
}

export function getProduct(id) {
  const name = 'GET /products/:id';
  const res = trackServerError(http.get(url(`/products/${id}`), params(name)), name);
  check(res, {
    'product: status 200': (r) => r.status === 200,
    'product: id correto': (r) => r.status === 200 && r.json('id') === Number(id),
  });
  return res;
}

export function getStock(id) {
  const name = 'GET /products/:id/stock';
  const res = trackServerError(http.get(url(`/products/${id}/stock`), params(name)), name);
  check(res, { 'stock: status 200': (r) => r.status === 200 });
  return res;
}

export function createProduct(product, token) {
  const name = 'POST /products';
  const res = trackServerError(http.post(url('/products'), JSON.stringify(product), params(name, token)), name);
  const ok = check(res, {
    'create product: status 201': (r) => r.status === 201,
    'create product: nome único salvo': (r) => r.status === 201 && r.json('name') === product.name,
  });
  if (ok) productsCreated.add(1);
  return res;
}

export function updateStock(id, stock, token) {
  const name = 'PATCH /products/:id';
  const res = trackServerError(http.patch(url(`/products/${id}`), JSON.stringify({ stock }), params(name, token)), name);
  check(res, { 'update stock: status 200': (r) => r.status === 200 });
  return res;
}

export function createCategory(categoryName, token) {
  const name = 'POST /categories';
  const res = trackServerError(http.post(url('/categories'), JSON.stringify({ name: categoryName }), params(name, token)), name);
  check(res, { 'create category: status 201': (r) => r.status === 201 });
  return res;
}
