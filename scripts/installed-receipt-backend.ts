// This script is copied into a checkout of the pinned backend in Windows CI only.
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from './index';
import Restaurant from './src/models/restaurant';
import sharp from 'sharp';

const db = await MongoMemoryServer.create();
await mongoose.connect(db.getUri());
const signup = await app.request('/api/v1/auth/sign-up/email', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'print-qa@example.test', name: 'QA Cashier', password: 'OnlyForIsolatedQA123!' }),
});
if (!signup.ok) throw Error('QA signup failed: ' + signup.status);
const cookie = signup.headers.get('set-cookie') || '';
async function setup(path: string, method: string, body: unknown) {
  const response = await app.request('/api/v1' + path, {
    method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error('QA setup failed: ' + path + ' ' + response.status + ' ' + await response.text());
  return await response.json();
}
const restaurant = await setup('/onboarding', 'POST', { name: 'Restora QA Kitchen', branchName: 'Main branch' });
await setup('/settings', 'PATCH', { taxByPaymentMethod: { bank: 16 }, receipt: { showVerificationQr: true } });
const logo = await sharp({ create: { width: 128, height: 128, channels: 3, background: '#333333' } })
  .composite([{ input: Buffer.from('<svg width="128" height="128"><circle cx="64" cy="64" r="43" stroke="white" stroke-width="12" fill="none"/></svg>') }]).png().toBuffer();
await Restaurant.updateOne({ _id: restaurant.restaurantId }, { $set: { logo: 'data:image/png;base64,' + logo.toString('base64') } });
const category = await setup('/menu/categories', 'POST', { name: 'Karahi' });
await setup('/menu/items', 'POST', { categoryId: category._id, name: 'Chicken Karahi', sizes: [{ price: 1000 }] });
for (let number = 1; number <= 8; number += 1) {
  const name = 'Receipt QA side ' + String(number).padStart(2, '0');
  await setup('/menu/items', 'POST', { categoryId: category._id, name, sizes: [{ price: 100 }] });
}
const server = Bun.serve({
  hostname: '127.0.0.1', port: 18764, idleTimeout: 60,
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/qa-ready') return new Response('ready');
    // The real Hono API processes every request, using only this disposable QA session.
    const headers = new Headers(request.headers);
    if (url.pathname.startsWith('/api/')) headers.set('Cookie', cookie);
    else headers.delete('Cookie');
    headers.set('host', 'restora.live');
    return app.fetch(new Request('https://restora.live' + url.pathname + url.search, { method: request.method, headers, body: request.body }));
  },
});
console.log('Isolated backend ready on ' + server.port);
