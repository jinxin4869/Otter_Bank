# Architecture — Otter Bank

> システム構成・データの流れ・技術選定の理由をまとめる。
> 「何を作るか」は [PRD.md](./PRD.md)、見た目のルールは [DESIGN-SYSTEM.md](./DESIGN-SYSTEM.md) を参照。

最終更新: 2026-09-29

---

## 1. 全体像

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js クライアント<br/>React 19 + TypeScript]
  end
  subgraph Vercel
    NX[Next.js 16<br/>App Router]
  end
  subgraph Render
    API[Rails 8.1 API<br/>Puma]
  end
  subgraph Neon
    DB[(PostgreSQL 16)]
  end
  Google[Google OAuth2]
  SMTP[メール送信]
  Uptime[UptimeRobot]

  UI -- HTML/JS --> NX
  UI -- "REST JSON /api/v1<br/>Authorization: Bearer" --> API
  UI -- "refresh_token<br/>(HttpOnly Cookie)" --> API
  API --> DB
  API <--> Google
  API --> SMTP
  Uptime -- "GET /up（5 分ごと）" --> API
```

- **モノレポ**: `front/`（Next.js）と `back/`（Rails API）の 2 アプリ。ルートの `package.json` は husky + lint-staged のみ
- **通信**: ブラウザから Rails API へ直接 `fetch`（CORS 許可）。URL は `getApiUrl()`（`front/src/lib/api-client.ts`）が環境変数から決定
- **デプロイ**: フロント = Vercel / バック = Render（`render.yaml`）/ DB = Neon（接続先は `DATABASE_URL`）。いずれも無料プラン。構成の理由は §7（※ #428 の移行が終わるまで、DB は Render Postgres のまま）
- **ローカル**: `compose.yml` で front(4000) / back(3000) / db(5433) を起動

## 2. ディレクトリ構成

```
Otter_Bank/
├── front/                     Next.js 16 (App Router)
│   └── src/
│       ├── app/<route>/       ページ。専用コンポーネントは _components/ に置く
│       ├── components/        複数ページで共有するコンポーネント
│       │   └── ui/            shadcn/ui（Radix ベース）
│       ├── hooks/             useAuth, useAchievements
│       ├── lib/               api-client.ts（fetch ラッパー）/ api.ts（エンドポイント定義）/ schemas（zod）
│       └── types/             API 型とフロント内部型
├── back/                      Rails 8.1 API モード
│   ├── app/controllers/api/v1/   REST コントローラー
│   ├── app/controllers/concerns/ ExceptionHandler, PostLookup, AchievementJson
│   ├── app/models/
│   ├── app/services/          AchievementService, JsonWebToken
│   ├── app/mailers/           パスワードリセット・問い合わせ確認
│   └── spec/                  RSpec（request / model / concern）
├── docs/                      PRD・アーキテクチャ・デザインシステム・ER 図
└── .github/workflows/ci.yml   CI
```

## 3. フロントエンド

| 関心事 | 採用技術 | 備考 |
|---|---|---|
| フレームワーク | Next.js 16 App Router | 現状ほぼ全ページが `"use client"`。SSR/RSC はほぼ未活用 |
| UI | shadcn/ui + Radix UI + Tailwind CSS 4 | トークンは `globals.css`。詳細は DESIGN-SYSTEM.md |
| フォーム | react-hook-form + zod | スキーマは `src/lib/schemas` |
| グラフ | recharts | `next/dynamic({ ssr: false })` で遅延ロード |
| 通知 | sonner | |
| テーマ | next-themes | `class` 戦略でライト/ダーク |
| テスト | Jest + Testing Library | `__tests__/` 配下 |

**API 呼び出しの流れ**: ページ → `api.ts` の関数 → `apiRequest()`（`api-client.ts`）→ `fetch`。
`res.ok` 判定・エラー整形（`api-error.ts`）はこの層に集約する。

**認証状態**: `useAuth` が一元管理。アクセストークンは `localStorage`、リフレッシュトークンは HttpOnly Cookie。
トークン検証で `token_expired` が返ったら `refreshAccessToken()` で 1 回だけ更新を試みる（リフレッシュトークンは使い捨てなので、同時に期限切れを検知しても in-flight の Promise を共有して 1 回に抑える）。

## 4. バックエンド

### 4.1 リクエスト処理

```
Rack::Attack（レート制限）→ Rack::Cors → ApplicationController#authorize_request
  → 各コントローラー（current_api_v1_user でスコープ）
  → 副作用は AchievementService へ（begin/rescue で本体処理から隔離）
  → インラインの *_json メソッドで JSON を組み立てて render
  ↳ 例外は ExceptionHandler concern が rescue_from で日本語エラーに変換
