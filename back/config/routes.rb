# frozen_string_literal: true

Rails.application.routes.draw do
  namespace :api do
    namespace :v1 do
      # 認証関連
      resources :users, only: %i[create]
      resource :user, only: %i[show update destroy]
      post 'sessions', to: 'sessions#create'
      delete 'sessions', to: 'sessions#destroy'
      get 'auth/verify', to: 'auth#verify'
      post 'auth/refresh', to: 'auth#refresh'
      get 'auth/google', to: 'auth#google'
      get 'auth/google/callback', to: 'auth#google_callback'
      post 'auth/reset-password', to: 'password_resets#request_reset'
      post 'auth/reset-password/confirm', to: 'password_resets#confirm_reset'
      post 'auth/confirm-email', to: 'email_confirmations#confirm'
      post 'auth/confirm-email/resend', to: 'email_confirmations#resend'
      post 'auth/confirm-email-change', to: 'email_confirmations#confirm_change'

      # 家計簿管理
      resources :transactions, only: %i[index create update destroy] do # 取引関連
        collection do
          get :monthly_summary # 月ごとの収入・支出（ダッシュボードの月次推移・カワウソの気分）
        end
      end
      resources :savings_goals, only: %i[index create update destroy] do # 貯金目標関連
        member do
          post :deposit # 積み立て（今の金額にサーバー側で足す）
        end
      end
      resources :achievements, only: %i[index show] # 実績関連（進捗はサーバー側の判定でのみ変わる）
      resources :budgets, only: %i[index create update] do # 予算関連（削除不可・update で上書き運用）
        collection do
          get :current
        end
      end

      # 掲示板管理
      resources :posts do
        member do
          post 'increment_views'
          # いいね関連
          post 'like', to: 'likes#create_post_like'
          post 'unlike', to: 'likes#destroy_post_like'
        end
        # コメント関連
        resources :comments, only: %i[index create update destroy] do
          member do
            # いいね関連
            post 'like', to: 'likes#create_comment_like'
            post 'unlike', to: 'likes#destroy_comment_like'
          end
        end
        # ブックマーク関連
        resource :bookmark, only: %i[create destroy]
      end

      # お問い合わせ
      resources :contacts, only: %i[create]

      # ヘルスチェック
      get 'health', to: 'health#index'
    end
  end
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get 'up' => 'rails/health#show', as: :rails_health_check

  # Defines the root path route ("/")
  # root "posts#index"
end
