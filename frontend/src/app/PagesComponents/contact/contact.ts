import { Component, ChangeDetectorRef } from '@angular/core';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { Footer } from '../../ReusableComponents/footer/footer';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { DataService } from '../../data-service';

@Component({
  standalone: true,
  selector: 'app-contact',
  imports: [CommonModule, FormsModule, Navbar, Footer],
  templateUrl: './contact.html',
  styleUrl: './contact.css'
})
export class Contact {
  contactForm = {
    name: '',
    email: '',
    subject: '',
    message: ''
  };
  message: string = '';
  messageType: 'success' | 'error' | 'info' | '' = '';
  isSubmitting: boolean = false;

  constructor(
    private dataService: DataService,
    private cdr: ChangeDetectorRef
  ) {}

  onSubmit(): void {
    this.clearMessage();
    // Basic form validation
    if (!this.contactForm.name?.trim() || !this.contactForm.email?.trim() || !this.contactForm.subject?.trim() || !this.contactForm.message?.trim()) {
      this.showMessage('Please fill in all required fields.', 'error');
      return;
    }

    // Simple email format check
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(this.contactForm.email.trim())) {
      this.showMessage('Please enter a valid email address.', 'error');
      return;
    }

    this.isSubmitting = true;
    this.cdr.detectChanges();
    const payload = {
      name: this.contactForm.name.trim(),
      email: this.contactForm.email.trim(),
      subject: this.contactForm.subject.trim(),
      message: this.contactForm.message.trim()
    };

    this.dataService.submitContact(payload).subscribe({
      next: (response: any) => {
        this.isSubmitting = false;
        const msg = response?.message || 'Thank you for your message! We will get back to you soon.';
        this.showMessage(msg, 'success');
        this.contactForm = {
          name: '',
          email: '',
          subject: '',
          message: ''
        };
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.isSubmitting = false;
        console.error('Contact form submission error:', err);
        const errorMsg = err.error?.message || (typeof err.error === 'string' ? err.error : 'Failed to send message. Please try again later.');
        this.showMessage(errorMsg, 'error');
        this.cdr.detectChanges();
      }
    });
  }

  // Helper methods for messages (reused)
  showMessage(msg: string, type: 'success' | 'error' | 'info'): void {
    this.message = msg;
    this.messageType = type;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.clearMessage();
    }, 4000);
  }

  clearMessage(): void {
    this.message = '';
    this.messageType = '';
    this.cdr.detectChanges();
  }
}
