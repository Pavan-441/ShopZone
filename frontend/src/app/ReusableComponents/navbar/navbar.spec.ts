import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { DataService } from '../../data-service';

import { Navbar } from './navbar';

describe('Navbar', () => {
  let component: Navbar;
  let fixture: ComponentFixture<Navbar>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Navbar],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Navbar);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should update auth state from localStorage', () => {
    spyOn(localStorage, 'getItem').and.callFake((key: string) => {
      if (key === 'isLoggedIn') return 'true';
      if (key === 'userName') return 'John Doe';
      return null;
    });

    component.ngOnInit();
    expect(component.isLoggedIn).toBeTrue();
    expect(component.userName).toBe('John Doe');
  });

  it('should clear auth state on logout', () => {
    component.isLoggedIn = true;
    component.userName = 'John Doe';

    component.logout();

    expect(component.isLoggedIn).toBeFalse();
    expect(component.userName).toBeNull();
  });
});
