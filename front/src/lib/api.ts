import { apiRequest, publicApiRequest } from '@/lib/api-client'
import type { ApiMonthlySummary, ApiTransaction } from '@/types/transaction'
import type { ApiPost, ApiComment, ApiPostsResponse } from '@/types/post'
import type { AchievementResponse, ApiNewlyUnlockedAchievement } from '@/types/achievement'
import type { ApiBudget, ApiCurrentBudget } from '@/types/budget'
import type { ApiSavingsGoal } from '@/types/savings-goal'

// ========== 型定義 ==========

type LoginResponse = {
  token: string
}

type RefreshResponse = {
  token: string
}

type RegisterParams = {
  username: string
  email: string
  password: string
  password_confirmation: string
}

export type TransactionParams = {
  amount: number
  transaction_type: "income" | "expense"
  category: string
  description: string
  date: string
}

export type SavingsGoalParams = {
  title: string
  target_amount: number
  current_amount: number
  deadline: string // "yyyy-MM-dd"
}

type SavedSavingsGoal = { savings_goal: ApiSavingsGoal; newly_unlocked_achievements: ApiNewlyUnlockedAchievement[] }

/** 掲示板一覧の検索・絞り込み・並び替え（サーバー側で全投稿に対して行う） */
export type PostListFilters = {
  q?: string
  // 検索語に一致したカテゴリ（画面のラベルで検索したときの保存値）。q の結果に加える
  searchCategories?: string[]
  // タブで選んだカテゴリ
  category?: string
  // フィルターで選んだカテゴリ（いずれかを含む）
  categories?: string[]
  sort?: string
  // 自分がブックマークした投稿だけ（要ログイン）
  bookmarked?: boolean
}

const postListQuery = (page: number, per: number, filters: PostListFilters): string => {
  const query = new URLSearchParams({ page: String(page), per: String(per) })
  if (filters.q) query.set('q', filters.q)
  filters.searchCategories?.forEach((c) => query.append('search_categories[]', c))
  if (filters.category) query.set('category', filters.category)
  filters.categories?.forEach((c) => query.append('categories[]', c))
  if (filters.sort) query.set('sort', filters.sort)
  if (filters.bookmarked) query.set('bookmarked', 'true')
  return query.toString()
}

export type UpdateUserParams = {
  username?: string
  name?: string
  // 新しいメールアドレス。確認メールのリンクを開くまでは変わらない（current_password が必要）
  email?: string
  current_password?: string
  password?: string
  password_confirmation?: string
}

type CreatePostParams = {
  title: string
  content: string
  category_names: string[]
}

type ContactParams = {
  name: string
  email: string
  subject: string
  message: string
}

// ========== API ==========

