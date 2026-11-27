import { request } from './api';

interface ReferralInvitation {
  referral_code: string;
  referral_link: string;
}

interface ReferralOverview {
  total_referrals: number;
  pending_referrals: number;
  successful_referrals: number;
  total_rewards_earned: Record<string, string>;
}

interface ReferralActivity {
  id: string;
  referral_status: string;
  registered_at: string;
}

interface ReferralReward {
  id: string;
  amount: string;
  currency: string;
  reward_status: string;
  created_at: string;
  credited_at: string | null;
}

const studentRequest = <T>(path: string) => request<T>(`/api/referrals/${path}`, { scope: 'student' });

export const studentReferralApi = {
  invitation: () => studentRequest<ReferralInvitation>('code'),
  overview: () => studentRequest<ReferralOverview>('overview'),
  history: () => studentRequest<ReferralActivity[]>('history'),
  rewards: () => studentRequest<ReferralReward[]>('rewards'),
};
