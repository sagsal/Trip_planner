import * as SecureStore from 'expo-secure-store';
import { SITE } from './theme';

/** The signed-in member, kept on the phone (the token is the same signed session the website uses). */
export interface Member { id: string; name: string; email: string }

const TOKEN = 'ts_token';
const MEMBER = 'ts_member';

export async function getMember(): Promise<Member | null> {
  try {
    const raw = await SecureStore.getItemAsync(MEMBER);
    return raw ? (JSON.parse(raw) as Member) : null;
  } catch {
    return null;
  }
}

export async function signOut() {
  await SecureStore.deleteItemAsync(TOKEN).catch(() => {});
  await SecureStore.deleteItemAsync(MEMBER).catch(() => {});
}

export class ApiError extends Error {
  status: number;
  signIn: boolean;
  constructor(message: string, status: number, signIn = false) {
    super(message);
    this.status = status;
    this.signIn = signIn;
  }
}

/** Calls the tripshare website's API as the signed-in member. */
export async function api<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const token = await SecureStore.getItemAsync(TOKEN).catch(() => null);
  let res: Response;
  try {
    res = await fetch(`${SITE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-tripshare-app': '1',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('No connection. Your trip is saved on your phone; try again when you have signal.', 0);
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data?.error || 'Something went wrong. Please try again.', res.status, res.status === 401 || !!data?.signIn);
  return data as T;
}

export async function signIn(email: string, password: string): Promise<Member> {
  const data = await api<{ user: any; token?: string }>('/api/auth/login', { email: email.trim(), password });
  if (!data.token || !data.user?.id) throw new ApiError('Sign-in failed. Please try again.', 500);
  const member: Member = { id: data.user.id, name: data.user.name || '', email: data.user.email || email.trim() };
  await SecureStore.setItemAsync(TOKEN, data.token);
  await SecureStore.setItemAsync(MEMBER, JSON.stringify(member));
  return member;
}

/** Makes a new account (while tripshare is "opening soon" the site may refuse with a message) */
export async function signUp(name: string, email: string, password: string): Promise<Member> {
  const data = await api<{ user: any; token?: string }>('/api/auth/register', { name: name.trim(), email: email.trim(), password, acceptTerms: true });
  if (!data.token || !data.user?.id) throw new ApiError('Couldn’t create your account. Please try again.', 500);
  const member: Member = { id: data.user.id, name: data.user.name || name.trim(), email: data.user.email || email.trim() };
  await SecureStore.setItemAsync(TOKEN, data.token);
  await SecureStore.setItemAsync(MEMBER, JSON.stringify(member));
  return member;
}

/** Deletes the account and everything in it on tripshare (password asked again), then signs out */
export async function deleteAccount(password: string) {
  await api('/api/account/delete', { password });
  await signOut();
}

/** Sends a photo file (already a JPEG on the phone) to tripshare; returns its web address */
export async function uploadPhoto(uri: string): Promise<string> {
  const token = await SecureStore.getItemAsync(TOKEN).catch(() => null);
  const form = new FormData();
  form.append('photo', { uri, name: 'photo.jpg', type: 'image/jpeg' } as any);
  let res: Response;
  try {
    res = await fetch(`${SITE}/api/app/photo`, { method: 'POST', headers: { 'x-tripshare-app': '1', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: form });
  } catch {
    throw new ApiError('No connection. Your trip is saved on your phone; try again when you have signal.', 0);
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.url) throw new ApiError(data?.error || 'Couldn’t upload a photo. Please try again.', res.status, res.status === 401);
  return data.url as string;
}
