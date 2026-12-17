export type SubscriptionPlan = 'free' | 'weekly' | 'monthly' | 'yearly' | 'lifetime';

export interface User {
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  imageUrl?: string;
  firstname?: string;
  lastname?: string;
  credits?: number;
  subscription?: SubscriptionPlan;
  subscriptionExpiresAt?: string;
  subscriptionRenewsAt?: string;
  subscriptionAutoRenew?: boolean;
  subscriptionStatus?: string;
  subscriptionProvider?: string;
  dailyGenerationCount?: number;
  lastGenerationDate?: string;
  created_at: string;
}

export interface UserProfile extends User {
  totalGenerations: number;
}

export interface UpdateProfileDto {
  name?: string;
  avatar?: string;
  imageUrl?: string;
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface RegisterDto {
  name: string;
  email: string;
  password: string;
}
