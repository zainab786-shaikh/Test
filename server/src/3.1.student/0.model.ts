export interface IStudent {
  Id?: number;
  name: string;
  adhaar?: string | null;
  school?: number;
  standard?: number;
  user_id?: number | null;
  unique_login_id?: string | null;
  first_name?: string | null;
  middle_name?: string | null;
  last_name?: string | null;
  roll_number?: string | null;
  phone_number?: string | null;
  aadhaar_encrypted?: string | null;
  aadhaar_hmac?: string | null;
  account_status?: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export interface IStudentPublic {
  Id?: number;
  name: string;
  school?: number;
  standard?: number;
  userId?: number | null;
  uniqueLoginId?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  rollNumber?: string | null;
  phoneNumber?: string | null;
  accountStatus?: "active" | "inactive";
  aadhaarMasked?: string | null;
  hasAadhaar?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
