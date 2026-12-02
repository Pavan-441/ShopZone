import { CommonModule } from '@angular/common';
import { Component, ChangeDetectorRef } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule, Router } from '@angular/router';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { DataService } from '../../data-service';

@Component({
  standalone: true,
  selector: 'app-login',
  imports: [RouterModule, ReactiveFormsModule, Navbar, CommonModule],
  templateUrl: './login.html',
  styleUrl: './login.css'
})
export class Login {
  loginForm: FormGroup;
  errorMessage = '';
  successMessage = '';

  constructor(
    private router: Router,
    private fb: FormBuilder,
    private dataService: DataService,
    private cdr: ChangeDetectorRef
  ) {
    this.loginForm = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      password: ['', Validators.required]
    });
  }

  onSubmit(): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (this.loginForm.invalid) {
      this.errorMessage = 'Please enter a valid email and password.';
      this.cdr.detectChanges();
      return;
    }

    const loginData = this.loginForm.value;

    this.dataService.login(loginData).subscribe({
      next: (response: any) => {
        if (response && (response.message === 'Login successful' || response.userId || response.id)) {
          if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
            const userId = response.userId || response.id;
            if (userId) {
              localStorage.setItem('userId', userId.toString());
            }
            localStorage.setItem('isLoggedIn', 'true');
            if (response.name) {
              localStorage.setItem('userName', response.name);
            }
            if (response.email) {
              localStorage.setItem('userEmail', response.email);
            }
            if (response.cartId) {
              localStorage.setItem('cartId', response.cartId.toString());
            }

            // Clear any conflicting admin session
            localStorage.removeItem('isAdminLoggedIn');
            localStorage.removeItem('adminEmail');
          }

          this.successMessage = 'Login successful! Redirecting...';
          setTimeout(() => {
            this.router.navigate(['/home']);
          }, 400);
        } else {
          this.errorMessage = response?.message || 'Login failed.';
        }
        this.cdr.detectChanges();
      },
      error: (error: any) => {
        console.error('Login error:', error);
        if (error.status === 401) {
          this.errorMessage = error.error?.message || 'Invalid email or password.';
        } else if (error.error?.message) {
          this.errorMessage = error.error.message;
        } else {
          this.errorMessage = 'Login failed. Please try again.';
        }
        this.cdr.detectChanges();
      }
    });
  }
}
