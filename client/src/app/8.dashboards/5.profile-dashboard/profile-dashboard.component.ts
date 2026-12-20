import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import {
  FormsModule,
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
  AbstractControl,
  ValidationErrors,
} from '@angular/forms';
import { StandardService } from '../../5.standard/standard.service';
import { StudentService } from '../../3.1.student/student.service';
import { AuthService } from '../../core/services/auth.service';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { StudentLayoutComponent } from '../0.utils/3.student-layout/student-layout.component';

function matchPw(group: AbstractControl): ValidationErrors | null {
  const pw = group.get('newPassword')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return pw && confirm && pw !== confirm ? { mismatch: true } : null;
}

@Component({
  selector: 'app-profile-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    StudentLayoutComponent,
  ],
  templateUrl: './profile-dashboard.component.html',
  styleUrls: [
    '../0.utils/3.student-layout/student-shared.css',
    './profile-dashboard.component.css',
  ],
})
export class ProfileDashboardComponent {
  schoolId!: number;
  standardId!: number;
  studentId!: number;

  studentName = '';
  uniqueLoginId = '';
  rollNumber = '';
  phoneNumber = '';
  standardName = '';

  passwordForm: FormGroup;
  pwMessage = '';
  pwError = '';
  isChangingPassword = false;

  private apiUrl = 'http://localhost:3000/v1';

  constructor(
    private route: ActivatedRoute,
    private fb: FormBuilder,
    private http: HttpClient,
    private standardService: StandardService,
    private studentService: StudentService,
    private authService: AuthService
  ) {
    this.passwordForm = this.fb.group(
      {
        currentPassword: ['', Validators.required],
        newPassword: [
          '',
          [
            Validators.required,
            Validators.pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/),
          ],
        ],
        confirmPassword: ['', Validators.required],
      },
      { validators: matchPw }
    );

    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.studentId = +params['studentId'];

      this.studentService.get(this.studentId).subscribe((data) => {
        this.studentName = data.name;
        this.uniqueLoginId = data.uniqueLoginId || '';
        this.rollNumber = data.rollNumber || '';
        this.phoneNumber = data.phoneNumber || '';
      });
      this.standardService.get(this.standardId).subscribe((data) => {
        this.standardName = data.name;
      });
    });
  }

  onChangePassword(): void {
    if (this.passwordForm.invalid || this.isChangingPassword) return;
    this.isChangingPassword = true;
    this.pwMessage = '';
    this.pwError = '';

    const headers = new HttpHeaders({
      'Content-Type': 'application/json',
      tenantid: 'tenanta',
      traceparent: '12345',
    });

    const { currentPassword, newPassword } = this.passwordForm.value;
    this.http
      .post<any>(
        `${this.apiUrl}/auth/change-password`,
        { currentPassword, newPassword },
        { headers }
      )
      .subscribe({
        next: (resp) => {
          this.isChangingPassword = false;
          if (resp.token) {
            const user = this.authService.getUser();
            if (user) {
              this.authService.setAuthData({
                token: resp.token,
                refreshToken: resp.refreshToken,
                expiresIn: resp.expiresIn,
                user,
              });
            }
          }
          this.passwordForm.reset();
          this.pwMessage = 'Password updated successfully.';
        },
        error: (err) => {
          this.isChangingPassword = false;
          this.pwError =
            err?.error?.message || 'Unable to change password. Check your current password.';
        },
      });
  }

  logout(): void {
    this.authService.logout();
  }
}
