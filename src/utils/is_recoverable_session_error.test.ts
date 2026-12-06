import { describe, expect, it } from 'vitest';
import isRecoverableSessionError from './is_recoverable_session_error';
describe('session startup recovery', () => {
  it('preserves cached sign-in on temporary transport and server failures', () => {
    expect(isRecoverableSessionError(new Error('offline'))).toBe(true);
    for (const status of [408, 425, 429, 500, 502, 503, 504]) expect(isRecoverableSessionError({ response: { status } })).toBe(true);
  });
  it('does not restore explicitly rejected access', () => {
    for (const status of [400, 401, 403, 404]) expect(isRecoverableSessionError({ response: { status } })).toBe(false);
  });
});
