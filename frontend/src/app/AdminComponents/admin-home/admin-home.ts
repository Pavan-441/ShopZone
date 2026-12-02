import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, NavigationEnd } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { DataService } from '../../data-service';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';

@Component({
  standalone: true,
  selector: 'app-admin-home',
  imports: [CommonModule, RouterModule],
  templateUrl: './admin-home.html',
  styleUrl: './admin-home.css'
})
export class AdminHome implements OnInit, OnDestroy {
  users: any[] = [];
  message: string = '';
  messageType: 'success' | 'error' | 'info' | '' = '';
  private routerSubscription: Subscription | undefined;
  private usersDataSubscription: Subscription | undefined;
  private isInitialLoad = true;

  constructor(
    private http: HttpClient,
    private router: Router,
    private dataService: DataService,
    private cdr: ChangeDetectorRef
  ) {
    // Listen for route changes to reload data
    this.routerSubscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      if (event.urlAfterRedirects === '/admin-home') {
        if (!this.isInitialLoad) {
          console.log('NavigationEnd event for /admin-home detected. Checking login and loading users...');
          this.checkAdminLoginAndLoadUsers();
        }
        this.isInitialLoad = false;
      }
    });
  }

  ngOnInit(): void {
    console.log('AdminHome ngOnInit called. Checking login and loading users...');
    this.checkAdminLoginAndLoadUsers();
  }

  ngOnDestroy(): void {
    console.log('AdminHomeComponent: ngOnDestroy called. Unsubscribing from subscriptions.');
    this.routerSubscription?.unsubscribe();
    this.usersDataSubscription?.unsubscribe(); // Ensure users data subscription is also unsubscribed
  }

  checkAdminLoginAndLoadUsers(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return;
    }
    const isAdminLoggedIn = localStorage.getItem('isAdminLoggedIn');
    console.log('checkAdminLoginAndLoadUsers: isAdminLoggedIn from localStorage:', isAdminLoggedIn);

    if (isAdminLoggedIn !== 'true') {
      this.showMessage("Access Denied. Please log in as an admin.", 'error');
      if (this.router.url !== '/admin') {
        this.router.navigate(['/admin']);
      }
      this.cdr.detectChanges();
      return;
    }
    this.loadUsers();
  }

  loadUsers(): void {
    console.log('loadUsers method called.');
    this.usersDataSubscription?.unsubscribe();
    this.usersDataSubscription = this.dataService.getUsers().subscribe({
      next: (data: any[]) => {
        console.log("Fetched users successfully:", data);
        this.users = data || [];
        this.clearMessage();
        if (this.users.length === 0) {
          this.showMessage("No users found in the database.", 'info');
        } else {
          this.clearMessage();
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error("Error loading users:", err);
        this.showMessage("Failed to load users: " + (err.error?.message || "Server error. Please check backend."), 'error');
        this.users = [];
        this.cdr.detectChanges();
      }
    });
  }

  logoutAdmin(): void {
    localStorage.removeItem('isAdminLoggedIn');
    localStorage.removeItem('adminEmail');
    localStorage.removeItem('isLoggedIn');
    localStorage.removeItem('userId');
    this.router.navigate(['/admin']);
    this.showMessage("Logged out successfully!", 'success');
    this.cdr.detectChanges();
  }

  showMessage(msg: string, type: 'success' | 'error' | 'info'): void {
    this.message = msg;
    this.messageType = type;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.clearMessage();
    }, 3000);
  }

  clearMessage(): void {
    this.message = '';
    this.messageType = '';
    this.cdr.detectChanges();
  }

  trackByUserId(index: number, user: any): number {
    return user.id;
  }
}