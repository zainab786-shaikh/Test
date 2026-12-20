export interface ITeacher {
  Id?: number;
  name: string;
  adhaar?: string;
  school?: number;
  standard?: number;
  userId?: number | null;
  uniqueLoginId?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  accountStatus?: 'active' | 'inactive';
  hasAadhaar?: boolean;
  generatedCredentials?: {
    name: string;
    uniqueLoginId: string;
    initialPassword: string;
    role: string;
    mustChangePassword: boolean;
  };
}
