export interface AppUser {
  id: string;
  email: string;
  firstName: string;
  lastName?: string;
  role: string;
  mustChangePassword: boolean;
  isActive: boolean;
  notifyOnCc: boolean;
}

export interface AppVariables {
  user: AppUser;
  sessionToken: string;
}
