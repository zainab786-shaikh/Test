import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { IStudent } from './student.model';

@Injectable({
  providedIn: 'root',
})
export class StudentService {
  private apiUrl = 'http://localhost:3000/v1';
  schoolId: number = 0;
  standardId: number = 0;
  data: IStudent[] = [];

  private headers = new HttpHeaders({
    'Content-Type': 'application/json',
    tenantid: 'tenanta',
    traceparent: '12345',
  });

  constructor(private http: HttpClient) {}

  getAll(
    inSchoolId: number,
    inStandardId: number,
    search?: string
  ): Observable<IStudent[]> {
    this.schoolId = inSchoolId;
    this.standardId = inStandardId;
    let params = new HttpParams();
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<IStudent[]>(
      `${this.apiUrl}/student/school/${inSchoolId}/standard/${inStandardId}`,
      { headers: this.headers, params }
    );
  }

  getByAdhaar(inStudentAdhaar: string): Observable<IStudent> {
    return this.http.get<IStudent>(
      `${this.apiUrl}/student/adhaar/${inStudentAdhaar}`,
      { headers: this.headers }
    );
  }

  get(inStudentId: number): Observable<IStudent> {
    return this.http.get<IStudent>(`${this.apiUrl}/student/${inStudentId}`, {
      headers: this.headers,
    });
  }

  add(inStudent: Partial<IStudent>): Observable<IStudent> {
    return this.http.post<IStudent>(`${this.apiUrl}/student`, inStudent, {
      headers: this.headers,
    });
  }

  edit(inStudent: Partial<IStudent>): Observable<IStudent> {
    return this.http.put<IStudent>(
      `${this.apiUrl}/student/${inStudent.Id}`,
      inStudent,
      { headers: this.headers }
    );
  }

  updateStatus(
    inStudentId: number,
    accountStatus: 'active' | 'inactive'
  ): Observable<{ Id: number; accountStatus: string }> {
    return this.http.patch<{ Id: number; accountStatus: string }>(
      `${this.apiUrl}/student/${inStudentId}/status`,
      { accountStatus },
      { headers: this.headers }
    );
  }

  resetPassword(inStudentId: number): Observable<{
    message: string;
    uniqueLoginId: string;
    temporaryPassword: string;
    mustChangePassword: boolean;
  }> {
    return this.http.post<{
      message: string;
      uniqueLoginId: string;
      temporaryPassword: string;
      mustChangePassword: boolean;
    }>(
      `${this.apiUrl}/student/${inStudentId}/reset-password`,
      {},
      { headers: this.headers }
    );
  }

  delete(inStudentId: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/student/${inStudentId}`, {
      headers: this.headers,
    });
  }
}
