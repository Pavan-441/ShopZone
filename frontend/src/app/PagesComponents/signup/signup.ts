import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { DataService } from '../../data-service';

@Component({
  standalone: true,
  selector: 'app-signup',
  imports: [RouterModule, ReactiveFormsModule, CommonModule, Navbar],
  templateUrl: './signup.html',
  styleUrl: './signup.css'
})
export class Signup {
  signupForm: FormGroup;
  errorMessage = '';
  successMessage = '';

  constructor(
    private fb: FormBuilder,
    private router: Router,
    private dataService: DataService,
    private cdr: ChangeDetectorRef
  ) {
    this.signupForm = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]]
    });
  }

  onSubmit(): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (this.signupForm.invalid) {
      this.errorMessage = 'Please fill all fields with valid information (password min 6 chars).';
      this.cdr.detectChanges();
      return;
    }

    const signupData = this.signupForm.value;

    this.dataService.register(signupData).subscribe({
      next: (res) => {
        if (res === 'Registered Successfully') {
          this.successMessage = res;
          setTimeout(() => this.router.navigate(['/login']), 1500);
        } else {
          this.errorMessage = res;
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Registration error:', err);
        this.errorMessage = err.error?.message || 'Registration failed. Try again.';
        this.cdr.detectChanges();
      }
    });
  }
}
