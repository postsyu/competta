export type CompeStatus = 'preparing' | 'active' | 'finished';
export type JoinMode = 'password' | 'none';

export interface Holes {
  english: number[];
  longest: number[];
  nearest: number[];
  back_restart?: boolean; // 後半も1番から数えるコース（東・中・西など）。表示だけを変える（4.12）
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
  checklist_enabled: boolean;
  scoring_enabled: boolean;
  notice: string;
  course_url: string;
  access_url: string;
  previous_compe_id: string | null;
  previous_candidates: { id: string; name: string; event_date: string }[];
  auto_status: boolean;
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
  back_restart?: boolean; // 後半も1番から数えるコースの10番以降（4.12）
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

// ---- 入力画面・ダッシュボード（身内版を引き継ぎ。人は参加者 member_id で表す） ----
export type ContestKind = 'longest' | 'nearest';

export interface Group {
  id: string;
  number: number;
  start_time: string;
  olympic_on: boolean;
}

export interface Player {
  member_id: string;
  name: string;
  group_id: string | null;
  handicap?: number | null; // スコアと表彰式を使うコンペだけ（4.11）
}

export interface PenaltyType {
  id: string;
  name: string;
  english_only: boolean;
  custom: boolean;
  visible: boolean;
}

export interface PenaltyCount {
  member_id: string;
  hole: number;
  type_id: string;
  count: number;
  updated_by: string | null;
}

export interface Leader {
  hole: number;
  kind: ContestKind;
  member_id: string | null;
  updated_by: string | null;
}

export interface OlympicSettings {
  enabled: boolean;
  sand: boolean;
  kuzutetsu: boolean;
}

/** オリンピックの 1 ホール・1 人分。state が無い（記録なし）は「未入力」 */
export type OlympicState = 'diamond' | 'ranked' | 'giveup';
export interface OlympicResult {
  member_id: string;
  hole: number;
  state: OlympicState;
  rank: number | null;
  made: boolean;
  sand: boolean;
  updated_by: string | null;
}

export interface CompeBody {
  groups: Group[];
  players: Player[];
  penalty_types: PenaltyType[];
  holes: Holes;
  counts: PenaltyCount[];
  leaders: Leader[];
  display: { longest: boolean; nearest: boolean };
  olympic: OlympicSettings;
  olympic_results: OlympicResult[];
  scoring?: import('./awards').Scoring;
}

/** コンペ概要（4.12）：お知らせ・コースのURL・前回の記録（準備中だけ） */
export interface Overview {
  notice: string;
  course_url: string;
  access_url: string;
  previous: { name: string; event_date: string; body: CompeBody } | null;
}

/** 入力画面（api_competition_state） */
export interface CompeState extends CompeBody {
  compe: {
    id: string;
    name: string;
    event_date: string;
    course: string;
    status: CompeStatus;
    local_rules: string;
    version: number;
    is_owner: boolean;
    public_token: string;
  };
  overview: Overview;
  me: { kind: 'owner' | 'member'; member_id: string | null; name: string };
  my_group_id: string | null;
}

/** ダッシュボード（api_dashboard） */
export interface DashboardData extends CompeBody {
  overview: Overview;
  compe: { id: string; name: string; event_date: string; course: string; status: CompeStatus; local_rules: string; version: number };
}
