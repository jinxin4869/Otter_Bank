# frozen_string_literal: true

require 'rails_helper'

RSpec.describe AchievementService do
  let(:user) { create(:user) }
  let(:service) { described_class.new(user) }

  def achievement(id)
    user.achievements.find_by!(original_achievement_id: id)
  end

  def state(id)
    a = achievement(id)
    [a.progress, a.unlocked, a.unlocked_at.present?]
  end

  def record(type, amount)
    create(:transaction, user: user, transaction_type: type, amount: amount)
    service.update_savings_achievements
  end

  describe '貯金実績' do
    it '目標に届いた実績は解除し、届いていない実績は進捗に貯金額を記録する' do
      record(:income, 3000)

      expect(state('first_savings')).to eq([1, true, true])
      expect(state('savings_milestone_1000')).to eq([1000, true, true])
      expect(state('savings_milestone_5000')).to eq([3000, false, false])
      expect(state('savings_milestone_10000')).to eq([3000, false, false])
      expect(state('savings_milestone_300000')).to eq([3000, false, false])
    end

    it '貯金額が増えると次の実績を解除し、進捗は目標値で止める' do
      record(:income, 3000)
      record(:income, 3000)

      expect(state('savings_milestone_5000')).to eq([5000, true, true])
      expect(state('savings_milestone_10000')).to eq([6000, false, false])
    end

    it '解除済みの実績は、あとで貯金額が減っても解除のまま' do
      record(:income, 3000)
      record(:income, 3000)
      user.transactions.income.last.destroy
      service.update_savings_achievements

      expect(state('savings_milestone_5000')).to eq([5000, true, true])
      expect(state('savings_milestone_10000')).to eq([3000, false, false])
    end

    it '解除済みの実績は、あとで支出を記録しても解除のまま' do
      record(:income, 5000)
      record(:expense, 4500)

      expect(state('savings_milestone_5000')).to eq([5000, true, true])
      expect(state('savings_milestone_10000')).to eq([500, false, false])
    end

    it '貯金額が変わらなければ実績を保存し直さない' do
      record(:income, 3000)
      milestone = achievement('savings_milestone_5000')
      expect { service.update_savings_achievements }.not_to(change { milestone.reload.updated_at })
    end

    it '支出を記録すると、その分だけ進捗が下がる' do
      record(:income, 3000)
      record(:expense, 1200)

      expect(state('savings_milestone_5000')).to eq([1800, false, false])
    end

    it '支出が収入を上回る間は進捗 0 のままで、初めての貯金も解除しない' do
      record(:expense, 5000)
      record(:income, 3000)

      expect(state('first_savings')).to eq([0, false, false])
      expect(state('savings_milestone_1000')).to eq([0, false, false])
    end
  end

  describe '#update_streak_achievements' do
    it '閾値に届く前でも連続日数を進捗として記録する' do
      service.update_streak_achievements(2)

      expect(state('streak_3_days')).to eq([2, false, false])
      expect(state('streak_7_days')).to eq([2, false, false])
      expect(state('streak_30_days')).to eq([2, false, false])
    end

    it '閾値に届いた実績は解除し、届いていない実績は進捗だけ進める' do
      service.update_streak_achievements(7)

      expect(state('streak_3_days')).to eq([3, true, true])
      expect(state('streak_7_days')).to eq([7, true, true])
      expect(state('streak_30_days')).to eq([7, false, false])
    end

    it '連続が途切れたら未解除の実績の進捗は下がり、解除済みはそのまま' do
      service.update_streak_achievements(5)
      service.update_streak_achievements(1)

      expect(state('streak_3_days')).to eq([3, true, true])
      expect(state('streak_7_days')).to eq([1, false, false])
    end

    it '連続日数 0（今日も昨日も記録なし）は進捗 0 として書き戻す' do
      service.update_streak_achievements(5)
      service.update_streak_achievements(0)

      expect(state('streak_7_days')).to eq([0, false, false])
      expect(state('streak_30_days')).to eq([0, false, false])
    end
  end

  describe '#update_community_likes_received_achievements' do
    let(:post_record) { create(:post, user: user, likes_count: 5) }

    it '目標に届くまでは進捗にいいね数を記録し、届いたら解除する' do
      post_record
      service.update_community_likes_received_achievements
      expect(state('community_likes_10')).to eq([5, false, false])

      post_record.update_columns(likes_count: 12)
      service.update_community_likes_received_achievements
      expect(state('community_likes_10')).to eq([10, true, true])
      expect(state('community_likes_50')).to eq([12, false, false])
    end
  end

  describe '#update_finished_budget_achievements' do
    before { travel_to Time.zone.local(2026, 10, 10, 12) }

    def month_result(month, budget:, expense:)
      create(:budget, user: user, year: 2026, month: month, amount: budget)
      create(:transaction, user: user, transaction_type: :expense, amount: expense, date: Date.new(2026, month, 15))
    end

    def results
      service.update_finished_budget_achievements
      [state('budget_keeper_month').first(2), state('budget_master_3months').first(2)]
    end

    it '途中の今月は、予算内でも数えない' do
      create(:budget, user: user, year: 2026, month: 10, amount: 5000)
      create(:transaction, user: user, transaction_type: :expense, amount: 100, date: Date.new(2026, 10, 1))
      expect(results).to eq([[0, false], [0, false]])
    end

    it '先月が予算ちょうどなら節約家を解除し、予算マスターは 1 か月と数える' do
      month_result(9, budget: 5000, expense: 5000)
      expect(results).to eq([[1, true], [1, false]])
    end

    it '予算を超えた月は数えず、連続もそこで途切れる' do
      month_result(7, budget: 5000, expense: 100)
      month_result(8, budget: 5000, expense: 5001)
      month_result(9, budget: 5000, expense: 100)
      expect(results).to eq([[1, true], [1, false]])
    end

    it '3 か月続いたら予算マスターを解除する（年をまたいでもよい）' do
      travel_to Time.zone.local(2027, 2, 1, 9)
      month_result(11, budget: 5000, expense: 100)
      month_result(12, budget: 5000, expense: 100)
      create(:budget, user: user, year: 2027, month: 1, amount: 5000)
      create(:transaction, user: user, transaction_type: :expense, amount: 100, date: Date.new(2027, 1, 31))
      expect(results.last).to eq([3, true])
    end

    it '3 か月続いたあと、しばらく予算を決めていなくても解除する' do
      [5, 6, 7].each { |m| month_result(m, budget: 5000, expense: 100) }
      expect(results.last).to eq([3, true])
    end

    it '予算を決めなかった月をはさむと連続が途切れ、進捗は 0 に戻る' do
      month_result(7, budget: 5000, expense: 100)
      month_result(8, budget: 5000, expense: 100)
      service.update_finished_budget_achievements
      expect(results.last).to eq([0, false]) # 9 月は予算が無い
    end

    it '先の月の予算と、他のユーザーの取引は数えない' do
      create(:budget, user: user, year: 2026, month: 11, amount: 5000)
      create(:transaction, user: user, transaction_type: :expense, amount: 100, date: Date.new(2026, 11, 1))
      create(:budget, user: user, year: 2026, month: 9, amount: 5000)
      create(:transaction, user: create(:user), transaction_type: :expense, amount: 100, date: Date.new(2026, 9, 1))
      expect(results).to eq([[0, false], [0, false]])
    end

    it '予算を決めただけで記録が無い月は数えない' do
      create(:budget, user: user, year: 2026, month: 9, amount: 5000)
      expect(results).to eq([[0, false], [0, false]])
    end
  end
end
