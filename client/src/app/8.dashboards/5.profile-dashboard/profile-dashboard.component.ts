import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { StandardService } from '../../5.standard/standard.service';
import { StudentService } from '../../3.1.student/student.service';
import { AuthService } from '../../core/services/auth.service';
import { StudentLayoutComponent } from '../0.utils/3.student-layout/student-layout.component';

@Component({
  selector: 'app-profile-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, StudentLayoutComponent],
  templateUrl: './profile-dashboard.component.html',
  styleUrls: [
    '../0.utils/3.student-layout/student-shared.css',
    './profile-dashboard.component.css',
  ],
})
export class ProfileDashboardComponent {
  isEditProfileOpen = false;
  schoolId!: number;
  standardId!: number;
  studentId!: number;

  studentName = 'John Doe';
  adhaarNumber = '2222-2222-2222';
  standardName = '3rd';

  constructor(
    private route: ActivatedRoute,
    private standardService: StandardService,
    private studentService: StudentService,
    private authService: AuthService
  ) {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.standardId = +params['standardId'];
      this.studentId = +params['studentId'];

      this.studentService.get(this.studentId).subscribe((data) => {
        this.studentName = data.name;
        this.adhaarNumber = data.adhaar;
      });
      this.standardService.get(this.standardId).subscribe((data) => {
        this.standardName = data.name;
      });
    });
  }

  logout(): void {
    this.authService.logout();
  }
}