export const api = {
  /** 認証 */
  auth: {
    // ログイン・登録の応答はリフレッシュトークンを Set-Cookie で返す。API は別オリジンなので、
    // credentials: 'include' が無いとブラウザが Cookie を捨て、30 分後の更新（refresh）が必ず失敗する
    /** ログイン */
    login: (email: string, password: string) =>
      publicApiRequest<LoginResponse>('/sessions', {
        method: 'POST',
        body: { email, password },
        credentials: 'include',
      }),

    /** ユーザー登録 */
    register: (params: RegisterParams) =>
      publicApiRequest<LoginResponse>('/users', {
        method: 'POST',
        body: { user: params },
        credentials: 'include',
      }),

    /** パスワードリセットメール送信 */
    requestPasswordReset: (email: string) =>
      publicApiRequest<{ message: string }>('/auth/reset-password', {
        method: 'POST',
        body: { email },
      }),

    /** パスワードリセット確定（トークン + 新パスワード） */
    resetPassword: (token: string, password: string) =>
      publicApiRequest<{ message: string }>('/auth/reset-password/confirm', {
        method: 'POST',
        body: { token, password },
      }),

    /** 確認メールのリンクのトークンでメールアドレスを確認済みにする */
    confirmEmail: (token: string) =>
      publicApiRequest<{ message: string }>('/auth/confirm-email', {
        method: 'POST',
        body: { token },
      }),

    /** メールアドレス変更の確認メールのリンクのトークンで、新しいアドレスへ切り替える */
    confirmEmailChange: (token: string) =>
      publicApiRequest<{ message: string }>('/auth/confirm-email-change', {
        method: 'POST',
        body: { token },
      }),

    /** 確認メールを送り直す（登録の有無・確認済みかどうかにかかわらず同じ応答が返る） */
    resendEmailConfirmation: (email: string) =>
      publicApiRequest<{ message: string }>('/auth/confirm-email/resend', {
        method: 'POST',
        body: { email },
      }),

    /** JWT トークンを検証してユーザー情報を取得する（形式は parseAuthUser で検証する）。
     *  期限切れの扱いは useAuth 側で行うため、apiRequest の自動リフレッシュは使わない */
    verify: (token: string) =>
      apiRequest<unknown>('/auth/verify', { token, retryOnExpired: false }),

    /** リフレッシュトークンを使ってアクセストークンを更新する（Cookie 経由） */
    refresh: () =>
      publicApiRequest<RefreshResponse>('/auth/refresh', {
        method: 'POST',
        credentials: 'include',
      }),

    /** ログアウトしてリフレッシュトークンを無効化する（Cookie 経由） */
    logout: (token: string | null) =>
      apiRequest<void>('/sessions', {
        method: 'DELETE',
        token: token ?? undefined,
        credentials: 'include',
      }),
  },

  /** 自分のアカウント */
  user: {
    /** プロフィール・パスワードを更新する（パスワード変更には current_password が必要） */
    update: (token: string, params: UpdateUserParams) =>
      apiRequest<unknown>('/user', {
        method: 'PATCH',
        token,
        body: { user: params },
        // パスワード変更時は他の端末のセッションが失効し、この端末には新しいリフレッシュトークンの Cookie が返る
        credentials: 'include',
      }),

    /** 退会する。リフレッシュトークンの Cookie も消えるので credentials を付ける */
    destroy: (token: string) =>
      apiRequest<void>('/user', { method: 'DELETE', token, credentials: 'include' }),
  },

  /** 取引 */
  transactions: {
    /** 取引一覧を取得する（期間は yyyy-MM-dd。has_more は件数上限で切られたとき true） */
    list: (token: string, range?: { startDate: string; endDate: string }) =>
      apiRequest<{
        transactions: ApiTransaction[]
        has_more?: boolean
        summary?: { total_income: number | string; total_expense: number | string; balance: number | string }
      }>(
        range ? `/transactions?${new URLSearchParams({ start_date: range.startDate, end_date: range.endDate })}` : '/transactions',
        { token }
      ),

    /** 今月を含む直近 months か月の収入・支出（古い月から） */
    monthlySummary: (token: string, months = 6) =>
      apiRequest<ApiMonthlySummary[]>(`/transactions/monthly_summary?${new URLSearchParams({ months: String(months) })}`, {
        token,
      }),

    /** 取引を作成する */
    create: (token: string, params: TransactionParams) =>
      apiRequest<{ transaction: ApiTransaction; newly_unlocked_achievements: ApiNewlyUnlockedAchievement[] }>('/transactions', {
        method: 'POST',
        token,
        body: { transaction: params },
      }),

    /** 取引を更新する */
    update: (token: string, id: string, params: TransactionParams) =>
      apiRequest<{ transaction: ApiTransaction; newly_unlocked_achievements: ApiNewlyUnlockedAchievement[] }>(`/transactions/${id}`, {
        method: 'PATCH',
        token,
        body: { transaction: params },
      }),

    /** 取引を削除する */
    delete: (token: string, id: string) =>
      apiRequest<void>(`/transactions/${id}`, { method: 'DELETE', token }),
  },

  /** 予算 */
  budgets: {
    /** 今月の予算と支出を取得する。先月までの結果で解除された実績も返る */
    current: (token: string) => apiRequest<ApiCurrentBudget>('/budgets/current', { token }),

    /** その月の予算を設定する（1 か月に 1 つ） */
    create: (token: string, params: { year: number; month: number; amount: number }) =>
      apiRequest<{ budget: ApiBudget; newly_unlocked_achievements?: ApiNewlyUnlockedAchievement[] }>('/budgets', {
        method: 'POST',
        token,
        body: { budget: params },
      }),

    /** 予算額を変更する */
    update: (token: string, id: string, amount: number) =>
      apiRequest<{ budget: ApiBudget; newly_unlocked_achievements?: ApiNewlyUnlockedAchievement[] }>(`/budgets/${id}`, {
        method: 'PATCH',
        token,
        body: { budget: { amount } },
      }),
  },

  /** 貯金目標 */
  savingsGoals: {
    list: (token: string) => apiRequest<ApiSavingsGoal[]>('/savings_goals', { token }),

    create: (token: string, params: SavingsGoalParams) =>
      apiRequest<SavedSavingsGoal>('/savings_goals', { method: 'POST', token, body: { savings_goal: params } }),

    update: (token: string, id: string, params: Partial<SavingsGoalParams>) =>
      apiRequest<SavedSavingsGoal>(`/savings_goals/${id}`, { method: 'PATCH', token, body: { savings_goal: params } }),

    /** 積み立てる。今の金額にサーバー側で足すので、画面の金額が古くても前の分は消えない */
    deposit: (token: string, id: string, amount: number) =>
      apiRequest<SavedSavingsGoal>(`/savings_goals/${id}/deposit`, { method: 'POST', token, body: { amount } }),

    delete: (token: string, id: string) => apiRequest<void>(`/savings_goals/${id}`, { method: 'DELETE', token }),
  },

  /** 実績 */
  achievements: {
    /** 実績一覧を取得する */
    list: (token: string) =>
      apiRequest<AchievementResponse>('/achievements', { token }),
  },

  /** お問い合わせ */
  contacts: {
    /** お問い合わせを送信する */
    send: (params: ContactParams) =>
      publicApiRequest<void>('/contacts', {
        method: 'POST',
        body: { contact: params },
      }),
  },

  /** 投稿 */
  posts: {
    /** 投稿一覧を取得する（page: ページ番号, per: 1ページあたりの件数, filters: 検索・絞り込み・並び替え） */
    list: (token: string, page = 1, per = 20, filters: PostListFilters = {}) =>
      apiRequest<ApiPostsResponse>(`/posts?${postListQuery(page, per, filters)}`, { token }),

    /** 投稿を作成する */
    create: (token: string, params: CreatePostParams) =>
      apiRequest<ApiPost>('/posts', {
        method: 'POST',
        token,
        body: { post: params },
      }),

    /** 投稿を更新する */
    update: (token: string, id: string, params: CreatePostParams) =>
      apiRequest<ApiPost>(`/posts/${id}`, {
        method: 'PATCH',
        token,
        body: { post: params },
      }),

    /** 投稿を削除する */
    delete: (token: string, id: string) =>
      apiRequest<void>(`/posts/${id}`, { method: 'DELETE', token }),

    /** 投稿にいいねする */
    like: (token: string, id: string) =>
      apiRequest<void>(`/posts/${id}/like`, { method: 'POST', token }),

    /** 投稿のいいねを取り消す */
    unlike: (token: string, id: string) =>
      apiRequest<void>(`/posts/${id}/unlike`, { method: 'POST', token }),

    /** 投稿をブックマークする */
    bookmark: (token: string, id: string) =>
      apiRequest<void>(`/posts/${id}/bookmark`, { method: 'POST', token }),

    /** 投稿のブックマークを削除する */
    unbookmark: (token: string, id: string) =>
      apiRequest<void>(`/posts/${id}/bookmark`, { method: 'DELETE', token }),

    /** 閲覧数を増加する */
    incrementViews: (token: string, id: string) =>
      apiRequest<void>(`/posts/${id}/increment_views`, { method: 'POST', token }),

    /** コメント */
    comments: {
      /** コメント一覧を取得する */
      list: (token: string, postId: string) =>
        apiRequest<ApiComment[]>(`/posts/${postId}/comments`, { token }),

      /** コメントを投稿する */
      create: (token: string, postId: string, content: string) =>
        apiRequest<ApiComment>(`/posts/${postId}/comments`, {
          method: 'POST',
          token,
          body: { comment: { content } },
        }),

      /** コメントを削除する（本人か管理者） */
      delete: (token: string, postId: string, commentId: string) =>
        apiRequest<void>(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE', token }),

      /** コメントにいいねする */
      like: (token: string, postId: string, commentId: string) =>
        apiRequest<void>(`/posts/${postId}/comments/${commentId}/like`, {
          method: 'POST',
          token,
        }),

      /** コメントのいいねを取り消す */
      unlike: (token: string, postId: string, commentId: string) =>
        apiRequest<void>(`/posts/${postId}/comments/${commentId}/unlike`, {
          method: 'POST',
          token,
        }),
    },
  },
}