```

### 4.2 認証

| 項目 | 仕様 |
|---|---|
| アクセストークン | JWT（HS256 をコードで固定し、他のアルゴリズムは拒否）、payload は `user_id` のみ、有効期限 30 分、`Authorization: Bearer`。署名鍵は環境変数 `JWT_SECRET` のみ（credentials は使わない） |
| リフレッシュトークン | ランダム値のダイジェストを `refresh_tokens` に保存、14 日、HttpOnly Cookie。使用時に行ロック → 失効 → 再発行（ローテーション）。パスワードのリセット・変更時はそのユーザーの全トークンを失効（変更した端末には新しいトークンを発行。発行済みのアクセストークンは失効できないため最大 30 分は有効） |
| Google ログイン | OmniAuth → `/auth/google/callback` → `oauth_providers(provider, uid)` でユーザーと紐付け。開始は GET（POST だけにすると、別 origin のフロントから Rails の CSRF トークンを送れずログインできない。攻撃者のアカウントに入らせる型の攻撃は callback の `state` の検証で防いでいる） |
| パスワードリセット | トークンは DB に SHA-256 のハッシュで保存し、平文はメールだけ。有効期限 2 時間。確定時は文字列以外・空のパスワードを 422 にする（`has_secure_password` は `nil` で digest を消すため。モデルでも更新で digest が消えるのを防ぐ） |
| ゲスト | なし（共有アカウント方式の API は #443 で削除。一時ユーザー方式で作り直す。PRD §9） |
| 公開エンドポイント | 各コントローラーの `skip_before_action :authorize_request, only: [...]` で明示（GET 系と登録・ログインのみ） |
| 管理者 | `users.admin`（既定 false）。他人の投稿・コメントを削除できる（編集は本人のみ）。付与は `rails runner` のみで API からは変更不可。削除時は ID だけをログに残す |

### 4.3 主要エンドポイント

| 領域 | エンドポイント |
|---|---|
| 認証 | `POST /users` `GET/PATCH/DELETE /user` `POST/DELETE /sessions` `GET /auth/verify` `POST /auth/refresh` `GET /auth/google(/callback)` `POST /auth/reset-password(/confirm)` |
| 家計 | `/transactions`（一覧は `start_date` `end_date` で期間を指定し、上限 500 件・超えたら `has_more`。+ `GET /transactions/monthly_summary?months=6`）`/savings_goals`（+ `POST /savings_goals/:id/deposit`。積み立てはサーバー側で足す）`/budgets`（+ `GET /budgets/current`。今月の予算・支出と、前の予算額を返す）`/achievements` |
| 掲示板 | `/posts`（+ `increment_views` `like` `unlike`）`/posts/:id/comments`（+ `like` `unlike`）`/posts/:id/bookmark`。`GET /posts` は `page` `per` `q` `search_categories[]` `category` `categories[]` `sort`（latest / popular / comments）・`bookmarked`（自分のブックマークのみ。要ログイン）を受け、全投稿を対象に検索・並び替えてからページングする |
| その他 | `POST /contacts` `GET /health` |

すべて `/api/v1` 配下。正確な一覧は `bin/rails routes` を正とする。

### 4.4 データモデル

ER 図: [ER.drawio.png](./ER.drawio.png)

```
users ─┬─< transactions        (transaction_type: 'income' | 'expense' の string 列)
       ├─< budgets             (year, month ごとの予算額)
       ├─< savings_goals
       ├─< achievements        (category / tier は integer enum)
       ├─< refresh_tokens
       ├─< oauth_providers     (provider, uid)
       ├─< posts ─┬─< comments
       │          ├─< post_categories >── categories
       │          └─< bookmarks
       └─< likes               (likeable: Post | Comment のポリモーフィック)
