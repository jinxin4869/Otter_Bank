# frozen_string_literal: true

module Api
  module V1
    class BudgetsController < ApplicationController
      include AchievementJson

      before_action :set_budget, only: %i[update]

      def index
        @budgets = current_api_v1_user.budgets.order(year: :desc, month: :desc)
        render json: @budgets
      end

      # 今月の予算と支出。先月までの結果で予算の実績が解除されたら、一緒に知らせる
      def current
        today = Date.current
        budget = current_api_v1_user.budgets.find_by(year: today.year, month: today.month)
        total_expense = current_api_v1_user.transactions.expense_in_month(today).sum(:amount)
        newly_unlocked = with_achievement_tracking { update_finished_budget_achievements }

        render json: {
          budget: budget,
          total_expense: total_expense,
          within_budget: budget ? total_expense <= budget.amount : nil,
          remaining: budget ? budget.amount - total_expense : nil,
          previous_amount: previous_budget_amount(today),
          newly_unlocked_achievements: newly_unlocked
        }
      end

      def create
        @budget = current_api_v1_user.budgets.new(budget_params)
        if @budget.save
          newly_unlocked = with_achievement_tracking { trigger_budget_first_set_achievement }
          render json: { budget: @budget, newly_unlocked_achievements: newly_unlocked }, status: :created
        else
          render json: { errors: @budget.errors.full_messages }, status: :unprocessable_content
        end
      end

      def update
        if @budget.update(budget_params)
          render json: { budget: @budget }
        else
          render json: { errors: @budget.errors.full_messages }, status: :unprocessable_content
        end
      end

      private

      def set_budget
        @budget = current_api_v1_user.budgets.find(params.expect(:id))
      rescue ActiveRecord::RecordNotFound
        render json: { error: '予算が見つかりません' }, status: :not_found
      end

      # 今月より前で、いちばん新しい予算額（新しい月の予算の初期値に使う）
      def previous_budget_amount(today)
        current_api_v1_user.budgets
                           .where('(year, month) < (?, ?)', today.year, today.month)
                           .order(year: :desc, month: :desc)
                           .pick(:amount)
      end

      def update_finished_budget_achievements
        AchievementService.new(current_api_v1_user).update_finished_budget_achievements
      rescue StandardError => e
        Rails.logger.error "実績更新エラー（予算の結果）: #{e.message}"
      end

      def budget_params
        params.expect(budget: %i[year month amount])
      end

      def trigger_budget_first_set_achievement
        service = AchievementService.new(current_api_v1_user)
        service.update_budget_first_set_achievement
      rescue StandardError => e
        Rails.logger.error "実績更新エラー（予算設定）: #{e.message}"
      end
    end
  end
end
