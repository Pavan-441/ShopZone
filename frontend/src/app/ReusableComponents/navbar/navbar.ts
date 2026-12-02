import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { RouterModule, Router, NavigationEnd } from '@angular/router';
import { DataService } from '../../data-service';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';

@Component({
  standalone: true,
  selector: 'app-navbar',
  imports: [RouterModule, CommonModule],
  templateUrl: './navbar.html',
  styleUrl: './navbar.css'
})
export class Navbar implements OnInit, OnDestroy {
  logoPath: any = 'assets/ShopZone Logo.png';
  isLoggedIn = false;
  userName: string | null = null;
  private routerSubscription?: Subscription;

  constructor(
    private service: DataService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {
    this.routerSubscription = this.router.events?.subscribe(event => {
      if (event instanceof NavigationEnd) {
        this.updateAuthState();
        this.cdr.detectChanges();
      }
    });
  }

  ngOnInit(): void {
    this.updateAuthState();
    this.cdr.detectChanges();
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe();
  }

  private updateAuthState(): void {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      this.isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
      this.userName = localStorage.getItem('userName');
    }
  }

  logout(): void {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      localStorage.removeItem('isLoggedIn'); 
      localStorage.removeItem('userId');
      localStorage.removeItem('userName');
      localStorage.removeItem('userEmail');
      localStorage.removeItem('cartId');
    }
    this.isLoggedIn = false;
    this.userName = null;
    this.cdr.detectChanges();
    this.router.navigate(['/login']);
  }
}
