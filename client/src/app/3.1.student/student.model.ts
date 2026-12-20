export interface IStudent {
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
  rollNumber?: string | null;
  phoneNumber?: string | null;
  accountStatus?: 'active' | 'inactive';
  aadhaarMasked?: string | null;
  hasAadhaar?: boolean;
  generatedCredentials?: {
    name: string;
    uniqueLoginId: string;
    initialPassword: string;
    role: string;
    mustChangePassword: boolean;
  };
}
