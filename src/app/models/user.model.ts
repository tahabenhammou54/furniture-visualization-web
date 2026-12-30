export type SubscriptionPlan = 'free' | 'weekly' | 'monthly' | 'yearly' | 'lifetime';

/** The AI features (as in the API's limits.ts). A free account may try the ones of a single tool, once. */
export type FreeFeature =
  | 'replace' | 'cleanup' | 'style-transfer' | 'walls' | 'flooring' | 'build-room' | 'sketch' | 'exterior'
  | 'tour' | 'plan-import' | 'plan-ai' | 'copilot' | 'cutout';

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
  emailVerified?: boolean;
  /** The account may open the team's admin section. */
  admin?: boolean;
  /** Uses left of each AI feature on a free account; null for the others. Once a tool is chosen the others have none. */
  freeTries?: Record<FreeFeature, number> | null;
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
