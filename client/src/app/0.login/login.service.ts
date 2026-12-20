import { Injectable } from '@angular/core';
import { ILoginDetail } from '../0.logindetail/logindetail.model';
import { Observable } from 'rxjs';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { StudentService } from '../3.1.student/student.service';
import { IStudent } from '../3.1.student/student.model';
import { ITeacher } from '../3.2.teacher/teacher.model';
import { TeacherService } from '../3.2.teacher/teacher.service';

export interface KeycloakLoginResponse {
  token?: string;
  refreshToken?: string;
  expiresIn?: number;
  requiresPasswordChange?: boolean;
  passwordChangeToken?: string;
  message?: string;
  user?: any;
}

export interface ForgotIdResponse {
  accounts: Array<{ accountType: 'student' | 'teacher'; uniqueLoginId: string }>;
  uniqueLoginId?: string;
  message: string;
}

@Injectable({
  providedIn: 'root',
})
export class LoginService {
  private apiUrl = 'http://localhost:3000/v1';
  userInfo: ILoginDetail | null = null;

  constructor(
    private http: HttpClient,
    private teacherService: TeacherService,
    private studentService: StudentService
  ) {}

  private headers = new HttpHeaders({
    'Content-Type': 'application/json',
    tenantid: 'tenanta',
    traceparent: '12345',
  });

  // EXISTING ADMIN / PRINCIPAL LOGIN — UNCHANGED
  validate(inUsername: string, inPassword: string): Observable<ILoginDetail> {
    return this.http.post<ILoginDetail>(
      `${this.apiUrl}/logindetail/validate`,
      {
        name: inUsername,
        password: inPassword,
      },
      { headers: this.headers }
    );
  }

  // KEYCLOAK STUDENT & TEACHER AUTH
  loginWithKeycloak(
    uniqueLoginId: string,
    fullName: string,
    password: string
  ): Observable<KeycloakLoginResponse> {
    return this.http.post<KeycloakLoginResponse>(
      `${this.apiUrl}/auth/login`,
      { uniqueLoginId, fullName, password },
      { headers: this.headers }
    );
  }

  completeFirstLoginPassword(
    passwordChangeToken: string,
    newPassword: string
  ): Observable<KeycloakLoginResponse> {
    return this.http.post<KeycloakLoginResponse>(
      `${this.apiUrl}/auth/first-login-password`,
      { passwordChangeToken, newPassword },
      { headers: this.headers }
    );
  }

  forgotId(
    accountType: 'student' | 'teacher',
    aadhaar: string
  ): Observable<ForgotIdResponse> {
    return this.http.post<ForgotIdResponse>(
      `${this.apiUrl}/auth/forgot-id`,
      { accountType, aadhaar },
      { headers: this.headers }
    );
  }

  verifyForgotPassword(
    uniqueLoginId: string,
    aadhaar: string
  ): Observable<{ verified: boolean; resetToken: string; message: string }> {
    return this.http.post<{
      verified: boolean;
      resetToken: string;
      message: string;
    }>(
      `${this.apiUrl}/auth/forgot-password/verify`,
      { uniqueLoginId, aadhaar },
      { headers: this.headers }
    );
  }

  resetForgotPassword(
    resetToken: string,
    newPassword: string
  ): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(
      `${this.apiUrl}/auth/forgot-password`,
      { resetToken, newPassword },
      { headers: this.headers }
    );
  }

  getByAdhaar(adhaar: string): Observable<IStudent> {
    return this.studentService.getByAdhaar(adhaar);
  }

  getTeacherAdhaar(adhaar: string): Observable<ITeacher> {
    return this.teacherService.getByAdhaar(adhaar);
  }
}
