export interface ITeacher {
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
  email?: string | null;
  phone_number?: string | null;
  aadhaar_encrypted?: string | null;
  aadhaar_hmac?: string | null;
  account_status?: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export interface ITeacherPublic {
  Id?: number;
  name: string;
  school?: number;
  standard?: number;
  userId?: number | null;
  uniqueLoginId?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phoneNumber?: string | null;
  accountStatus?: "active" | "inactive";
  hasAadhaar?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}
