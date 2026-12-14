export type UserPlan = 'free' | 'premium';

export interface AuthUser {
  id: number;
  nombre: string;
  email: string;
  plan: UserPlan;
  createdAt?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
