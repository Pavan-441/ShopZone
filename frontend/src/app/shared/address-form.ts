import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AddressService } from '../core/address.service';
import { AuthService } from '../core/auth.service';
import { AddressFields, SavedAddress } from '../core/models';
import { errorMessage } from '../core/toast.service';

// Creates or edits a saved address; emits the saved address so the parent can select it.
@Component({
  selector: 'sz-address-form',
  imports: [ReactiveFormsModule],
  template: `
    <form class="form-grid" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      @if (error()) { <div class="alert error span-2" role="alert"><i class="fas fa-circle-exclamation"></i> {{ error() }}</div> }
      <div class="field">
        <label [for]="id + 'name'">Full name</label>
        <input [id]="id + 'name'" class="input" formControlName="fullName" autocomplete="name" [class.invalid]="bad('fullName')" />
        @if (bad('fullName')) { <span class="field-error">Enter the recipient’s name.</span> }
      </div>
      <div class="field">
        <label [for]="id + 'phone'">Mobile number</label>
        <input [id]="id + 'phone'" class="input" formControlName="phone" inputmode="numeric" maxlength="10" autocomplete="tel-national" [class.invalid]="bad('phone')" />
        @if (bad('phone')) { <span class="field-error">Enter a valid 10-digit mobile number.</span> }
      </div>
      <div class="field span-2">
        <label [for]="id + 'street'">Address (house no., building, street, area)</label>
        <textarea [id]="id + 'street'" class="textarea" rows="2" formControlName="street" autocomplete="street-address" [class.invalid]="bad('street')"></textarea>
        @if (bad('street')) { <span class="field-error">Enter your full address.</span> }
      </div>
      <div class="field">
        <label [for]="id + 'city'">City / Town</label>
        <input [id]="id + 'city'" class="input" formControlName="city" autocomplete="address-level2" [class.invalid]="bad('city')" />
        @if (bad('city')) { <span class="field-error">City is required.</span> }
      </div>
      <div class="field">
        <label [for]="id + 'state'">State</label>
        <input [id]="id + 'state'" class="input" formControlName="state" autocomplete="address-level1" [class.invalid]="bad('state')" />
        @if (bad('state')) { <span class="field-error">State is required.</span> }
      </div>
      <div class="field">
        <label [for]="id + 'pin'">PIN code</label>
        <input [id]="id + 'pin'" class="input" formControlName="pinCode" inputmode="numeric" maxlength="6" autocomplete="postal-code" [class.invalid]="bad('pinCode')" />
        @if (bad('pinCode')) { <span class="field-error">Enter a 6-digit PIN code.</span> }
      </div>
      @if (!value()?.defaultAddress) {
        <label class="check span-2"><input type="checkbox" formControlName="makeDefault" /> Make this my default address</label>
      }
      <div class="span-2 row">
        <button type="submit" class="btn btn-accent" [disabled]="busy()">
          @if (busy()) { <span class="spinner"></span> } {{ submitLabel() }}
        </button>
        @if (cancellable()) { <button type="button" class="btn btn-ghost" (click)="cancelled.emit()">Cancel</button> }
      </div>
    </form>
  `
})
export class AddressForm implements OnInit {
  readonly value = input<SavedAddress | null>(null);
  readonly submitLabel = input('Save address');
  readonly cancellable = input(true);
  readonly saved = output<SavedAddress>();
  readonly cancelled = output<void>();

  private fb = inject(FormBuilder);
  private addresses = inject(AddressService);
  private auth = inject(AuthService);
  protected busy = signal(false);
  protected error = signal<string | null>(null);
  protected readonly id = `addr-${Math.random().toString(36).slice(2, 8)}-`;

  protected form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    phone: ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
    street: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(300)]],
    city: ['', [Validators.required, Validators.maxLength(80)]],
    state: ['', [Validators.required, Validators.maxLength(80)]],
    pinCode: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]],
    makeDefault: [false]
  });

  ngOnInit(): void {
    const v = this.value();
    if (v) {
      const { fullName, phone, street, city, state, pinCode } = v;
      this.form.patchValue({ fullName, phone, street, city, state, pinCode });
    } else {
      this.form.patchValue({ fullName: this.auth.user()?.name ?? '', makeDefault: !this.addresses.addresses().length });
    }
  }

  bad(name: keyof AddressFields): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    const data = this.form.getRawValue();
    try {
      const current = this.value();
      const result = current ? await this.addresses.update(current.id, data) : await this.addresses.add(data);
      this.saved.emit(result);
    } catch (e) {
      this.error.set(errorMessage(e, 'This address couldn’t be saved. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
