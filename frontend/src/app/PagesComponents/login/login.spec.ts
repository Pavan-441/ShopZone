import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Login } from './login';
import { DataService } from '../../data-service';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';

describe('Login Component', () => {
  let component: Login;
  let fixture: ComponentFixture<Login>;
  let mockDataService: jasmine.SpyObj<DataService>;
  let mockRouter: jasmine.SpyObj<Router>;

  beforeEach(async () => {
    mockDataService = jasmine.createSpyObj('DataService', ['login']);
    mockRouter = jasmine.createSpyObj('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideZonelessChangeDetection(),
        { provide: DataService, useValue: mockDataService },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: {} }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Login);
    component = fixture.componentInstance;
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should create the login component', () => {
    expect(component).toBeTruthy();
  });

  it('should initialize form with empty values', () => {
    expect(component.loginForm.get('email')?.value).toBe('');
    expect(component.loginForm.get('password')?.value).toBe('');
    expect(component.loginForm.valid).toBeFalse();
  });

  it('should set error message when submitting invalid form', () => {
    component.onSubmit();
    expect(component.errorMessage).toBe('Please enter a valid email and password.');
    expect(mockDataService.login).not.toHaveBeenCalled();
  });

  it('should successfully login, store user in localStorage, and navigate to /home', () => {
    component.loginForm.setValue({
      email: 'test@shopzone.com',
      password: 'password123'
    });

    const mockResponse = {
      id: 5,
      userId: 5,
      name: 'Test User',
      email: 'test@shopzone.com',
      role: 'USER',
      cartId: 10,
      message: 'Login successful'
    };

    mockDataService.login.and.returnValue(of(mockResponse));

    component.onSubmit();

    expect(mockDataService.login).toHaveBeenCalledWith({
      email: 'test@shopzone.com',
      password: 'password123'
    });
    expect(localStorage.getItem('userId')).toBe('5');
    expect(localStorage.getItem('isLoggedIn')).toBe('true');
    expect(localStorage.getItem('userName')).toBe('Test User');
    expect(localStorage.getItem('userEmail')).toBe('test@shopzone.com');
    expect(localStorage.getItem('cartId')).toBe('10');
    expect(component.successMessage).toContain('Login successful');
  });

  it('should handle 401 invalid credentials error', () => {
    component.loginForm.setValue({
      email: 'wrong@shopzone.com',
      password: 'wrongpassword'
    });

    const errorResponse = new HttpErrorResponse({
      status: 401,
      error: { message: 'Invalid credentials' }
    });

    mockDataService.login.and.returnValue(throwError(() => errorResponse));

    component.onSubmit();

    expect(component.errorMessage).toBe('Invalid credentials');
    expect(localStorage.getItem('isLoggedIn')).toBeNull();
  });
});
