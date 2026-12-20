import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { ITeacher } from './teacher.model';

@Injectable({
  providedIn: 'root',
})
export class TeacherService {
  private apiUrl = 'http://localhost:3000/v1';
  schoolId: number = 0;
  standardId: number = 0;
  data: ITeacher[] = [];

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
  ): Observable<ITeacher[]> {
    this.schoolId = inSchoolId;
    this.standardId = inStandardId;
    let params = new HttpParams();
    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }
    return this.http.get<ITeacher[]>(
      `${this.apiUrl}/teacher/school/${inSchoolId}/standard/${inStandardId}`,
      { headers: this.headers, params }
    );
  }

  searchBySchool(schoolId: number): Observable<ITeacher[]> {
    const params = new HttpParams().set('schoolId', schoolId);
    return this.http.get<ITeacher[]>(`${this.apiUrl}/teacher/search`, {
      headers: this.headers,
      params,
    });
  }

  getByAdhaar(inTeacherAdhaar: string): Observable<ITeacher> {
    return this.http.get<ITeacher>(
      `${this.apiUrl}/teacher/adhaar/${inTeacherAdhaar}`,
      { headers: this.headers }
    );
  }

  get(inTeacherId: number): Observable<ITeacher> {
    return this.http.get<ITeacher>(`${this.apiUrl}/teacher/${inTeacherId}`, {
      headers: this.headers,
    });
  }

  add(inTeacher: Partial<ITeacher>): Observable<ITeacher> {
    return this.http.post<ITeacher>(`${this.apiUrl}/teacher`, inTeacher, {
      headers: this.headers,
    });
  }

  edit(inTeacher: Partial<ITeacher>): Observable<ITeacher> {
    return this.http.put<ITeacher>(
      `${this.apiUrl}/teacher/${inTeacher.Id}`,
      inTeacher,
      { headers: this.headers }
    );
  }

  updateStatus(
    inTeacherId: number,
    accountStatus: 'active' | 'inactive'
  ): Observable<{ Id: number; accountStatus: string }> {
    return this.http.patch<{ Id: number; accountStatus: string }>(
      `${this.apiUrl}/teacher/${inTeacherId}/status`,
      { accountStatus },
      { headers: this.headers }
    );
  }

  resetPassword(inTeacherId: number): Observable<{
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
      `${this.apiUrl}/teacher/${inTeacherId}/reset-password`,
      {},
      { headers: this.headers }
    );
  }

  delete(inTeacherId: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/teacher/${inTeacherId}`, {
      headers: this.headers,
    });
  }
}
