import { Component } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { LoginService } from './login.service';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { ReactiveFormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { AuthService } from '../core/services/auth.service';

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
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
})
export class LoginComponent {
  loginForm: FormGroup;
  errorMessage: string = '';
  hidePassword: boolean = true; 
  showVisibilityIcon: boolean = false; 
  isLoading: boolean = false; 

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
  }

  
  onPasswordInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.showVisibilityIcon = input.value.length > 0; 
  }

  
  fillDemoCredentials(role: string): void {
    this.errorMessage = ''; 

    switch (role) {
      case 'admin':
        this.loginForm.setValue({ username: 'admin', password: 'admin' });
        break;
      case 'teacher':
        this.loginForm.setValue({ username: 'teacher', password: 'teacher' });
        break;
      case 'student':
        this.loginForm.setValue({ username: 'Yusuf Shaikh', password: 'student' });
        break;
    }

    this.showVisibilityIcon = true;
  }

  async onSubmit() {
    if (this.loginForm.invalid) {
      return;
    }

    this.isLoading = true;
    this.errorMessage = '';

    const { username, password } = this.loginForm.value;
    this.loginService.validate(username, password).subscribe({
      next: (apiResponse: any) => {
        const userInfo = apiResponse?.user || apiResponse;
        if (apiResponse && !apiResponse.user && userInfo) {
          apiResponse.user = { ...userInfo };
        }
        if (apiResponse && apiResponse.token) {
          this.authService.setAuthData(apiResponse);
        }
        if (userInfo) {
          if (userInfo?.role == 'admin') {
            this.router.navigate(['admin']);
          } else if (userInfo?.role == 'principal') {
            this.router.navigate(['school-dashboard']);
          } else if (userInfo?.role == 'teacher') {
            if ((this.loginService as any).getTeacherAdhaar) {
              (this.loginService as any)
                .getTeacherAdhaar(userInfo.adhaar)
                .subscribe({
                  next: (teacher: any) => {
                    apiResponse.user.school = teacher.school;
                    apiResponse.user.standard = teacher.standard;
                    if (apiResponse.token) this.authService.setAuthData(apiResponse);
                    this.router.navigate([
                      'standard-dashboard',
                      'school',
                      teacher.school,
                      'standard',
                      teacher.standard
                    ]);
                  },
                  error: () => {
                    this.router.navigate(['school-dashboard']);
                  }
                });
            } else {
              this.router.navigate(['school-dashboard']);
            }
          } else if (userInfo?.role == 'student') {
            this.loginService
              .getByAdhaar(userInfo.adhaar)
              .subscribe({
                next: (student: any) => {
                  if (student) {
                    apiResponse.user.school = student.school;
                    apiResponse.user.standard = student.standard;
                    apiResponse.user.studentId = student.Id;
                    if (apiResponse.token) {
                      this.authService.setAuthData(apiResponse);
                    }
                    this.router.navigate([
                      'student-dashboard',
                      'school',
                      student.school,
                      'standard',
                      student.standard,
                      'student',
                      student.Id,
                    ]);
                  } else {
                    this.errorMessage = 'Student profile not found.';
                    this.isLoading = false;
                  }
                },
                error: () => {
                  this.errorMessage = 'Failed to load student details. Please try again.';
                  this.isLoading = false;
                }
              });
            return;
          } else {
            this.errorMessage = 'Invalid role or unexpected response';
          }
        }
        else {
          this.errorMessage = 'Invalid username or password';
        }
        this.isLoading = false;
      },
      error: (error) => {
        this.errorMessage = 'Login failed. Please try again.';
        this.isLoading = false;
      }
    });
  }
}
