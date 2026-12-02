import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { DataService } from '../../data-service';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

describe('DataService', () => {
  let service: DataService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        DataService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(DataService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should submit contact data to POST /contact', () => {
    const contactData = {
      name: 'Alice',
      email: 'alice@example.com',
      subject: 'Inquiry',
      message: 'Need info'
    };
    const mockResponse = { message: 'Message sent successfully' };

    service.submitContact(contactData).subscribe(res => {
      expect(res).toEqual(mockResponse);
    });

    const req = httpMock.expectOne('http://localhost:8080/contact');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(contactData);
    req.flush(mockResponse);
  });
});
