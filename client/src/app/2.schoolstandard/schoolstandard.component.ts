import { CommonModule } from '@angular/common';
import { Component, OnInit } from '@angular/core';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
} from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatOptionModule } from '@angular/material/core';
import { Router } from '@angular/router';
import { ActivatedRoute } from '@angular/router';
import { forkJoin } from 'rxjs';

import { ISchoolStandard } from './schoolstandard.model';
import { SchoolStandardService } from './schoolstandard.service';
import { StandardService } from '../5.standard/standard.service';
import { IStandard } from '../5.standard/standard.model';
import { MatSelectModule } from '@angular/material/select';
import { Location } from '@angular/common';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SchoolService } from '../1.school/school.service';


@Component({
  selector: 'app-schoolstandard',
  imports: [
    CommonModule,
    MatTableModule,
    MatCardModule,
    MatIconModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatOptionModule,
    MatSelectModule,
    MatTooltipModule,
  ],
  templateUrl: './schoolstandard.component.html',
  styleUrls: ['./schoolstandard.component.css'],
})
export class SchoolStandardComponent implements OnInit {
  schoolId = 0;
  standard = 0;
  institutionType: 'school' | 'college' | null = null;
  standardList: IStandard[] = [];
  get isSchool(): boolean {
    return this.institutionType === 'school';
  }

  displayedColumns: string[] = ['name', 'actions'];
  dataSource: ISchoolStandard[] = [];
  isFormVisible = false;
  
  currentSchoolStandardId: number | null = null;
  schoolstandardForm!: FormGroup;

  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private schoolstandardService: SchoolStandardService,
    private standardService: StandardService,
    private schoolService: SchoolService,
    private location: Location
  ) {}

  goBack(): void {
    this.location.back();
  }

  ngOnInit(): void {
    this.route.params.subscribe((params) => {
      this.schoolId = +params['schoolId'];
      this.loadSchoolStandards();
      this.initForm();
    });
  }

  loadSchoolStandards(): void {
    forkJoin({
      school: this.schoolService.get(this.schoolId),
      standardList: this.standardService.getAll(),
      dataSource: this.schoolstandardService.getAll(this.schoolId),
    }).subscribe(({ school, standardList, dataSource }) => {
      this.institutionType = school.institutionType ?? null;
      this.standardList = standardList.filter((item) =>
        this.isSchool
          ? item.standardType === 'school_standard'
          : item.standardType === 'college_semester' || !item.standardType
      );
      this.dataSource = dataSource;

      this.dataSource = dataSource.map((item) => {
        const standard = standardList.find(
          (eachStandard) => eachStandard.Id === item.standard
        );
        return {
          ...item,
          name: standard ? standard.name : '', 
        };
      });
    });
  }

  initForm(): void {
    this.schoolstandardForm = this.fb.group({
      Id: [null, []],
      standard: [null, []], 
    });
  }

  toggleForm(): void {
    this.isFormVisible = !this.isFormVisible;
    
    this.schoolstandardForm.reset();
  }

  
  
  
  
  
  

  deleteSchoolStandard(schoolstandardId: number): void {
    this.schoolstandardService.delete(schoolstandardId).subscribe(() => {
      this.loadSchoolStandards();
    });
  }

  onStudents(schoolstandardId: number, standardId: number) {
    this.router.navigate([
      'student/school',
      this.schoolId,
      'standard',
      standardId,
    ]);
  }

  onTeachers(schoolstandardId: number, standardId: number) {
    this.router.navigate([
      'teacher/school',
      this.schoolId,
      'standard',
      standardId,
    ]);
  }

  openStandardCatalog(): void {
    this.router.navigate(['/standard'], {
      queryParams: {
        standardType: this.isSchool ? 'school_standard' : 'college_semester',
      },
    });
  }

  onSubmit(): void {
    if (this.schoolstandardForm.valid) {
      const schoolstandard = {
        ...this.schoolstandardForm.value,
        school: this.schoolId,
      };

      this.schoolstandardService.add(schoolstandard).subscribe(() => {
        this.loadSchoolStandards();
        this.toggleForm();
      });
    }
  }

  getErrorMessages(controlName: string): string[] {
    const control = this.schoolstandardForm.get(controlName);
    if (control?.touched && control?.invalid) {
      const errors: { [key: string]: string } = {
        required: 'This field is required.',
        minlength: 'Too short.',
        maxlength: 'Too long.',
        pattern: 'Invalid format.',
      };

      
      if (
        controlName === 'standard' &&
        control.errors &&
        control.errors['required']
      ) {
        return ['Standard selection is required.'];
      }

      return Object.keys(control.errors || {}).map((key) => errors[key]);
    }
    return [];
  }
}
