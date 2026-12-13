import authApi from '../config/auth_api';
import useAuthStore from '../store/auth_store';
import type DeviceSession from '../types/device_session';
import toast from './toast';

export async function signOutAccount(account: DeviceSession, onRevoked?: (token: string) => void) {
  try {
    const { data } = await authApi.post('/multi-session/revoke', { sessionToken: account.session.token });
    const store = useAuthStore.getState();
    if (store.me?.user.id === account.user.id) store.setMe(data.me ?? null);
    onRevoked?.(account.session.token);
    toast.success(`${account.user.email} signed out`);
  } catch {
    toast.error('Could not sign out');
  }
}

export async function signOutCurrent() {
  const id = useAuthStore.getState().me?.user.id;
  try {
    const { data } = await authApi.get<DeviceSession[]>('/multi-session/list-device-sessions');
    const current = data.find(account => account.user.id === id);
    if (!current || useAuthStore.getState().me?.user.id !== id) throw new Error();
    await signOutAccount(current);
  } catch {
    toast.error('Could not identify this session. Try Switch account.');
  }
}
