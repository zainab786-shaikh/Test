import { Component } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { LoginService } from './login.service';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';

type AuthView =
  | 'member-login'
  | 'admin-login'
  | 'first-login-password'
  | 'forgot-id'
  | 'forgot-password-verify'
  | 'forgot-password-reset';

function matchPasswords(group: AbstractControl): ValidationErrors | null {
  const pw = group.get('newPassword')?.value;
  const confirm = group.get('confirmPassword')?.value;
  return pw && confirm && pw !== confirm ? { mismatch: true } : null;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    CommonModule,
    MatCardModule,
    MatIconModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSelectModule,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  activeView: AuthView = 'member-login';

  // Existing Admin Login Form (UNCHANGED FLOW)
  loginForm: FormGroup;

  // Keycloak Student / Teacher Login Form
  memberLoginForm: FormGroup;

  // Forced First-Login Password Change Form
  firstLoginForm: FormGroup;
  passwordChangeToken: string | null = null;

  // Forgot ID Form
  forgotIdForm: FormGroup;
  recoveredAccounts: Array<{ accountType: string; uniqueLoginId: string }> = [];

  // Forgot Password Forms (Step 1 verify, Step 2 set password)
  forgotPwVerifyForm: FormGroup;
  forgotPwResetForm: FormGroup;
  resetToken: string | null = null;

  errorMessage = '';
  successMessage = '';
  hidePassword = true;
  hideNewPassword = true;
  showVisibilityIcon = false;
  isLoading = false;

  private readonly strongPwPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/;
  private readonly aadhaarPattern = /^(\d{4}-\d{4}-\d{4}|\d{12}|\d{4}\s\d{4}\s\d{4})$/;

  constructor(
    private router: Router,
    private fb: FormBuilder,
    private loginService: LoginService,
    private authService: AuthService
  ) {
    this.loginForm = this.fb.group({
      username: ['', Validators.required],
      password: ['', Validators.required],
    });

    this.memberLoginForm = this.fb.group({
      uniqueLoginId: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
      fullName: ['', [Validators.required, Validators.minLength(2)]],
      password: ['', Validators.required],
    });

    this.firstLoginForm = this.fb.group(
      {
        newPassword: [
          '',
          [Validators.required, Validators.pattern(this.strongPwPattern)],
        ],
        confirmPassword: ['', Validators.required],
      },
      { validators: matchPasswords }
    );

    this.forgotIdForm = this.fb.group({
      accountType: ['student', Validators.required],
      aadhaar: [
        '',
        [Validators.required, Validators.pattern(this.aadhaarPattern)],
      ],
    });

    this.forgotPwVerifyForm = this.fb.group({
      uniqueLoginId: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
      aadhaar: [
        '',
        [Validators.required, Validators.pattern(this.aadhaarPattern)],
      ],
    });

    this.forgotPwResetForm = this.fb.group(
      {
        newPassword: [
          '',
          [Validators.required, Validators.pattern(this.strongPwPattern)],
        ],
        confirmPassword: ['', Validators.required],
      },
      { validators: matchPasswords }
    );
  }

  switchView(view: AuthView): void {
    this.activeView = view;
    this.errorMessage = '';
    this.successMessage = '';
    if (view !== 'forgot-id') {
      this.recoveredAccounts = [];
    }
    if (view === 'member-login') {
      this.passwordChangeToken = null;
      this.resetToken = null;
    }
  }

  onPasswordInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.showVisibilityIcon = input.value.length > 0;
  }

  private redirectByRole(userInfo: any): void {
    if (userInfo?.role === 'admin') {
      this.router.navigate(['admin']);
    } else if (userInfo?.role === 'principal') {
      this.router.navigate(['school-dashboard']);
    } else if (userInfo?.role === 'teacher') {
      this.router.navigate([
        'standard-dashboard',
        'school',
        userInfo.school,
        'standard',
        userInfo.standard,
      ]);
    } else if (userInfo?.role === 'student') {
      this.router.navigate([
        'student-dashboard',
        'school',
        userInfo.school,
        'standard',
        userInfo.standard,
        'student',
        userInfo.studentId || userInfo.id,
      ]);
    } else {
      this.errorMessage = 'Invalid role or unexpected response';
    }
  }

  // EXISTING ADMIN / PRINCIPAL LOGIN — UNCHANGED
  async onSubmit() {
    if (this.loginForm.invalid) return;

    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const { username, password } = this.loginForm.value;
    this.loginService.validate(username, password).subscribe({
      next: (apiResponse: any) => {
        if (apiResponse && apiResponse.token) {
          this.authService.setAuthData(apiResponse);
        }
        const userInfo = apiResponse?.user || apiResponse;
        if (userInfo) {
          if (userInfo?.role == 'admin') {
            this.router.navigate(['admin']);
          } else if (userInfo?.role == 'principal') {
            this.router.navigate(['school-dashboard']);
          } else if (userInfo?.role == 'teacher') {
            this.loginService
              .getTeacherAdhaar(userInfo.adhaar)
              .subscribe((teacher) => {
                apiResponse.user.school = teacher.school;
                apiResponse.user.standard = teacher.standard;
                this.authService.setAuthData(apiResponse);
                this.router.navigate([
                  'standard-dashboard',
                  'school',
                  teacher.school,
                  'standard',
                  teacher.standard,
                ]);
              });
          } else if (userInfo?.role == 'student') {
            this.loginService
              .getByAdhaar(userInfo.adhaar)
              .subscribe((student) => {
                apiResponse.user.school = student.school;
                apiResponse.user.standard = student.standard;
                apiResponse.user.studentId = student.Id;
                this.authService.setAuthData(apiResponse);
                this.router.navigate([
                  'student-dashboard',
                  'school',
                  student.school,
                  'standard',
                  student.standard,
                  'student',
                  student.Id,
                ]);
              });
          } else {
            this.errorMessage = 'Invalid role or unexpected response';
          }
        } else {
          this.errorMessage = 'Invalid username or password';
        }
        this.isLoading = false;
      },
      error: () => {
        this.errorMessage = 'Login failed. Please try again.';
        this.isLoading = false;
      },
    });
  }

  // KEYCLOAK STUDENT / TEACHER LOGIN
  onMemberLogin(): void {
    if (this.memberLoginForm.invalid) return;

    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const { uniqueLoginId, fullName, password } = this.memberLoginForm.value;
    this.loginService
      .loginWithKeycloak(uniqueLoginId.trim(), fullName.trim(), password)
      .subscribe({
        next: (resp) => {
          this.isLoading = false;
          if (resp.requiresPasswordChange && resp.passwordChangeToken) {
            this.passwordChangeToken = resp.passwordChangeToken;
            this.firstLoginForm.reset();
            this.activeView = 'first-login-password';
            this.successMessage =
              resp.message ||
              'First login detected. Please set a new strong password.';
            return;
          }

          if (resp.token && resp.user) {
            this.authService.setAuthData({
              token: resp.token,
              refreshToken: resp.refreshToken,
              expiresIn: resp.expiresIn,
              user: resp.user,
            });
            this.redirectByRole(resp.user);
            return;
          }

          this.errorMessage = 'Unexpected login response.';
        },
        error: (err) => {
          this.isLoading = false;
          this.errorMessage =
            err?.error?.message || 'Invalid ID, full name, or password.';
        },
      });
  }

  // FIRST-LOGIN PASSWORD CHANGE
  onFirstLoginPasswordSubmit(): void {
    if (this.firstLoginForm.invalid || !this.passwordChangeToken) return;

    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const newPassword = this.firstLoginForm.value.newPassword;
    this.loginService
      .completeFirstLoginPassword(this.passwordChangeToken, newPassword)
      .subscribe({
        next: (resp) => {
          this.isLoading = false;
          if (resp.token && resp.user) {
            this.authService.setAuthData({
              token: resp.token,
              refreshToken: resp.refreshToken,
              expiresIn: resp.expiresIn,
              user: resp.user,
            });
            this.passwordChangeToken = null;
            this.redirectByRole(resp.user);
            return;
          }
          this.successMessage =
            resp.message ||
            'Password updated successfully. Please log in with your new password.';
          this.activeView = 'member-login';
        },
        error: (err) => {
          this.isLoading = false;
          this.errorMessage =
            err?.error?.message || 'Could not update password. Please try again.';
        },
      });
  }

  // FORGOT ID
  onForgotIdSubmit(): void {
    if (this.forgotIdForm.invalid) return;

    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.recoveredAccounts = [];

    const { accountType, aadhaar } = this.forgotIdForm.value;
    this.loginService.forgotId(accountType, aadhaar.trim()).subscribe({
      next: (resp) => {
        this.isLoading = false;
        this.recoveredAccounts = resp.accounts || [];
        this.successMessage = 'Your LearnZy login ID is shown below.';
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage =
          err?.error?.message ||
          'No matching account found for the provided details.';
      },
    });
  }

  // FORGOT PASSWORD STEP 1: VERIFY
  onForgotPasswordVerify(): void {
    if (this.forgotPwVerifyForm.invalid) return;

    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const { uniqueLoginId, aadhaar } = this.forgotPwVerifyForm.value;
    this.loginService
      .verifyForgotPassword(uniqueLoginId.trim(), aadhaar.trim())
      .subscribe({
        next: (resp) => {
          this.isLoading = false;
          this.resetToken = resp.resetToken;
          this.forgotPwResetForm.reset();
          this.activeView = 'forgot-password-reset';
          this.successMessage =
            'Verification succeeded. Please enter your new password.';
        },
        error: (err) => {
          this.isLoading = false;
          this.errorMessage =
            err?.error?.message ||
            'Verification failed. Please check your details and try again.';
        },
      });
  }

  // FORGOT PASSWORD STEP 2: RESET
  onForgotPasswordReset(): void {
    if (this.forgotPwResetForm.invalid || !this.resetToken) return;

    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const newPassword = this.forgotPwResetForm.value.newPassword;
    this.loginService
      .resetForgotPassword(this.resetToken, newPassword)
      .subscribe({
        next: (resp) => {
          this.isLoading = false;
          this.resetToken = null;
          this.memberLoginForm.reset();
          this.activeView = 'member-login';
          this.successMessage =
            resp.message ||
            'Password reset successful. Please log in with your new password.';
        },
        error: (err) => {
          this.isLoading = false;
          this.errorMessage =
            err?.error?.message || 'Password reset failed. Please try again.';
        },
      });
  }
}
