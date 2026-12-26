# frozen_string_literal: true

module Api
  module V1
    class TransactionsController < ApplicationController
      include AchievementJson

      before_action :set_transaction, only: %i[update destroy]

      # 1 回の一覧で返す上限。画面は表示中の期間（日・月・年）ごとに取るので通常は届かない。
      # 超えたときは has_more で知らせる（合計の summary は期間全体で計算する）
      MAX_TRANSACTIONS = 500
      MONTHLY_SUMMARY_MAX_MONTHS = 24

      def index
        @transactions = current_api_v1_user.transactions.order(date: :desc, created_at: :desc)

        # 期間フィルタ
        @transactions = @transactions.where(date: (params[:start_date])..) if params[:start_date].present?
        @transactions = @transactions.where(date: ..(params[:end_date])) if params[:end_date].present?

        # タイプフィルタ（income / expense）
        if params[:transaction_type].present?
          @transactions = @transactions.where(transaction_type: params[:transaction_type])
        end

        summary_amounts = @transactions.unscope(:order).group(:transaction_type).sum(:amount)
        total_income = summary_amounts['income'] || 0
        total_expense = summary_amounts['expense'] || 0

        # 上限 + 1 件取り、超えたかどうかを判定する
        records = @transactions.limit(MAX_TRANSACTIONS + 1).to_a
        has_more = records.size > MAX_TRANSACTIONS

        render json: {
          transactions: records.first(MAX_TRANSACTIONS),
          has_more: has_more,
          summary: {
            total_income: total_income,
            total_expense: total_expense,
            balance: total_income - total_expense
          }
        }
      end

      # GET /api/v1/transactions/monthly_summary?months=6
      # 今月を含む直近 months か月（既定 6・最大 24）の収入・支出を古い月から順に返す。取引の無い月も 0 で返す
      def monthly_summary
        months = (params[:months].presence || 6).to_i.clamp(1, MONTHLY_SUMMARY_MAX_MONTHS)
        first_month = Date.current.beginning_of_month << (months - 1)
        sums = current_api_v1_user.transactions
                                  .where(date: first_month..Date.current.end_of_month)
                                  .group(Arel.sql("to_char(date, 'YYYY-MM')"), :transaction_type)
                                  .sum(:amount)

        render json: Array.new(months) { |i| month_summary_json(first_month >> i, sums) }
      end

      def create
        @transaction = current_api_v1_user.transactions.new(transaction_params)

        if @transaction.save
          newly_unlocked = with_achievement_tracking { update_achievements_for_transaction(@transaction) }
          render json: { transaction: @transaction, newly_unlocked_achievements: newly_unlocked }, status: :created
        else
          render json: { errors: @transaction.errors.full_messages }, status: :unprocessable_content
        end
      end

      def update
        if @transaction.update(transaction_params)
          newly_unlocked = with_achievement_tracking { update_achievements_for_transaction(@transaction) }
          render json: { transaction: @transaction, newly_unlocked_achievements: newly_unlocked }
        else
          render json: { errors: @transaction.errors.full_messages }, status: :unprocessable_content
        end
      end

      def destroy
        @transaction.destroy
        update_achievements_after_destroy
        head :no_content
      end

      private

      def set_transaction
        @transaction = current_api_v1_user.transactions.find(params.expect(:id))
      rescue ActiveRecord::RecordNotFound
        render json: { error: '取引が見つかりません' }, status: :not_found
      end

      def transaction_params
        params.expect(transaction: %i[amount transaction_type category description date])
      end

      # 取引の無い月と型を揃えるため、金額は数値（float）で返す
      def month_summary_json(month, sums)
        key = month.strftime('%Y-%m')
        { month: key, income: sums.fetch([key, 'income'], 0).to_f, expense: sums.fetch([key, 'expense'], 0).to_f }
      end

      # 取引の登録・更新後に実績を更新する
      def update_achievements_for_transaction(transaction)
        service = AchievementService.new(current_api_v1_user)
        update_savings_and_streak(service)

        # 投資カテゴリの収入で investment_debut 実績を解除する
        if transaction.income? && transaction.category == 'investment'
          service.update_special_achievements(:investment_debut)
        end

        # 先月までの予算の結果も、過去の日付の取引で変わる
        service.update_finished_budget_achievements
      rescue StandardError => e
        Rails.logger.error "実績更新エラー: #{e.message}"
      end

      # 取引の削除後に、貯金額と連続日数に基づく実績を再計算する
      def update_achievements_after_destroy
        # 予算の実績は、画面が削除後に呼ぶ GET /budgets/current で判定する（削除の応答は本文が無く、解除を知らせられない）
        update_savings_and_streak(AchievementService.new(current_api_v1_user))
      rescue StandardError => e
        Rails.logger.error "実績更新エラー（削除後）: #{e.message}"
      end

      # 貯金額も連続日数も収入・支出の両方で変わるので、種別に関係なく再計算する
      def update_savings_and_streak(service)
        service.update_savings_achievements
        service.update_streak_achievements(current_api_v1_user.current_streak)
      end
    end
  end
end