contacts                       (ユーザーと非連携)
```

- `likes_count` / `comments_count` / `views_count` はカウンターキャッシュ
- 集計・ストリーク計算は `transactions.date` 基準（`created_at` は使わない）

### 4.5 実績システム

`AchievementService`（`back/app/services/achievement_service.rb`）が唯一の窓口。

1. ユーザー作成時に 20 件の実績レコードを作成（`original_achievement_id` で種類を識別）
2. 取引作成・投稿作成・いいね獲得などのコントローラーから `AchievementService.new(user).<イベント>` を呼ぶ
3. 進捗更新で `progress >= progress_target` になったら解除し、レスポンスの `newly_unlocked_achievements` で返す（取引・予算・貯金目標の登録と更新、積み立て、`GET /budgets/current`）。予算内に収めた実績は月が終わってから決まり、定期実行の仕組みは無いので、`GET /budgets/current`（ダッシュボードを開いたとき）でも判定する
4. フロントは解除モーダルを表示

実績の定義は現状サービス内のハードコード。ID を追加したら同ファイル内の全 `case` 分岐に反映すること。

## 5. 品質・運用

| 項目 | 内容 |
|---|---|
| CI（GitHub Actions） | back: Brakeman（警告で落とす）/ RuboCop / RSpec（PostgreSQL サービス）/ 本番 Docker イメージのビルドと production 設定での起動確認、front: `npm audit --omit=dev --audit-level=high` / ESLint / tsc / Jest / next build。Action はコミット SHA で固定し（バージョンはコメント）、`permissions` は `contents: read` と `pull-requests: read` |
| pre-commit | husky + lint-staged（RuboCop・ESLint --fix） |
| 依存更新 | Dependabot（bundler・npm の front とルート・docker の back と front・docker-compose・github-actions）。パッチ・マイナーは CI が通れば自動マージ、メジャーと GitHub Actions の更新は手で判断する（§8 ADR-003）。node / ruby / postgres のイメージのメジャーは `ignore` し、engines・`.ruby-version`・Gemfile と合わせて手で上げる |
| ランタイム | Node.js は `front/package.json` の `engines.node`（`24.x`）が正。CI（`node-version-file`）と Vercel はこの値を読む。`front/Dockerfile` のタグは別に合わせる。Ruby は `back/.ruby-version` と Gemfile |
| レート制限 | `login/ip` 5回/分、`signup/ip` 10回/時、`password_reset/ip` 5回/時、`email_confirmation/ip` 10回/時、`contact/ip` 3回/時、`posts/ip` `comments/ip` 各 10回/分、`views/ip` `likes/ip` `refresh/ip` 各 30回/分、`OAuth/ip` 10回/分。パスは `Rack::Attack.route_path` で末尾の拡張子（`.json`）と `/` を除いてから判定する（除かないと `.json` を付けるだけで回避できる） |
| セキュリティヘッダ | `front/next.config.ts` で全ページに CSP・`X-Frame-Options: DENY`・`nosniff`・`Referrer-Policy`・`Permissions-Policy`・HSTS を付ける（§9 ADR-004）。外部のスクリプト・画像・通信先を足すときは CSP も直す |
| リポジトリ保護 | ruleset「main を保護する」（PR 必須・承認数 0・CI の 5 ジョブ必須・force push と削除の禁止）。secret scanning と push protection、Dependabot alerts と security updates、Private vulnerability reporting を有効化。報告方法は [SECURITY.md](./SECURITY.md)（GitHub は docs/ 配下でもセキュリティポリシーとして認識する） |
| 文字数上限 | 投稿のタイトル 100・本文 5,000、コメント 1,000、お問い合わせ内容 5,000（モデルの `*_MAX_LENGTH` と `front/src/lib/text-limits.ts` を揃える） |
| 監視 | UptimeRobot が `GET /up` を 5 分ごとに叩く（Render のスリープ防止。落ちたときはメールで通知）。ほかに `GET /api/v1/health`。エラートラッキングなし |

---

## 6. 技術選定の評価（ADR-001: バックエンドを Rails のまま維持する）

**ステータス**: 採用（2026-09-26）

### 問い

フロントが TypeScript なので、バックエンドも TypeScript（Next.js 一体型 / Hono / NestJS など）に変えるべきか。

### 検討した選択肢

| 選択肢 | 良い点 | 悪い点 |
|---|---|---|
| **A. Rails API を維持**（採用） | 動いていてテストもある。認証・レート制限・メール・マイグレーションが揃っている。RuboCop・RSpec の運用も Rails 前提で整っている | 言語が 2 つ。フロントと型を共有できない。Render 無料プランのコールドスタート |
| B. Next.js に統合（Route Handlers + Prisma/Drizzle + Auth.js） | 1 言語・1 デプロイ・型共有。CORS 不要 | 認証・リフレッシュ・レート制限・実績・メール・全テストの作り直し。Vercel の関数実行時間や DB 接続数の考慮が必要 |
| C. TS の独立 API（Hono / NestJS） | 1 言語で型共有しつつ API を分離できる | B と同じく全面書き直し。Rails より「自分で組む」部分が多い |
| D. Go / Python 等 | 性能・学習目的 | このアプリの規模では性能は課題でなく、得るものが少ない |

### 判断理由

- **ボトルネックは言語ではない**。API はコントローラー合計 約 1,500 行の CRUD 中心で、Rails が最も得意な領域
- 書き直しのコスト（認証まわりの安全性の再検証を含む）に対して、ユーザーが得る価値がない
- 実際の UX 課題は **コールドスタート** と **フロントの巨大ページ**（`dashboard/page.tsx` 730 行、`board/page.tsx` 573 行）であり、言語変更では解決しない
- 型共有の欲求は、OpenAPI スキーマ → TS 型生成で Rails のまま満たせる

### 見直す条件

- リアルタイム機能・SSR でのデータ取得を本格化し、フロントと API の境界を減らしたくなったとき → B を再検討
- 開発者が増え、Ruby を書ける人がいなくなったとき

### 維持する代わりにやること（スリム化）

「今のフレームワークは必要か / 余計な機能は」への回答。Rails 自体は必要だが、読み込んでいて使っていない部分がある。

| 対象 | 現状 | 推奨 |
|---|---|---|
| `require 'rails/all'` | Action Cable / Active Storage / Action Text / Action Mailbox も読み込む（いずれも未使用） | 必要なフレームワークだけを個別 `require` する（active_record / action_controller / action_mailer / active_job）。`app/channels/` と active_storage 設定を削除 |
| Active Job | アダプタ未指定（プロセス内 `:async`）。再起動でメール送信ジョブが消える | `solid_queue` を入れるか、送信件数が少ない今は `deliver_now` にする |
| `oauth_providers.access_token / refresh_token / expires_at` | 保存していない（保存すべきでもない） | 列を削除 |
| ~~ルートの `Gemfile.lock`~~ | 対応済み（2026-10-23）: Rails 8.0.1 時代の残骸だったので削除 | — |
| ~~`front/tailwind.config.ts` と `tailwindcss-animate`~~ | 対応済み（2026-09-27）: container 設定を `globals.css` に移して削除 | — |
| `@shadcn/ui`（devDependency） | 旧 CLI パッケージ。コードからは未参照 | 削除（コンポーネント追加は `npx shadcn@latest add`） |
| `eslint-config-next@15` | `next@16` とメジャーがずれている。16 系は flat config を直接提供し（`FlatCompat` 経由だと循環参照のエラー）、react-hooks の新ルール（`set-state-in-effect` など）で既存コードに 11 件のエラーが出る（2026-10-23 時点） | 16 系に揃える。設定を flat config に書き換え、11 件を直してから上げる |
| `next.config.ts` の `rewrites` | フロントは API を直接叩いているため未使用の経路 | 使わないなら削除（残すならどちらかに統一） |

### 優先度の高い改善（言語変更より効果が大きいもの）

1. **コールドスタート対策**: 対応中（#428）。UptimeRobot の定期アクセスで Render を起こしておき、スリープを軽減する（§7）
2. **巨大ページの分割**: `dashboard` / `board` を `_components/` に分割し、データ取得をカスタムフックへ
3. **API の型共有**: `rswag` 等で OpenAPI を出力し `openapi-typescript` で `front/src/types` を生成
4. **エラートラッキング**: Sentry 等（無料枠）を front/back に導入
5. **ゲストの個別化**: PRD §9 参照

---

## 7. ホスティング構成（ADR-002: DB だけ Neon に移し、API は Render の無料プランに残す）

**ステータス**: 採用（2026-09-29）/ 移行作業は #428

### 問い

Render の無料プランで API と DB を動かしているが、無料プランのまま続けられるか。

Render の無料プランは、**Web サービスには期限がない**（15 分アクセスがないとスリープし、次のアクセスで起動に数十秒かかる）一方、**Postgres は作成から 30 日で期限切れ**になる。困っているのは DB の期限切れだけ。

### 検討した選択肢

| 対象 | 選択肢 | 評価 |
|---|---|---|
| API | **Render 無料のまま**（採用） | 期限なし。`render.yaml` がそのまま使える。月 750 時間の枠で 1 サービスを常時起動できる。0.1 CPU / 512MB |
| API | Google Cloud Run | `back/Dockerfile` が使えるが、クレジットカード登録と予算管理が必要 |
| API | Oracle Cloud Always Free + Kamal | OS 更新・バックアップ・SSL をすべて自前で管理する |
| DB | **Neon**（採用） | 素の Postgres。5 分アクセスがなければ自動停止し、次のアクセスで自動復帰。期限なし。ストレージ 0.5GB、計算時間 月 100 CU 時間 |
| DB | Supabase | 認証などの付属機能は不要（認証は Rails で自前）。7 日アクセスがないと一時停止し、手動で再開が必要 |

Fly.io・Railway・Koyeb・Heroku は、新規向けの常時無料プランがないため外した（2026-09 時点）。

### 判断理由と運用上の注意

- **移すのは DB だけ**。production の `database.yml` は `url: ENV['DATABASE_URL']` だけを参照するので、変更は環境変数の差し替えで済む。`DATABASE_URL` はパスワードを含むため、Render のダッシュボードだけで管理する
- **DB のリージョンは Render と同じオレゴン（AWS us-west-2）**。応答速度に効くのはユーザーと DB の距離ではなく、Rails と DB の距離
- **Neon の直接接続 URL（`?sslmode=require`）を使う**。pooled（PgBouncer の transaction モード）だと `prepared_statements: false` 等の設定変更が必要になる。Puma は単一プロセス（`puma.rb` で `workers` を有効にしていない）で、接続数は `RAILS_MAX_THREADS`（既定 5）までなので、プールは不要
- **スリープ対策は UptimeRobot で、DB に触れない `/up` を叩く**。Render は起きたまま、Neon はアクセスがなければ停止できる。DB に触れるエンドポイントを叩き続けると、Neon は最小構成（0.25 CU）でも月約 180 CU 時間になり、無料枠を超える。GitHub Actions の cron は実行が大きく遅れることがあり、15 分以内のアクセスを保証できないので使わない
- UptimeRobot が止まると API はスリープに戻り、最初のアクセスだけ数十秒かかる
- メモリは 512MB。`puma.rb` で `workers` を有効にする場合は、メモリに収まるか確認する

### 見直す条件

- アクセスが増えて 0.1 CPU では応答が遅くなったとき → Render の有料プランか Cloud Run へ
- DB が 0.5GB に近づいた、または計算時間が 100 CU 時間を超えそうなとき → Neon の有料プランへ
- 各サービスの無料枠の条件が変わったとき

移す場合の構成案（API だけ Lightsail、Neon と Vercel は維持）は [aws-lightsail-plan.md](./aws-lightsail-plan.md) に置いてある（未実施）。

## 8. 依存更新の自動マージ（ADR-003: Dependabot のパッチ・マイナーは CI が通れば自動マージする）

**ステータス**: 採用（2026-10-23）/ #498

### 問い

Dependabot の PR が月に十数本たまる。どこまでを人の確認なしにマージしてよいか。

### 判断

| 更新 | 扱い |
|---|---|
| パッチ・マイナー | `.github/workflows/dependabot-auto-merge.yml` が `gh pr merge --auto --merge` で予約し、ruleset で必須にした CI が通ったらマージされる。落ちたら残る |
| メジャーなど（種類を判定できないものを含む） | `needs-manual-review` のラベルとコメントを付けて残す |
| GitHub Actions の更新 | 種類に関係なく手で判断する |

- **自動で閉じない**。閉じるとセキュリティの修正を含む更新を見落とす。ずっと断る更新は PR で `@dependabot ignore` を使うか、`dependabot.yml` の `ignore` に書く
- **GitHub Actions の更新は外部の Action を動かさない**。CI のテストでは中身を確かめられず、`pull_request` は PR 側のワークフローで動くので、更新後の Action がマージ前に書き込み権限つきで実行されてしまう。`dependabot/github_actions/` のブランチでは `fetch-metadata` も使わず、`gh` コマンドでラベルだけを付ける
- 更新の種類は公式の `dependabot/fetch-metadata` で判定する。`pull_request_target` は使わない

### 運用上の注意

- main へのマージは Vercel / Render の本番デプロイにつながる。安全性は CI がどこまで確かめているかに依存する
- CI はパスで絞り込んでいるので、ルートの npm（husky / lint-staged）・`compose.yml`・`front/Dockerfile` の更新はテストのジョブが skipped（合格扱い）のまま自動マージされる。どれも開発用なので許容している
- `GITHUB_TOKEN` によるマージは、main の push のワークフロー（CI）を起動しない（GitHub の仕様）。PR の時点で CI は通っている

### 見直す条件

- 自動マージした更新で本番が壊れたとき → 本番の依存はパッチだけにする、または CI の確認を足す
- 本番に関わる設定（Dockerfile・`render.yaml` など）を Dependabot の対象に足すとき

## 9. セキュリティヘッダ（ADR-004: CSP は nonce なしで付ける）

**ステータス**: 採用（2026-10-23）/ #495

### 問い

JWT を localStorage に置いているので、XSS の被害を抑える CSP を付けたい。Next.js の推奨は nonce を使う方式だが、採るか。

### 判断

- **nonce なしの方式を採る**（Next.js のガイドの「Without Nonces」）。nonce を使うと全ページが動的レンダリングになり、今は静的に配信しているページも毎回サーバーで描画することになる
- そのため `script-src` に `'unsafe-inline'` が残り、インラインスクリプトによる XSS は防げない。防げるのは、外部のスクリプトの読み込み・外部への送信（`connect-src` は自分と API の origin だけ）・埋め込み（`frame-ancestors 'none'`）
- API の origin は `getApiUrl()` と同じ環境変数（`NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_DEV_URL`）からビルド時に決める。`upgrade-insecure-requests` は API が https のときだけ付ける（ローカルの http の API を壊さないため）
- HSTS に `includeSubDomains` は付けない（独自ドメインにしたとき、http のままのサブドメインに 2 年間つながらなくなるため）

### 見直す条件

- 外部のスクリプト・画像・フォント・通信先（分析ツール、外部画像など）を足すとき → `front/next.config.ts` の CSP に origin を足す
- 動的レンダリングが中心になったとき → nonce の方式に切り替える
