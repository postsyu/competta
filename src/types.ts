export type CompeStatus = 'preparing' | 'active' | 'finished';
export type JoinMode = 'password' | 'none';

export interface Holes {
  english: number[];
  longest: number[];
  nearest: number[];
}

/** コンペ設定画面のデータ（api_get_competition_admin） */
export interface CompeAdmin {
  id: string;
  name: string;
  event_date: string;
  course: string;
  status: CompeStatus;
  local_rules: string;
  public_token: string;
  invite_token: string;
  join_mode: JoinMode;
  join_password: string;
  join_blocked: boolean;
  member_last_day: string;
  delete_on: string;
  groups: { number: number; start_time: string }[];
  members: { id?: string; name: string; group: number | null; has_data?: boolean }[];
  holes: Holes;
  custom_penalties: { id?: string; name: string; hidden: boolean; used: number }[];
  standard_penalties: { code: string; name: string; hidden: boolean }[];
  display: { longest: boolean; nearest: boolean };
  olympic: { enabled: boolean; sand: boolean; kuzutetsu: boolean };
  limits: { members: number; groups: number; custom_penalties: number };
}

export interface LogRow {
  id: number;
  at: string;
  actor: string | null;
  target: string | null;
  hole: number | null;
  item: string;
  before_val: string | null;
  after_val: string | null;
}

/** 招待URLを開いたとき（api_join_info） */
export interface JoinInfo {
  compe: { id: string; name: string; event_date: string; course: string };
  join_mode: JoinMode;
  members: JoinMember[] | null;
}

export interface JoinMember {
  id: string;
  name: string;
  group: number | null;
}
