// 画面の文言はすべてここに集める（将来の多言語化では、言語ごとに同じキーの辞書を足す）
const ja = {
  appName: 'Competta',
  tagline: 'ゴルフコンペの「おまけ」を、みんなのスマホでリアルタイムに。',
  loading: '読み込み中…',
  save: '保存',
  saving: '保存中…',
  cancel: 'キャンセル',
  back: '戻る',
  create: '作成',
  logout: 'ログアウト',
  quickGuide: 'クイックガイド',
  terms: '利用規約',
  privacy: 'プライバシーポリシー',
  contact: 'お問い合わせ',

  // トップ
  loginWithGoogle: 'Googleでログイン',
  toMyPage: 'マイページへ',
  recruitingClosed: '現在、新規の主催者登録を停止しています',
  featuresTitle: 'できること',
  feature1: '池ポチャ・OB・3パットなどの罰ゲームを、ホールごとに ＋／− で記録',
  feature2: 'ドラコン・ニアピンの「現在のトップ」をその場で更新',
  feature3: 'オリンピック（パット順の得点ゲーム）の点数を自動計算',
  feature4: 'ダッシュボードのURLを送れば、ログインなしで全員が結果を見られる',
  stepsTitle: '使い方は3ステップ',
  step1: '主催者がGoogleでログインしてコンペを作る',
  step2: '参加者の名前を貼り付けて、招待URLをLINEで送る',
  step3: '当日、参加者は招待URLを開いて名前を選ぶだけ',
  freeNote: '無料で使えます。参加者はアカウント登録不要です。',

  // ログイン後
  signingIn: 'ログインしています…',
  signInFailed: 'ログインできませんでした。もう一度お試しください。',

  // 主催者登録
  registerTitle: '主催者登録',
  displayName: '表示名',
  displayNameHint: '入力ログなどに「主催者（表示名）」と表示されます。1〜40文字',
  agreeTerms: '利用規約とプライバシーポリシーに同意します',
  registerButton: '登録する',
  suspendedAccount: 'このアカウントは利用停止中です',

  // マイページ
  myPage: 'マイページ',
  myCompes: '自分のコンペ',
  noCompes: 'まだコンペはありません。「＋ 新しいコンペ」から作成してください。',
  newCompe: '＋ 新しいコンペ',
  compeName: 'コンペ名',
  eventDate: '開催日',
  course: 'コース名',
  openCount: '準備中・開催中 {n} / {max} 件',
  deleteOn: '{date} に自動削除',
  membersN: '{n}人',
  status_preparing: '準備中',
  status_active: '開催中',
  status_finished: '終了',

  // 準備中の画面
  comingSoon: 'この画面は準備中です',
  notFound: 'ページが見つかりません',
  toTop: 'トップへ',

  // エラー
  err_not_authenticated: 'ログインの有効期限が切れました。もう一度ログインしてください',
  err_not_registered: '主催者登録がまだです',
  err_suspended: 'このアカウントは利用停止中です',
  err_forbidden: 'この操作の権限がありません',
  err_not_found: '見つかりません',
  err_invalid_input: '入力内容を確認してください',
  err_already_registered: 'すでに登録されています',
  err_terms_outdated: '利用規約が更新されました。画面を読み込み直してから、もう一度同意してください',
  err_recruiting_closed: '現在、新規の主催者登録を停止しています',
  err_limit_open_compes: '準備中・開催中のコンペが上限に達しています。終了にするか削除してください',
  err_limit_daily_compes: '今日作成できるコンペの数の上限に達しました。明日もう一度お試しください',
  err_limit_members: '参加者が上限に達しています',
  err_limit_groups: '組の数が上限に達しています',
  err_limit_custom_penalties: 'オリジナル罰の数が上限に達しています',
  err_invalid_member_name: '参加者の名前は1〜10文字にしてください',
  err_duplicate_member_name: '同じ名前の参加者がいます',
  err_invalid_join_password: '共通パスワードは4〜20文字にしてください',
  err_invite_not_found: '招待URLが見つかりません。主催者に新しい招待URLを確認してください',
  err_invite_expired: 'このコンペの参加受付は終了しました',
  err_compe_finished: 'このコンペは終了しているため入力できません',
  err_not_english_hole: '英語禁止ホールではありません',
  err_olympic_off: 'この組ではオリンピックを表示していません',
  err_olympic_group_size: 'オリンピックは3〜4人の組で使えます',
  err_invalid_contact_url: 'お問い合わせのURLはGoogleフォームのURLにしてください',
  err_network: '通信できませんでした。電波の良い場所でもう一度お試しください',
  err_config: 'アプリの設定（Supabase の接続先）が未設定です',
  err_unknown: 'エラーが発生しました',
};

export type MsgKey = keyof typeof ja;

export function t(key: MsgKey, params?: Record<string, string | number>): string {
  let s: string = ja[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function errorMessage(code: string): string {
  const key = `err_${code}` as MsgKey;
  return key in ja ? ja[key] : ja.err_unknown;
}
