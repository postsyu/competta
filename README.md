# ⛳ Competta（コンペッタ）

ゴルフコンペの「おまけ」（罰ゲーム・ドラコン・ニアピン・オリンピック）をスマホで記録して、
ダッシュボードで参加者みんなとリアルタイムに共有する、無料の公開サービスです。

- サイト：https://golfcompetta.com
- 主催者：Googleでログインしてコンペを作る
- 参加者：主催者から届いた招待URLを開いて名前を選ぶだけ（アカウント登録は不要）

> 開発中です。仕様は要件定義書（claude.ai のプロジェクト「ゴルフコンペアプリ（公開版）」）にまとめています。

## 構成

| 役割 | 使っているもの |
| --- | --- |
| 画面 | Vite + React + TypeScript（パス方式のルーティング） |
| 公開先 | Cloudflare Workers の静的ファイル配信（`wrangler.jsonc`。main への push で自動デプロイ） |
| データ・ログイン | Supabase（無料プラン）。主催者は Supabase Auth の Google ログイン |

## データベース

`supabase/schema.sql` にすべて入っています。何度実行しても壊れません（既存データは残ります）。

1. Supabase の **SQL Editor** に `supabase/schema.sql` の中身を貼り付けて **Run**
2. 全体管理者（自分）のメールアドレスを登録する（このリポジトリには書かない）

   ```sql
   update app.settings set admin_emails = array['あなたのGmailアドレス'];
   ```

3. 上限値などは `app.settings` を書き換えると変えられます

### 仕組みのメモ

- テーブルは `app` スキーマにあり、API からは直接読めません（RLS 有効・ポリシーなし）。画面は `public.api_*` 関数だけを呼びます
- 主催者の関数は `auth.uid()` で本人を確認し、自分のコンペしか扱えません
- 参加者は招待URL（推測できない長さのトークン）＋任意の共通パスワードで入り、コンペ単位のトークンを持ちます。トークンは開催日の3日後まで有効です
- 共通パスワードは10回連続で間違えると15分ロック、累計50回で主催者がパスワードを変えるまで停止します
- 開催日の1年後にコンペを自動削除します（Supabase の `pg_cron` で毎日、日本時間3:00）

## バックアップ

毎月2日に GitHub Actions が本番データベースを取り出し、暗号化して90日間保存します。設定と復元の手順は [docs/backup.md](docs/backup.md)。

## 開発

```bash
cp .env.example .env.local   # 接続先（公開用の値だけ）を書き込む
npm install
npm run dev                  # http://localhost:5173
npm test                     # 単体テスト
npm run test:db              # データベースの権限テスト（PostgreSQL 15 以上が必要）
```

## 画面のURLと書き出し

- `npm run build` は、トップ（`/`）とサンプルページ（`/demo`）の本文を HTML に書き出します（`scripts/prerender.mjs`）。JavaScript を動かさなくても内容が読めます
- アプリの画面（`/c/…`、`/my` など）は `public/_redirects` で空の `app.html` に割り当てています。**画面のパスを増やしたら `_redirects` にも足してください**（足し忘れるとテストが失敗します）
- それ以外の存在しない URL は `public/404.html`（ステータス 404）になります
- 公開時と同じ動きを手元で確かめるには、ビルド後に `npx wrangler dev`

## ヘルプ

使い方のページ（`/help/`）は `help/*.md` から作ります。原稿を直したら `pip install markdown` のあと `python3 scripts/build_help.py` を実行し、`public/help/` の HTML も一緒にコミットしてください。画面写真は `public/help/img/` に置きます（実在の人の名前は使わない）。

## セキュリティ

[SECURITY.md](SECURITY.md) を見てください。**service_role（secret）キーやデータベースのパスワードは絶対にコミットしないでください。**
