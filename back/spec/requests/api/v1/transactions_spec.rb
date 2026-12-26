# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::Transactions', type: :request do
  let(:user) { create(:user) }
  let(:token) { JsonWebToken.encode(user_id: user.id) }
  let(:headers) { { 'Authorization' => "Bearer #{token}" } }

  describe 'GET /api/v1/transactions' do
    before do
      create(:transaction, user: user, amount: 5000, transaction_type: :income, description: '給料', category: '給与',
                           date: Date.current)
      create(:transaction, user: user, amount: 1000, transaction_type: :expense, description: '食費', category: '食費',
                           date: Date.current)
      create(:transaction, user: user, amount: 3000, transaction_type: :income, description: '先月の給料', category: '給与',
                           date: 1.month.ago)
    end

    it '期限切れトークンでは token_expired コード付きの 401 を返す（フロントの自動更新の判断に使う）' do
      expired_token = JsonWebToken.encode({ user_id: user.id }, 1.second.ago)
      get '/api/v1/transactions', headers: { 'Authorization' => "Bearer #{expired_token}" }
      expect(response).to have_http_status(:unauthorized)
      expect(response.parsed_body['code']).to eq('token_expired')
    end

    it '認証済みユーザーの取引一覧を返す' do
      get '/api/v1/transactions', headers: headers
      expect(response).to have_http_status(:ok)
      json = response.parsed_body
      expect(json['transactions'].length).to eq(3)
      expect(json['summary']).to include('total_income', 'total_expense', 'balance')
    end

    it '期間フィルタが機能する' do
      get '/api/v1/transactions',
          params: { start_date: Date.current.beginning_of_month, end_date: Date.current.end_of_month }, headers: headers
      expect(response).to have_http_status(:ok)
      json = response.parsed_body
      expect(json['transactions'].length).to eq(2)
    end

    it 'タイプフィルタが機能する' do
      get '/api/v1/transactions', params: { transaction_type: 'income' }, headers: headers
      expect(response).to have_http_status(:ok)
      json = response.parsed_body
      expect(json['transactions'].length).to eq(2)
    end

    it 'サマリーがフィルタ後の値を反映する' do
      get '/api/v1/transactions', params: { transaction_type: 'income' }, headers: headers
      json = response.parsed_body
      expect(json['summary']['total_expense'].to_f).to eq(0)
    end

    it '未認証ではアクセスできない' do
      get '/api/v1/transactions'
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'POST /api/v1/transactions' do
    let(:valid_params) do
      { transaction: { amount: 2000, transaction_type: 'expense', description: '交通費', category: '交通',
                       date: Date.current } }
    end

    it '取引を作成できる' do
      expect do
        post '/api/v1/transactions', params: valid_params, headers: headers
      end.to change(Transaction, :count).by(1)
      expect(response).to have_http_status(:created)
    end

    it 'レスポンスに transaction と newly_unlocked_achievements が含まれる' do
      post '/api/v1/transactions', params: valid_params, headers: headers
      json = response.parsed_body
      expect(json).to include('transaction', 'newly_unlocked_achievements')
      expect(json['newly_unlocked_achievements']).to be_an(Array)
    end

    it '不正なパラメータではエラーを返す' do
      post '/api/v1/transactions', params: { transaction: { amount: nil } }, headers: headers
      expect(response).to have_http_status(:unprocessable_content)
    end

    # フロントは「詳細 (任意)」と表示しているため、空でも登録できる必要がある（issue #392）
    it '詳細が空文字でも取引を作成できる' do
      params = { transaction: { amount: 2000, transaction_type: 'expense', description: '', category: '交通',
                                date: Date.current } }
      expect do
        post '/api/v1/transactions', params: params, headers: headers
      end.to change(Transaction, :count).by(1)
      expect(response).to have_http_status(:created)
    end

    it '詳細を送らなくても取引を作成できる' do
      params = { transaction: { amount: 2000, transaction_type: 'expense', category: '交通',
                                date: Date.current } }
      expect do
        post '/api/v1/transactions', params: params, headers: headers
      end.to change(Transaction, :count).by(1)
      expect(response).to have_http_status(:created)
    end

    context '実績連携' do
      it '収入取引を作成すると初めての貯金実績が解除される' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 5000, transaction_type: 'income', description: '給料', category: '給与',
                                      date: Date.current } },
             headers: headers

        expect(response).to have_http_status(:created)
        first_savings = user.achievements.find_by(original_achievement_id: 'first_savings')
        expect(first_savings.reload.unlocked).to be true
      end

      it '実績が解除されるとレスポンスの newly_unlocked_achievements に含まれる' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 5000, transaction_type: 'income', description: '給料', category: '給与',
                                      date: Date.current } },
             headers: headers

        json = response.parsed_body
        unlocked = json['newly_unlocked_achievements']
        expect(unlocked).not_to be_empty
        expect(unlocked.first).to include('id', 'title', 'description', 'tier', 'category', 'reward')
      end

      it '新たに解除された実績は解除モーダルに必要な項目だけを返す' do
        params = { transaction: { amount: 5000, transaction_type: 'income', description: '給料', category: '給料',
                                  date: Date.current } }
        post '/api/v1/transactions', params: params, headers: headers
        unlocked = response.parsed_body['newly_unlocked_achievements']
        expect(unlocked).not_to be_empty
        expect(unlocked).to all(satisfy { |a| a.keys.sort == %w[category description id image_url reward tier title] })
      end

      it '実績が解除されない場合は newly_unlocked_achievements が空配列になる' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 1000, transaction_type: 'expense', description: '食費', category: '食費',
                                      date: Date.current } },
             headers: headers

        json = response.parsed_body
        expect(json['newly_unlocked_achievements']).to eq([])
      end

      it '収入取引を作成するとマイルストーン実績の進捗が更新される' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 5000, transaction_type: 'income', description: '給料', category: '給与',
                                      date: Date.current } },
             headers: headers

        milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_5000')
        expect(milestone.reload.unlocked).to be true
      end

      it '支出を作成すると貯金の実績の進捗が下がる' do
        create(:transaction, user: user, amount: 4000, transaction_type: :income)
        AchievementService.new(user).update_savings_achievements

        post '/api/v1/transactions',
             params: { transaction: { amount: 1000, transaction_type: 'expense', category: 'food',
                                      date: Date.current } },
             headers: headers

        milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_5000')
        expect(milestone.reload.progress).to eq(3000)
      end

      it '支出だけでも 3 日続けて記録すると連続記録の実績が解除され、レスポンスで知らせる' do
        [2, 1].each { |n| create(:transaction, user: user, transaction_type: :expense, date: Date.current - n.days) }

        post '/api/v1/transactions',
             params: { transaction: { amount: 500, transaction_type: 'expense', category: 'food',
                                      date: Date.current } },
             headers: headers

        expect(response.parsed_body['newly_unlocked_achievements'].pluck('title')).to eq(['継続は力なり'])
      end

      it '支出だけを作成しても初めての貯金は解除されない' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 1000, transaction_type: 'expense', description: '食費', category: '食費',
                                      date: Date.current } },
             headers: headers

        expect(response).to have_http_status(:created)
        first_savings = user.achievements.find_by(original_achievement_id: 'first_savings')
        expect(first_savings.reload.unlocked).to be false
      end

      it '投資カテゴリの収入取引を作成すると investment_debut が解除される' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 10_000, transaction_type: 'income', category: 'investment',
                                      description: '投資', date: Date.current } },
             headers: headers

        expect(response).to have_http_status(:created)
        achievement = user.achievements.find_by(original_achievement_id: 'investment_debut')
        expect(achievement.reload.unlocked).to be true
      end

      it '投資以外のカテゴリの収入取引では investment_debut は解除されない' do
        post '/api/v1/transactions',
             params: { transaction: { amount: 10_000, transaction_type: 'income', category: 'salary',
                                      description: '給料', date: Date.current } },
             headers: headers

        achievement = user.achievements.find_by(original_achievement_id: 'investment_debut')
        expect(achievement.reload.unlocked).to be false
      end

      context '予算実績' do
        let!(:budget) do
          create(:budget, user: user, year: Date.current.year, month: Date.current.month, amount: 50_000)
        end

        it '支出が予算内のとき budget_keeper_month が解除される' do
          achievement = user.achievements.find_by(original_achievement_id: 'budget_keeper_month')
          post '/api/v1/transactions',
               params: { transaction: { amount: 10_000, transaction_type: 'expense', category: '食費',
                                        description: '食費', date: Date.current } },
               headers: headers
          expect(achievement.reload.unlocked).to be true
        end

        it '支出が予算を超えたとき budget_keeper_month は解除されない' do
          achievement = user.achievements.find_by(original_achievement_id: 'budget_keeper_month')
          post '/api/v1/transactions',
               params: { transaction: { amount: 60_000, transaction_type: 'expense', category: '食費',
                                        description: '食費', date: Date.current } },
               headers: headers
          expect(achievement.reload.unlocked).to be false
        end
      end
    end
  end

  describe 'GET /api/v1/transactions の件数上限' do
    before { stub_const('Api::V1::TransactionsController::MAX_TRANSACTIONS', 2) }

    it '上限を超えると上限件数だけ返して has_more を true にし、合計は期間全体で出す' do
      create_list(:transaction, 3, user: user, amount: 100, transaction_type: :expense, date: Date.current)
      get '/api/v1/transactions', headers: headers
      json = response.parsed_body
      expect(json['transactions'].length).to eq(2)
      expect(json['has_more']).to be true
      expect(json['summary']['total_expense'].to_f).to eq(300.0)
    end

    it '上限以内なら has_more は false' do
      create_list(:transaction, 2, user: user, date: Date.current)
      get '/api/v1/transactions', headers: headers
      expect(response.parsed_body['has_more']).to be false
    end
  end

  describe 'GET /api/v1/transactions/monthly_summary' do
    before do
      travel_to Date.new(2026, 9, 15)
      create(:transaction, user: user, amount: 3000, transaction_type: :income, date: Date.new(2026, 9, 1))
      create(:transaction, user: user, amount: 500, transaction_type: :expense, date: Date.new(2026, 9, 30))
      create(:transaction, user: user, amount: 800, transaction_type: :expense, date: Date.new(2026, 7, 10))
      create(:transaction, user: user, amount: 9999, transaction_type: :income, date: Date.new(2026, 3, 31)) # 範囲外
      create(:transaction, user: create(:user), amount: 7777, transaction_type: :income, date: Date.new(2026, 9, 1))
    end

    it '今月を含む直近 6 か月の収入・支出を古い月から返し、取引の無い月も 0 で返す' do
      get '/api/v1/transactions/monthly_summary', headers: headers
      expect(response).to have_http_status(:ok)
      json = response.parsed_body
      expect(json.pluck('month')).to eq(%w[2026-04 2026-05 2026-06 2026-07 2026-08 2026-09])
      # 取引の有無で型が変わらないよう、金額は数値で返す
      expect(json.last).to include('income' => 3000.0, 'expense' => 500.0)
      expect(json.find { |m| m['month'] == '2026-07' }['expense']).to eq(800.0)
      expect(json.find { |m| m['month'] == '2026-05' }).to include('income' => 0.0, 'expense' => 0.0)
    end

    it 'months で月数を変えられ、上限は 24 か月' do
      get '/api/v1/transactions/monthly_summary', params: { months: 2 }, headers: headers
      expect(response.parsed_body.pluck('month')).to eq(%w[2026-08 2026-09])

      get '/api/v1/transactions/monthly_summary', params: { months: 100 }, headers: headers
      expect(response.parsed_body.length).to eq(24)
    end

    it '未認証ではアクセスできない' do
      get '/api/v1/transactions/monthly_summary'
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'PATCH /api/v1/transactions/:id - 実績連携' do
    let!(:income_transaction) do
      create(:transaction, user: user, amount: 1000, transaction_type: :income, description: '給料', category: '給与',
                           date: Date.current)
    end

    it '収入取引を更新するとマイルストーン実績が再計算される' do
      patch "/api/v1/transactions/#{income_transaction.id}",
            params: { transaction: { amount: 30_000 } },
            headers: headers

      expect(response).to have_http_status(:ok)
      milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_30000')
      expect(milestone.reload.unlocked).to be true
    end

    it '種別を収入から支出に変えるとマイルストーンの進捗が下がる' do
      milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_5000')
      milestone.update!(progress: 1000)

      patch "/api/v1/transactions/#{income_transaction.id}",
            params: { transaction: { transaction_type: 'expense' } },
            headers: headers

      expect(response).to have_http_status(:ok)
      expect(milestone.reload.progress).to eq(0)
    end

    it '種別を支出から収入に変えるとマイルストーンの進捗が上がる' do
      expense = create(:transaction, user: user, amount: 2000, transaction_type: :expense, category: '食費',
                                     date: Date.current)
      milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_5000')

      patch "/api/v1/transactions/#{expense.id}", params: { transaction: { transaction_type: 'income' } },
                                                  headers: headers

      expect(response).to have_http_status(:ok)
      expect(milestone.reload.progress).to eq(3000) # 既存の収入 1000 + 収入に変えた 2000（支出は残らない）
    end

    it '支出の金額と日付を変えると、貯金と連続記録の進捗が変わる' do
      expense = create(:transaction, user: user, amount: 200, transaction_type: :expense, date: Date.current - 1.day)
      milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_5000')
      streak = user.achievements.find_by(original_achievement_id: 'streak_3_days')

      patch "/api/v1/transactions/#{expense.id}", params: { transaction: { amount: 700 } }, headers: headers
      expect([milestone.reload.progress, streak.reload.progress]).to eq([300, 2])

      patch "/api/v1/transactions/#{expense.id}",
            params: { transaction: { date: (Date.current - 5.days).to_s } }, headers: headers
      expect(streak.reload.progress).to eq(1)
    end

    it '収入の日付を過去に移すと連続記録の進捗が下がる' do
      create(:transaction, user: user, amount: 500, transaction_type: :income, category: '給与',
                           date: Date.current - 1.day)
      streak = user.achievements.find_by(original_achievement_id: 'streak_3_days')
      streak.update!(progress: 2)

      patch "/api/v1/transactions/#{income_transaction.id}",
            params: { transaction: { date: (Date.current - 10.days).to_s } }, headers: headers

      expect(response).to have_http_status(:ok)
      expect(streak.reload.progress).to eq(1) # 昨日の 1 件だけが連続として残る
    end

    it 'レスポンスに transaction と newly_unlocked_achievements が含まれる' do
      patch "/api/v1/transactions/#{income_transaction.id}",
            params: { transaction: { amount: 30_000 } },
            headers: headers

      json = response.parsed_body
      expect(json).to include('transaction', 'newly_unlocked_achievements')
      expect(json['newly_unlocked_achievements']).to be_an(Array)
    end

    it '更新で実績が解除されるとレスポンスの newly_unlocked_achievements に含まれる' do
      patch "/api/v1/transactions/#{income_transaction.id}",
            params: { transaction: { amount: 30_000 } },
            headers: headers

      json = response.parsed_body
      unlocked = json['newly_unlocked_achievements']
      expect(unlocked).not_to be_empty
      expect(unlocked.first).to include('id', 'title', 'description', 'tier', 'category', 'reward')
    end
  end

  describe 'PATCH /api/v1/transactions/:id' do
    let!(:transaction) do
      create(:transaction, user: user, amount: 1000, transaction_type: :expense, description: '食費', category: '食費',
                           date: Date.current)
    end

    it '自分の取引を更新できる' do
      patch "/api/v1/transactions/#{transaction.id}", params: { transaction: { amount: 1500 } }, headers: headers
      expect(response).to have_http_status(:ok)
      expect(transaction.reload.amount.to_f).to eq(1500.0)
    end

    it '他のユーザーの取引にはアクセスできない' do
      other_user = create(:user)
      other_transaction = create(:transaction, user: other_user, amount: 500, transaction_type: :expense,
                                               description: '他人の取引', category: 'その他', date: Date.current)
      patch "/api/v1/transactions/#{other_transaction.id}", params: { transaction: { amount: 9999 } }, headers: headers
      expect(response).to have_http_status(:not_found)
    end
  end

  describe 'DELETE /api/v1/transactions/:id' do
    let!(:transaction) do
      create(:transaction, user: user, amount: 1000, transaction_type: :expense, description: '食費', category: '食費',
                           date: Date.current)
    end

    it '自分の取引を削除できる' do
      expect do
        delete "/api/v1/transactions/#{transaction.id}", headers: headers
      end.to change(Transaction, :count).by(-1)
      expect(response).to have_http_status(:no_content)
    end

    it '支出を削除すると貯金の実績の進捗が上がる' do
      create(:transaction, user: user, amount: 3000, transaction_type: :income)
      AchievementService.new(user).update_savings_achievements
      milestone = user.achievements.find_by(original_achievement_id: 'savings_milestone_5000')
      expect(milestone.progress).to eq(2000)

      delete "/api/v1/transactions/#{transaction.id}", headers: headers

      expect(milestone.reload.progress).to eq(3000)
    end

    it '支出の削除で貯金額が目標に届いたら、実績を解除する' do
      create(:transaction, user: user, amount: 1500, transaction_type: :income)
      delete "/api/v1/transactions/#{transaction.id}", headers: headers
      expect(user.achievements.find_by(original_achievement_id: 'savings_milestone_1000').unlocked).to be true
    end

    context '収入取引の削除' do
      let!(:income_today) do
        create(:transaction, user: user, amount: 3000, transaction_type: :income, category: '給与', date: Date.current)
      end
      let(:streak_achievement) { user.achievements.find_by(original_achievement_id: 'streak_3_days') }
      let(:milestone) { user.achievements.find_by(original_achievement_id: 'savings_milestone_5000') }

      before do
        create(:transaction, user: user, amount: 1000, transaction_type: :income, category: '給与',
                             date: Date.current - 1.day)
        AchievementService.new(user).update_streak_achievements(user.current_streak)
        AchievementService.new(user).update_savings_achievements
      end

      it 'その日の記録がすべて無くなると連続記録の実績の進捗が下がる' do
        expect(streak_achievement.reload.progress).to eq(2)

        delete "/api/v1/transactions/#{income_today.id}", headers: headers

        expect(response).to have_http_status(:no_content)
        # 今日の支出が残っているので、連続日数は変わらない
        expect(streak_achievement.reload.progress).to eq(2)

        delete "/api/v1/transactions/#{transaction.id}", headers: headers

        # 今日の記録が無くなり、昨日の 1 日だけになる
        expect(streak_achievement.reload.progress).to eq(1)
      end

      it '収入を削除するとマイルストーンの進捗が下がる' do
        expect(milestone.reload.progress).to eq(3000) # 収入 4000 − 支出 1000

        delete "/api/v1/transactions/#{income_today.id}", headers: headers

        expect(milestone.reload.progress).to eq(0) # 収入 1000 − 支出 1000
      end
    end
  end
end
