import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Signup } from './signup';
import { DataService } from '../../data-service';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';

describe('Signup Component', () => {
  let component: Signup;
  let fixture: ComponentFixture<Signup>;
  let mockDataService: jasmine.SpyObj<DataService>;
  let mockRouter: jasmine.SpyObj<Router>;

  beforeEach(async () => {
    mockDataService = jasmine.createSpyObj('DataService', ['register']);
    mockRouter = jasmine.createSpyObj('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [Signup],
      providers: [
        provideZonelessChangeDetection(),
        { provide: DataService, useValue: mockDataService },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: {} }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Signup);
    component = fixture.componentInstance;
  });

  it('should create the signup component', () => {
    expect(component).toBeTruthy();
  });

  it('should validate form fields', () => {
    expect(component.signupForm.valid).toBeFalse();

    component.signupForm.setValue({
      name: 'Jo',
      email: 'invalid-email',
      password: '123'
    });
    expect(component.signupForm.valid).toBeFalse();

    component.signupForm.setValue({
      name: 'John Doe',
      email: 'john@example.com',
      password: 'password123'
    });
    expect(component.signupForm.valid).toBeTrue();
  });

  it('should reject invalid form submission without calling service', () => {
    component.onSubmit();
    expect(component.errorMessage).toContain('Please fill all fields');
    expect(mockDataService.register).not.toHaveBeenCalled();
  });

  it('should register successfully and display success message', () => {
    component.signupForm.setValue({
      name: 'John Doe',
      email: 'john@example.com',
      password: 'password123'
    });

    mockDataService.register.and.returnValue(of('Registered Successfully'));

    component.onSubmit();

    expect(mockDataService.register).toHaveBeenCalledWith({
      name: 'John Doe',
      email: 'john@example.com',
      password: 'password123'
    });
    expect(component.successMessage).toBe('Registered Successfully');
  });

  it('should handle already existing email response', () => {
    component.signupForm.setValue({
      name: 'John Doe',
      email: 'john@example.com',
      password: 'password123'
    });

    mockDataService.register.and.returnValue(of('User already exists with email john@example.com'));

    component.onSubmit();

    expect(component.errorMessage).toBe('User already exists with email john@example.com');
    expect(component.successMessage).toBe('');
  });
});
