import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

/**
 * データベース関数（public.api_*）を呼ぶ。
 * DB 側で app.err('xxx') が出たときは ApiError('xxx') になる
 */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new ApiError('config');
  let result;
  try {
    result = await supabase.rpc(fn, args);
  } catch {
    throw new ApiError('network');
  }
  const { data, error } = result;
  if (error) {
    if (error.code === 'P0001' && error.message) throw new ApiError(error.message);
    if (!error.code && /fetch|network/i.test(error.message ?? '')) throw new ApiError('network');
    throw new ApiError('unknown');
  }
  return data as T;
}

// ---- 参加者のトークン（コンペごとに端末へ保存） ----------------------------
// 保存できない環境（プライベートブラウズなど）でも動くよう、失敗は無視する
const memberKey = (compeId: string) => `competta.member.${compeId}`;

export interface MemberSession {
  token: string;
  memberId: string;
  name: string;
}

export function getMemberSession(compeId: string): MemberSession | null {
  try {
    const s = localStorage.getItem(memberKey(compeId));
    return s ? (JSON.parse(s) as MemberSession) : null;
  } catch {
    return null;
  }
}

export function saveMemberSession(compeId: string, s: MemberSession) {
  try {
    localStorage.setItem(memberKey(compeId), JSON.stringify(s));
  } catch {
    /* 保存できなくても、この画面を開いている間は使える */
  }
}

export function clearMemberSession(compeId: string) {
  try {
    localStorage.removeItem(memberKey(compeId));
  } catch {
    /* 何もしない */
  }
}

export const inviteUrl = (token: string) => `${location.origin}/j/${token}`;
export const dashboardUrl = (token: string) => `${location.origin}/d/${token}`;
