import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogService } from '../core/catalog.service';

@Component({
  selector: 'sz-footer',
  imports: [RouterLink],
  template: `
    <div class="perks">
      <div class="container perk-row">
        <div class="perk"><i class="fas fa-truck-fast"></i><div><strong>Free delivery</strong><span>On every order, no minimum</span></div></div>
        <div class="perk"><i class="fas fa-money-bill-wave"></i><div><strong>Cash on delivery</strong><span>Pay when your order arrives</span></div></div>
        <div class="perk"><i class="fas fa-shield-halved"></i><div><strong>Secure payments</strong><span>UPI, cards &amp; netbanking via Razorpay</span></div></div>
        <div class="perk"><i class="fas fa-headset"></i><div><strong>Friendly support</strong><span>Mon–Fri, 9 AM – 6 PM</span></div></div>
      </div>
    </div>

    <div class="main">
      <div class="container cols">
        <div class="col about">
          <a routerLink="/" class="brand">Shop<b>Zone</b></a>
          <p>Your friendly neighbourhood store for everyday essentials — groceries, snacks, personal care and more, delivered to your door.</p>
        </div>
        <div class="col">
          <h4>Shop</h4>
          <a routerLink="/products">All products</a>
          @for (c of catalog.categories().slice(0, 5); track c.name) {
            <a routerLink="/products" [queryParams]="{ category: c.name }">{{ c.name }}</a>
          }
        </div>
        <div class="col">
          <h4>Help</h4>
          <a routerLink="/help">Help Center &amp; FAQ</a>
          <a routerLink="/help" fragment="delivery">Delivery</a>
          <a routerLink="/help" fragment="payments">Payments</a>
          <a routerLink="/help" fragment="cancellations">Cancellations &amp; returns</a>
          <a routerLink="/contact">Contact us</a>
        </div>
        <div class="col">
          <h4>Account</h4>
          <a routerLink="/account">My profile</a>
          <a routerLink="/orders">My orders</a>
          <a routerLink="/wishlist">Wishlist</a>
          <a routerLink="/cart">Cart</a>
        </div>
        <div class="col">
          <h4>Company</h4>
          <a routerLink="/about">About us</a>
          <a routerLink="/terms">Terms of use</a>
          <a routerLink="/privacy">Privacy policy</a>
          <address>
            <span><i class="fas fa-location-dot"></i> 123 E-Commerce St, Shopville, SZ 12345</span>
            <a href="tel:+919876543210"><i class="fas fa-phone"></i> +91 98765 43210</a>
            <a href="mailto:info&#64;shopzone.com"><i class="fas fa-envelope"></i> info&#64;shopzone.com</a>
          </address>
        </div>
      </div>
    </div>

    <div class="bottom">
      <div class="container spread wrap">
        <span>© {{ year }} ShopZone. All rights reserved.</span>
        <span class="pay" aria-label="Accepted payment methods">
          <i class="fab fa-cc-visa" title="Visa"></i>
          <i class="fab fa-cc-mastercard" title="Mastercard"></i>
          <span class="pill">UPI</span>
          <span class="pill">Net Banking</span>
          <span class="pill">COD</span>
        </span>
      </div>
    </div>
  `,
  styles: `
    :host { display: block; margin-top: 32px; }
    .perks { background: #fff; border-top: 1px solid var(--border); }
    .perk-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; padding-top: 20px; padding-bottom: 20px; }
    .perk { display: flex; gap: 12px; align-items: center; }
    .perk i { font-size: 1.5rem; color: var(--orange-500); width: 32px; text-align: center; }
    .perk div { display: flex; flex-direction: column; }
    .perk span { color: var(--text-muted); font-size: 0.82rem; }
    .main { background: var(--navy-900); color: #c9d1e3; padding: 36px 0 24px; }
    .cols { display: grid; grid-template-columns: 1.6fr repeat(4, 1fr); gap: 24px; }
    .col { display: flex; flex-direction: column; gap: 8px; font-size: 0.88rem; }
    .col h4 { color: #8d99b8; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.08em; margin-bottom: 4px; }
    .col a { color: #e6ebf5; }
    .about p { color: #aab4cc; line-height: 1.6; max-width: 320px; }
    .brand { font-size: 1.4rem; font-weight: 700; color: #fff !important; }
    .brand b { color: var(--orange-500); }
    address { font-style: normal; display: flex; flex-direction: column; gap: 6px; margin-top: 8px; color: #aab4cc; }
    address i { width: 16px; color: #8d99b8; }
    .bottom { background: var(--navy-950); color: #8d99b8; font-size: 0.82rem; padding: 14px 0; }
    .wrap { flex-wrap: wrap; }
    .pay { display: flex; align-items: center; gap: 8px; }
    .pay i { font-size: 1.6rem; color: #c9d1e3; }
    .pill { border: 1px solid #3a4870; border-radius: 4px; padding: 2px 8px; color: #c9d1e3; font-size: 0.75rem; }
    @media (max-width: 900px) {
      .perk-row { grid-template-columns: repeat(2, 1fr); }
      .cols { grid-template-columns: repeat(2, 1fr); }
      .about { grid-column: 1 / -1; }
    }
    @media (max-width: 480px) { .perk-row { grid-template-columns: 1fr; } }
  `
})
export class Footer {
  protected catalog = inject(CatalogService);
  protected year = new Date().getFullYear();
}
