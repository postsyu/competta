# バックアップと復元

## しくみ

- GitHub Actions の「Monthly backup」（`.github/workflows/backup.yml`）が、**毎月2日 4:23（日本時間）**に本番データベースを取り出します。
- 取り出すもの：`app` スキーマ（主催者・コンペ・参加者・記録・入力ログ・チェックリスト・設定）と、`auth.users`（主催者のログイン情報）
- 取り出したファイルはパスフレーズで暗号化（AES-256）してから、Actions の成果物として **90日間**（直近3回分）保存します。暗号化する前のファイルはどこにも残しません。
- 公開リポジトリの成果物は、GitHub にログインした人なら誰でも取得できます。中身は暗号化されているので、パスフレーズがなければ読めません。**パスフレーズは絶対に公開しないでください。**
- 失敗すると GitHub からメールが届きます。

## 最初の設定（オーナー作業・1回だけ）

1. Supabase の competta プロジェクトで、上部の **Connect** → **Session pooler** の接続文字列をコピーする（`postgresql://postgres.wakmqtprhseyqvftvvly:[YOUR-PASSWORD]@...pooler.supabase.com:5432/postgres`）。`[YOUR-PASSWORD]` を DB パスワードに置き換える
2. パスワード管理アプリで、**16文字以上**のパスフレーズを作って保存する（なくすと復元できません）
3. GitHub のリポジトリ → **Settings → Secrets and variables → Actions → Secrets** → **New repository secret** で2つ登録する
   | Name | Secret |
   | --- | --- |
   | `SUPABASE_DB_URL` | 1の接続文字列 |
   | `BACKUP_PASSPHRASE` | 2のパスフレーズ |
4. **Actions → Monthly backup → Run workflow** で1回動かし、成功して成果物ができることを確かめる

チャットには接続文字列やパスフレーズを貼らないでください。

## 手元に保存するとき

Actions の実行結果のページの **Artifacts** から `competta-backup-YYYYMMDD-HHMM` をダウンロードします（zip の中に `.tar.gz.gpg` が入っています）。手元の非公開の場所に保存してください。

## 復元するとき

PostgreSQL 17 のクライアント（`pg_restore`）と `gpg` が必要です。

```sh
# 1. 復号して展開する（パスフレーズを聞かれる）
gpg -d competta-backup-YYYYMMDD-HHMM.tar.gz.gpg > backup.tar.gz
tar xzf backup.tar.gz            # app.dump と auth_users.dump が出てくる

# 2. 主催者のログイン情報を戻す（app.organizers が参照しているので先に）
pg_restore -d "$SUPABASE_DB_URL" --no-owner --no-privileges --data-only auth_users.dump

# 3. app スキーマを戻す（空のデータベースに戻す場合）
pg_restore -d "$SUPABASE_DB_URL" --no-owner --no-privileges app.dump

# 4. 権限と毎日の自動削除の設定を付け直すため、SQL Editor で supabase/schema.sql を実行する
```

- 既存のデータベースの一部だけを戻すときは、いきなり本番に戻さず、まず別の Supabase プロジェクトやローカルの PostgreSQL に戻して中身を確かめてください。
- 復元したあとは、`select count(*) from app.competitions;` などで件数を確かめます。
