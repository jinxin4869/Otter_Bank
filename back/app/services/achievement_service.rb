# frozen_string_literal: true

class AchievementService
  def initialize(user)
    @user = user
  end

  # 新規ユーザーに初期実績を作成
  def create_initial_achievements
    initial_achievements = [
      # 貯金関連実績
      {
        original_achievement_id: 'first_savings',
        title: '初めての貯金',
        description: '収入が支出を上回り、最初の貯金ができました',
        category: :savings, # シンボルを使用
        tier: :bronze, # シンボルを使用
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/first_savings.png',
        reward: 'カワウソステッカー'
      },
      {
        original_achievement_id: 'savings_milestone_1000',
        title: '生活の足しに',
        description: '貯金（収入 − 支出）が1,000円に達しました',
        category: :savings,
        tier: :bronze,
        progress_target: 1000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_1000.png',
        reward: '貯金バッジ'
      },
      {
        original_achievement_id: 'savings_milestone_5000',
        title: '月末までの一安心',
        description: '貯金（収入 − 支出）が5,000円に達しました',
        category: :savings,
        tier: :silver,
        progress_target: 5000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_5000.png',
        reward: '金の貯金箱'
      },
      {
        original_achievement_id: 'savings_milestone_10000',
        title: '小さな贅沢',
        description: '貯金（収入 − 支出）が10,000円に達しました',
        category: :savings,
        tier: :silver,
        progress_target: 10_000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_10000.png',
        reward: 'シルバーカワウソ'
      },
      {
        original_achievement_id: 'savings_milestone_30000',
        title: '大きな一歩',
        description: '貯金（収入 − 支出）が30,000円に達しました',
        category: :savings,
        tier: :gold,
        progress_target: 30_000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_30000.png',
        reward: 'ゴールドカワウソ'
      },
      {
        original_achievement_id: 'savings_milestone_50000',
        title: '半歩先の安心',
        description: '貯金（収入 − 支出）が50,000円に達しました',
        category: :savings,
        tier: :gold,
        progress_target: 50_000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_50000.png',
        reward: 'ゴールドバッジ'
      },
      {
        original_achievement_id: 'savings_milestone_100000',
        title: '10万円の壁を突破',
        description: '貯金（収入 − 支出）が100,000円に達しました',
        category: :savings,
        tier: :gold,
        progress_target: 100_000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_100000.png',
        reward: 'プレミアムカワウソ'
      },
      {
        original_achievement_id: 'savings_milestone_300000',
        title: '貯金の達人',
        description: '貯金（収入 − 支出）が300,000円に達しました',
        category: :savings,
        tier: :platinum,
        progress_target: 300_000,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/savings_300000.png',
        reward: 'プラチナカワウソ'
      },

      # 連続記録関連実績
      {
        original_achievement_id: 'streak_3_days',
        title: '継続は力なり',
        description: '3日連続で家計簿をつけました',
        category: :streak,
        tier: :bronze,
        progress_target: 3,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/streak_3.png',
        reward: '連続記録バッジ'
      },
      {
        original_achievement_id: 'streak_7_days',
        title: '一週間の習慣',
        description: '7日連続で家計簿をつけました',
        category: :streak,
        tier: :silver,
        progress_target: 7,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/streak_7.png',
        reward: 'ウィークリートロフィー'
      },
      {
        original_achievement_id: 'streak_30_days',
        title: '貯金習慣マスター',
        description: '30日連続で家計簿をつけました',
        category: :streak,
        tier: :gold,
        progress_target: 30,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/streak_30.png',
        reward: '連続記録トロフィー'
      },

      # 支出管理関連実績
      {
        original_achievement_id: 'budget_first_set',
        title: '予算の第一歩',
        description: '初めての予算を設定しました',
        category: :expense, # シンボルを使用
        tier: :bronze,
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/budget_first.png',
        reward: '予算管理ガイド'
      },
      {
        original_achievement_id: 'budget_keeper_month',
        title: '節約家',
        description: '月の支出を予算内に収めました',
        category: :expense,
        tier: :silver,
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/budget_keeper.png',
        reward: '節約バッジ'
      },
      {
        original_achievement_id: 'budget_master_3months',
        title: '予算マスター',
        description: '3ヶ月連続で予算内に収まりました',
        category: :expense,
        tier: :gold,
        progress_target: 3,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/budget_master.png',
        reward: '予算管理バッジ'
      },

      # 特別実績
      {
        original_achievement_id: 'goal_first_achieved',
        title: '目標達成者',
        description: '初めての貯金目標を達成しました',
        category: :special,
        tier: :gold,
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/goal_achieved.png',
        reward: '目標達成証明書'
      },
      {
        original_achievement_id: 'emergency_fund_created',
        title: '安心の備え',
        description: '緊急資金を準備しました',
        category: :special,
        tier: :platinum,
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/emergency_fund.png',
        reward: '緊急資金バッジ'
      },
      {
        original_achievement_id: 'investment_debut',
        title: '投資家デビュー',
        description: '初めての投資を行いました',
        category: :special,
        tier: :gold,
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/investment_debut.png',
        reward: '投資家バッジ'
      },

      # コミュニティ実績
      {
        original_achievement_id: 'community_first_post',
        title: '初めての投稿',
        description: '掲示板に初めて投稿しました',
        category: :special,
        tier: :bronze,
        progress_target: 1,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/community_first_post.png',
        reward: '投稿者バッジ'
      },
      {
        original_achievement_id: 'community_likes_10',
        title: 'みんなに愛される投稿',
        description: '投稿への累計いいねが10件に達しました',
        category: :special,
        tier: :bronze,
        progress_target: 10,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/community_likes_10.png',
        reward: 'いいねバッジ'
      },
      {
        original_achievement_id: 'community_likes_50',
        title: '人気投稿者',
        description: '投稿への累計いいねが50件に達しました',
        category: :special,
        tier: :silver,
        progress_target: 50,
        progress: 0,
        unlocked: false,
        image_url: '/achievements/community_likes_50.png',
        reward: 'シルバーいいねバッジ'
      }
    ]

    initial_achievements.each do |achievement_data|
      @user.achievements.create!(achievement_data)
    end
  end

  # 貯金の実績（初めての貯金・金額のマイルストーン）を、現在の貯金額（収入 − 支出）で更新する。
  # 支出の登録や取引の削除でも貯金額は変わるので、取引が変わるたびに呼ぶ
  def update_savings_achievements
    apply_progress(@user.achievements.where(category: :savings, unlocked: false), @user.total_savings)
  end

  # 連続記録の実績を、現在の連続日数で更新する。
  # 閾値に届く前も進捗（2/3 など）を記録し、届いたものは解除する（貯金の実績と同じ扱い）
  def update_streak_achievements(days)
    apply_progress(@user.achievements.where(category: :streak, unlocked: false), days)
  end

  # 予算を初めて設定したときの実績を更新する
  def update_budget_first_set_achievement
    @user.achievements.find_by(original_achievement_id: 'budget_first_set', unlocked: false)&.update_progress(1)
  end

  # 予算内に収めた実績（節約家・予算マスター）を、終わった月だけで判定する。
  # 途中の今月を数えると、予算を決めて最初の支出を記録しただけで解除されてしまう。
  # 月が変わったことを知らせる処理は無いので、取引の変更時とダッシュボードを開いたとき（GET /budgets/current）に呼ぶ
  def update_finished_budget_achievements
    locked = @user.achievements
                  .where(original_achievement_id: %w[budget_keeper_month budget_master_3months], unlocked: false)
                  .index_by(&:original_achievement_id)
    return if locked.empty?

    runs = budget_kept_runs
    apply_progress([locked['budget_keeper_month']].compact, runs.values.max || 0)
    # 進捗には先月まで続いている月数を出す。しばらく開いていない間に 3 か月続いていたときも解除する
    target = locked['budget_master_3months']&.progress_target
    return unless target

    longest = runs.values.max || 0
    apply_progress([locked['budget_master_3months']], longest >= target ? longest : runs.fetch(last_month, 0))
  end

  # 特別実績を更新
  def update_special_achievements(achievement_type, _data = {})
    special_achievements = @user.achievements.where(unlocked: false)

    case achievement_type
    when :goal_achieved
      goal_achievement = special_achievements.find_by(original_achievement_id: 'goal_first_achieved')
      goal_achievement&.update_progress(1)
    when :emergency_fund
      emergency_achievement = special_achievements.find_by(original_achievement_id: 'emergency_fund_created')
      emergency_achievement&.update_progress(1)
    when :investment_debut
      investment_achievement = special_achievements.find_by(original_achievement_id: 'investment_debut')
      investment_achievement&.update_progress(1)
    end
  end

  # コミュニティ投稿実績を更新（初投稿）
  def update_community_post_achievements
    achievement = @user.achievements.find_by(
      original_achievement_id: 'community_first_post',
      unlocked: false
    )
    achievement&.update_progress(1)
  end

  # コミュニティいいね受信実績を更新
  def update_community_likes_received_achievements
    total_likes = @user.posts.sum(:likes_count)
    achievements = @user.achievements.where(
      original_achievement_id: %w[community_likes_10 community_likes_50],
      unlocked: false
    )
    apply_progress(achievements, total_likes)
  end

  private

  def last_month
    Date.current.beginning_of_month.prev_month
  end

  # 予算内に収めた月（月初の日付）ごとに、その月まで何か月続けて収めたかを返す。
  # 記録が 1 件も無い月は、家計簿をつけていないだけなので収めたことにしない
  def budget_kept_runs
    budgets = @user.budgets.index_by { |b| Date.new(b.year, b.month) }.select { |month, _| month <= last_month }
    return {} if budgets.empty?

    transactions = @user.transactions.where(date: budgets.keys.min..last_month.end_of_month)
    recorded = transactions.distinct.pluck(:date).to_set(&:beginning_of_month)
    expenses = transactions.expense.group(:date).sum(:amount)
                           .each_with_object(Hash.new(0)) { |(date, sum), h| h[date.beginning_of_month] += sum }

    budgets.keys.sort.each_with_object({}) do |month, runs|
      next unless recorded.include?(month) && expenses[month] <= budgets[month].amount

      runs[month] = runs.fetch(month.prev_month, 0) + 1
    end
  end

  # 未解除の実績に現在の値を反映する。目標に届いたものは解除し、届いていないものは進捗を記録する
  def apply_progress(achievements, value)
    achievements.each do |achievement|
      # 進捗が変わらない実績は保存しない
      next if achievement.progress == value.clamp(0, achievement.progress_target)

      achievement.update_progress(value)
      Rails.logger.info "実績解除: #{achievement.title} ユーザーID=#{@user.id}" if achievement.unlocked
    end
  end
end
