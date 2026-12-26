# frozen_string_literal: true

# 貯金（収入 − 支出）と連続記録（収入・支出を問わず記録した日）の数え方の変更（#475）に、実績の説明文を合わせる。
# 説明文はユーザーごとに achievements に保存しているので、既存ユーザーの分はここで直す
class UpdateSavingsAndStreakAchievementDescriptions < ActiveRecord::Migration[8.1]
  class MigrationAchievement < ActiveRecord::Base
    self.table_name = 'achievements'
  end

  # original_achievement_id => [変更前, 変更後]
  DESCRIPTIONS = {
    'first_savings' => %w[最初の貯金を記録しました 収入が支出を上回り、最初の貯金ができました],
    'savings_milestone_1000' => ['1,000円の貯金を達成しました', '貯金（収入 − 支出）が1,000円に達しました'],
    'savings_milestone_5000' => ['5,000円の貯金を達成しました', '貯金（収入 − 支出）が5,000円に達しました'],
    'savings_milestone_10000' => ['10,000円の貯金を達成しました', '貯金（収入 − 支出）が10,000円に達しました'],
    'savings_milestone_30000' => ['30,000円の貯金を達成しました', '貯金（収入 − 支出）が30,000円に達しました'],
    'savings_milestone_50000' => ['50,000円の貯金を達成しました', '貯金（収入 − 支出）が50,000円に達しました'],
    'savings_milestone_100000' => ['100,000円の貯金を達成しました', '貯金（収入 − 支出）が100,000円に達しました'],
    'savings_milestone_300000' => ['300,000円の貯金を達成しました', '貯金（収入 − 支出）が300,000円に達しました'],
    'streak_3_days' => %w[3日連続で貯金を記録しました 3日連続で家計簿をつけました],
    'streak_7_days' => %w[7日連続で貯金を記録しました 7日連続で家計簿をつけました],
    'streak_30_days' => %w[30日連続で貯金を記録しました 30日連続で家計簿をつけました]
  }.freeze

  def up
    DESCRIPTIONS.each { |id, (before, after)| replace_description(id, before, after) }
  end

  def down
    DESCRIPTIONS.each { |id, (before, after)| replace_description(id, after, before) }
  end

  private

  def replace_description(id, from, to)
    MigrationAchievement.where(original_achievement_id: id, description: from).update_all(description: to)
  end
end
