# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::Budgets', type: :request do
  let(:user)    { create(:user) }
  let(:token)   { JsonWebToken.encode(user_id: user.id) }
  let(:headers) { { 'Authorization' => "Bearer #{token}" } }

  describe 'GET /api/v1/budgets' do
    before { create(:budget, user: user) }

    it '認証済みで予算一覧を返す' do
      get '/api/v1/budgets', headers: headers
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body).to be_an(Array)
    end

    it '未認証では 401 を返す' do
      get '/api/v1/budgets'
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'GET /api/v1/budgets/current' do
    context '今月の予算が存在する場合' do
      before do
        create(:budget, user: user, year: Date.current.year, month: Date.current.month, amount: 50_000)
        create(:transaction, user: user, transaction_type: :expense, amount: 20_000, date: Date.current)
      end

      it 'budget・total_expense・within_budget・remaining を返す' do
        get '/api/v1/budgets/current', headers: headers
        expect(response).to have_http_status(:ok)
        json = response.parsed_body
        expect(json['budget']).to be_present
        expect(json['total_expense']).to eq('20000.0')
        expect(json['within_budget']).to be true
        expect(json['remaining']).to eq('30000.0')
      end
    end

    context '今月の予算が存在しない場合' do
      it 'budget が null を返す' do
        get '/api/v1/budgets/current', headers: headers
        expect(response).to have_http_status(:ok)
        json = response.parsed_body
        expect(json['budget']).to be_nil
        expect(json['previous_amount']).to be_nil
        expect(json['newly_unlocked_achievements']).to eq([])
      end

      it 'いちばん新しい過去の予算額を previous_amount で返す（年をまたいでもよい）' do
        travel_to Time.zone.local(2027, 1, 5, 12) do
          create(:budget, user: user, year: 2026, month: 3, amount: 30_000)
          create(:budget, user: user, year: 2026, month: 12, amount: 80_000)
          create(:budget, user: user, year: 2027, month: 2, amount: 99_999) # 先の月は使わない
          create(:budget, user: create(:user), year: 2026, month: 12, amount: 11_111)
          get '/api/v1/budgets/current',
              headers: { 'Authorization' => "Bearer #{JsonWebToken.encode(user_id: user.id)}" }
          expect(response.parsed_body['previous_amount'].to_f).to eq(80_000.0)
        end
      end

      it '先月の超えた分の支出を削除したあと、次に開いたときに解除を知らせる' do
        last_month = Date.current.prev_month
        create(:budget, user: user, year: last_month.year, month: last_month.month, amount: 5000)
        create(:transaction, user: user, transaction_type: :expense, amount: 100, date: last_month)
        extra = create(:transaction, user: user, transaction_type: :expense, amount: 5000, date: last_month)

        delete "/api/v1/transactions/#{extra.id}", headers: headers
        get '/api/v1/budgets/current', headers: headers
        expect(response.parsed_body['newly_unlocked_achievements'].pluck('title')).to eq(['節約家'])
      end

      it '先月が予算内だったら節約家を解除して 1 回だけ知らせる' do
        last_month = Date.current.prev_month
        create(:budget, user: user, year: last_month.year, month: last_month.month, amount: 5000)
        create(:transaction, user: user, transaction_type: :expense, amount: 100, date: last_month)

        get '/api/v1/budgets/current', headers: headers
        expect(response.parsed_body['newly_unlocked_achievements'].pluck('title')).to eq(['節約家'])
        get '/api/v1/budgets/current', headers: headers
        expect(response.parsed_body['newly_unlocked_achievements']).to eq([])
      end
    end

    it '月初の早朝（UTC ではまだ前月）でも、今月の予算とその日の支出を返す' do
      # 2026-09-30 23:00 UTC = 2026-10-01 08:00 JST。time_zone が UTC だと「今月」が 9 月になり budget が null になる
      travel_to Time.utc(2026, 9, 30, 23, 0) do
        create(:budget, user: user, year: 2026, month: 10, amount: 50_000)
        create(:transaction, user: user, transaction_type: :expense, amount: 20_000, date: Date.new(2026, 10, 1))
        get '/api/v1/budgets/current', headers: headers
        json = response.parsed_body
        expect(json['budget']).to be_present
        expect(json['total_expense']).to eq('20000.0')
      end
    end

    it '未認証では 401 を返す' do
      get '/api/v1/budgets/current'
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'POST /api/v1/budgets' do
    let(:valid_params) { { budget: { year: Date.current.year, month: Date.current.month, amount: 50_000 } } }

    it '有効なパラメータで予算を作成できる' do
      post '/api/v1/budgets', params: valid_params, headers: headers
      expect(response).to have_http_status(:created)
      expect(response.parsed_body['budget']['amount'].to_f).to eq(50_000.0)
      expect(response.parsed_body['newly_unlocked_achievements'].pluck('title')).to eq(['予算の第一歩'])
    end

    it '予算作成後に budget_first_set 実績が解除される' do
      achievement = user.achievements.find_by(original_achievement_id: 'budget_first_set')
      expect { post '/api/v1/budgets', params: valid_params, headers: headers }
        .to change { achievement.reload.unlocked }.from(false).to(true)
    end

    it '同一月の重複登録は 422 を返す' do
      create(:budget, user: user, year: Date.current.year, month: Date.current.month)
      post '/api/v1/budgets', params: valid_params, headers: headers
      expect(response).to have_http_status(:unprocessable_content)
    end

    it '未認証では 401 を返す' do
      post '/api/v1/budgets', params: valid_params
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'PATCH /api/v1/budgets/:id' do
    let(:budget) { create(:budget, user: user) }

    it '自分の予算を更新できる' do
      patch "/api/v1/budgets/#{budget.id}", params: { budget: { amount: 60_000 } }, headers: headers
      expect(response).to have_http_status(:ok)
      expect(budget.reload.amount).to eq(60_000)
    end

    it '他ユーザーの予算には 404 を返す' do
      other_budget = create(:budget, user: create(:user))
      patch "/api/v1/budgets/#{other_budget.id}", params: { budget: { amount: 60_000 } }, headers: headers
      expect(response).to have_http_status(:not_found)
    end

    it '未認証では 401 を返す' do
      patch "/api/v1/budgets/#{budget.id}", params: { budget: { amount: 60_000 } }
      expect(response).to have_http_status(:unauthorized)
    end
  end
end
