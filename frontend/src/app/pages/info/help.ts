import { Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

interface Faq { q: string; a: string }
interface Topic { id: string; title: string; icon: string; faqs: Faq[] }

const TOPICS: Topic[] = [
  {
    id: 'orders',
    title: 'Orders & tracking',
    icon: 'fa-box',
    faqs: [
      { q: 'How do I track my order?', a: 'Go to My Orders and open the order. The progress bar shows whether it has been placed, is being processed, has shipped or has been delivered.' },
      { q: 'Can I change my order after placing it?', a: 'Orders can’t be edited once placed. Cancel it from My Orders before it ships and place a new one, or contact us and we’ll help.' },
      { q: 'Where can I find my invoice?', a: 'Open the order in My Orders and use the Invoice button to print or save it as a PDF.' }
    ]
  },
  {
    id: 'delivery',
    title: 'Delivery',
    icon: 'fa-truck-fast',
    faqs: [
      { q: 'How much does delivery cost?', a: 'Delivery is free on every order, with no minimum order value.' },
      { q: 'How long does delivery take?', a: 'Most orders arrive within 2–3 working days. You can follow progress in My Orders.' },
      { q: 'Can I save more than one address?', a: 'Yes. Add, edit or remove addresses in My Account → Manage addresses, and pick any of them at checkout. Your default address is selected automatically.' }
    ]
  },
  {
    id: 'payments',
    title: 'Payments',
    icon: 'fa-credit-card',
    faqs: [
      { q: 'Which payment methods do you accept?', a: 'Cash on delivery, plus UPI, debit and credit cards and netbanking through Razorpay.' },
      { q: 'Is it safe to pay online?', a: 'Yes. Online payments are processed by Razorpay; ShopZone never sees or stores your card details.' },
      { q: 'My payment failed but money was deducted. What now?', a: 'If no order was created, the bank usually reverses the amount within 5–7 working days. Contact us with the payment ID if it doesn’t.' }
    ]
  },
  {
    id: 'cancellations',
    title: 'Cancellations & returns',
    icon: 'fa-rotate-left',
    faqs: [
      { q: 'How do I cancel an order?', a: 'Open the order in My Orders and choose Cancel order. You can cancel any time before it ships, whether you chose Cash on Delivery or paid online.' },
      { q: 'I cancelled an order I paid for online. When do I get my money back?', a: 'The refund goes back to your original payment method, usually within 5–7 working days. The order shows “Refund pending” until then.' },
      { q: 'What if an item arrives damaged or wrong?', a: 'Contact us within 48 hours of delivery with your order number and a photo, and we’ll arrange a replacement or refund.' },
      { q: 'How long do refunds take?', a: 'Refunds for online payments go back to the original payment method, usually within 5–7 working days.' }
    ]
  },
  {
    id: 'account',
    title: 'Account',
    icon: 'fa-user',
    faqs: [
      { q: 'How do I update my name, email or password?', a: 'Go to My Account. You can edit your details and change your password there.' },
      { q: 'Where is my wishlist saved?', a: 'Your wishlist is saved in the browser you use to shop, so it’s available whenever you log in on that device.' }
    ]
  }
];

@Component({
  selector: 'sz-help',
  imports: [RouterLink],
  template: `
    <div class="hero">
      <div class="container">
        <h1>How can we help?</h1>
        <div class="search">
          <i class="fas fa-magnifying-glass"></i>
          <input class="input" type="search" placeholder="Search for answers, e.g. refund" aria-label="Search help articles" [value]="query()" (input)="query.set($any($event.target).value)" />
        </div>
      </div>
    </div>

    <div class="container page">
      <div class="topics">
        @for (t of topics; track t.id) {
          <a class="card topic" routerLink="/help" [fragment]="t.id"><i class="fas" [class]="'fas ' + t.icon"></i> {{ t.title }}</a>
        }
      </div>

      @for (t of visible(); track t.id) {
        <section class="card section" [id]="t.id">
          <div class="card-head"><h2><i class="fas" [class]="'fas ' + t.icon"></i> {{ t.title }}</h2></div>
          @for (f of t.faqs; track f.q) {
            <details [open]="!!query()">
              <summary>{{ f.q }}</summary>
              <p>{{ f.a }}</p>
            </details>
          }
        </section>
      } @empty {
        <div class="card empty"><p>No answers match “{{ query() }}”. Try another word, or contact us below.</p></div>
      }

      <section class="card card-pad still">
        <div><h2>Still need help?</h2><p class="muted">Our team is available Monday to Friday, 9 AM – 6 PM.</p></div>
        <a routerLink="/contact" class="btn btn-accent">Contact us</a>
      </section>
    </div>
  `,
  styles: `
    .hero { background: linear-gradient(120deg, var(--navy-800), var(--blue-600)); padding: 40px 0; color: #fff; }
    .hero h1 { color: #fff; margin-bottom: 16px; }
    .search { position: relative; max-width: 560px; }
    .search i { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); color: var(--text-subtle); }
    .search .input { padding-left: 40px; min-height: 50px; border: 0; }
    .topics { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .topic { display: flex; align-items: center; gap: 10px; padding: 16px; color: var(--text); font-weight: 600; }
    .topic:hover { text-decoration: none; box-shadow: var(--shadow); }
    .topic i, .section h2 i { color: var(--orange-500); }
    .section { margin-bottom: 12px; }
    .section h2 { font-size: 1.05rem; display: flex; gap: 10px; align-items: center; }
    details { border-bottom: 1px solid var(--border); padding: 0 20px; }
    details:last-child { border-bottom: 0; }
    summary { cursor: pointer; padding: 14px 0; font-weight: 500; list-style: none; display: flex; justify-content: space-between; gap: 12px; }
    summary::after { content: '+'; color: var(--text-subtle); font-size: 1.2rem; line-height: 1; }
    details[open] summary::after { content: '−'; }
    details p { padding: 0 0 14px; color: var(--text-muted); line-height: 1.6; }
    .still { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 4px; }
  `
})
export class Help {
  protected readonly topics = TOPICS;
  protected query = signal('');
  protected visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return TOPICS;
    return TOPICS.map(t => ({ ...t, faqs: t.faqs.filter(f => `${f.q} ${f.a}`.toLowerCase().includes(q)) })).filter(t => t.faqs.length);
  });
}
