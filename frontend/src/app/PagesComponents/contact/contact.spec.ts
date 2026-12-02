import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Contact } from './contact';
import { DataService } from '../../data-service';

describe('Contact', () => {
  let component: Contact;
  let fixture: ComponentFixture<Contact>;
  let dataService: DataService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Contact],
      providers: [
        provideZonelessChangeDetection(),
        DataService,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([])
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Contact);
    component = fixture.componentInstance;
    dataService = TestBed.inject(DataService);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should show error when required fields are missing', () => {
    component.contactForm = { name: '', email: '', subject: '', message: '' };
    component.onSubmit();
    expect(component.messageType).toBe('error');
    expect(component.message).toBe('Please fill in all required fields.');
  });

  it('should show error when email format is invalid', () => {
    component.contactForm = { name: 'Alice', email: 'invalid-email', subject: 'Hi', message: 'Hello there' };
    component.onSubmit();
    expect(component.messageType).toBe('error');
    expect(component.message).toBe('Please enter a valid email address.');
  });

  it('should submit form and show success message on successful response', () => {
    spyOn(dataService, 'submitContact').and.returnValue(of({ message: 'Message sent successfully' }));

    component.contactForm = { name: 'Alice', email: 'alice@example.com', subject: 'Help', message: 'Need assistance' };
    component.onSubmit();

    expect(dataService.submitContact).toHaveBeenCalled();
    expect(component.messageType).toBe('success');
    expect(component.message).toBe('Message sent successfully');
    expect(component.contactForm.name).toBe('');
    expect(component.isSubmitting).toBeFalse();
  });

  it('should show error message when submission fails', () => {
    spyOn(dataService, 'submitContact').and.returnValue(throwError(() => ({ error: { message: 'Server down' } })));

    component.contactForm = { name: 'Alice', email: 'alice@example.com', subject: 'Help', message: 'Need assistance' };
    component.onSubmit();

    expect(dataService.submitContact).toHaveBeenCalled();
    expect(component.messageType).toBe('error');
    expect(component.message).toBe('Server down');
    expect(component.isSubmitting).toBeFalse();
  });
});
