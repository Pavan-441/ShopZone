import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'sz-about',
  imports: [RouterLink],
  template: `
    <div class="container page narrow">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> <i class="fas fa-chevron-right"></i> <span>About us</span></nav>
      <section class="card card-pad prose">
        <h1>About ShopZone</h1>
        <p class="lead">ShopZone is your friendly neighbourhood store, online. We bring everyday essentials — drinks, dairy, snacks, personal care and more — to your door, with free delivery and honest prices.</p>
        <div class="values">
          <div><i class="fas fa-tags"></i><h3>Fair prices</h3><p>The price you see is the price you pay. No hidden delivery fees.</p></div>
          <div><i class="fas fa-truck-fast"></i><h3>Quick delivery</h3><p>Most orders reach you within 2–3 working days.</p></div>
          <div><i class="fas fa-hand-holding-heart"></i><h3>Real support</h3><p>Questions about an order? A real person will help you.</p></div>
        </div>
        <div class="row">
          <a routerLink="/products" class="btn btn-accent">Start shopping</a>
          <a routerLink="/contact" class="btn btn-outline">Get in touch</a>
        </div>
      </section>
    </div>
  `,
  styleUrl: './prose.css'
})
export class About {}

@Component({
  selector: 'sz-legal',
  imports: [RouterLink],
  template: `
    <div class="container page narrow">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> <i class="fas fa-chevron-right"></i> <span>{{ doc() === 'terms' ? 'Terms of use' : 'Privacy policy' }}</span></nav>
      <article class="card card-pad prose">
        @if (doc() === 'terms') {
          <h1>Terms of use</h1>
          <p class="alert warning"><i class="fas fa-triangle-exclamation"></i> Template text — have these terms reviewed before going live.</p>
          <h2>Using ShopZone</h2>
          <p>By creating an account or placing an order you agree to these terms. You are responsible for keeping your login details safe and for all activity on your account.</p>
          <h2>Orders and pricing</h2>
          <p>All prices are in Indian Rupees and include applicable taxes. An order is confirmed once you receive an order number. We may cancel an order if an item is unavailable, and will refund any payment made.</p>
          <h2>Payments</h2>
          <p>Online payments are processed securely by Razorpay. Cash on delivery orders are paid when the order is delivered.</p>
          <h2>Cancellations and returns</h2>
          <p>You can cancel an order from My Orders until it ships. Online payments for cancelled orders are refunded to the original payment method. Report damaged or incorrect items within 48 hours of delivery.</p>
          <h2>Contact</h2>
          <p>Questions about these terms? <a routerLink="/contact">Contact us</a>.</p>
        } @else {
          <h1>Privacy policy</h1>
          <p class="alert warning"><i class="fas fa-triangle-exclamation"></i> Template text — have this policy reviewed before going live.</p>
          <h2>What we collect</h2>
          <p>Your name, email address, delivery address, phone number and order history, so we can process and deliver your orders.</p>
          <h2>How we use it</h2>
          <p>To fulfil orders, provide customer support and keep your account secure. We do not sell your personal information.</p>
          <h2>Payments</h2>
          <p>Card and UPI details are handled by Razorpay. ShopZone never sees or stores them.</p>
          <h2>Data stored in your browser</h2>
          <p>Your login session, wishlist and recently viewed products are kept in your browser’s local storage. Logging out clears your session. Saved delivery addresses are stored with your account.</p>
          <h2>Your choices</h2>
          <p>You can update your details in My Account, or <a routerLink="/contact">contact us</a> to ask for your data to be deleted.</p>
        }
      </article>
    </div>
  `,
  styleUrl: './prose.css'
})
export class Legal {
  readonly doc = input<'terms' | 'privacy'>('terms');
}

@Component({
  selector: 'sz-not-found',
  imports: [RouterLink],
  template: `
    <div class="container page">
      <div class="card empty">
        <div class="empty-icon"><i class="fas fa-map-signs"></i></div>
        <h1>We couldn’t find that page</h1>
        <p>The link may be broken or the page may have moved. Try searching, or head back to the home page.</p>
        <div class="row">
          <a routerLink="/" class="btn btn-primary">Go to home</a>
          <a routerLink="/products" class="btn btn-outline">Browse products</a>
          <a routerLink="/help" class="btn btn-ghost">Help Center</a>
        </div>
      </div>
    </div>
  `
})
export class NotFound {}
