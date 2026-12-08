import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../environments/environment';
import { AuthService } from './auth.service';
import { CartService, GUEST_CART_KEY } from './cart.service';
import { CartItem } from './models';

const base = environment.apiBaseUrl;
const tea = { id: 7, name: 'Tea', price: 140 };
const milk = { id: 2, name: 'Milk', price: 9 };

describe('CartService', () => {
  let cart: CartService;
  let http: HttpTestingController;

  const flushEffects = () => TestBed.inject(ApplicationRef).tick();
  const nextTurn = () => new Promise(r => setTimeout(r));

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()]
    });
    cart = TestBed.inject(CartService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  function login(): void {
    TestBed.inject(AuthService).startSession({ userId: 17, name: 'Asha Rao', email: 'asha@example.test' }, 'asha@example.test');
    flushEffects();
  }

  it('starts empty and does not call the API when logged out', () => {
    flushEffects();
    expect(cart.items()).toEqual([]);
    expect(cart.count()).toBe(0);
    http.expectNone(`${base}/cartitems/user/17`);
  });

  it('loads the cart on login and derives count and subtotal', async () => {
    login();
    http.expectOne(`${base}/cartitems/user/17`).flush([
      { id: 1, quantity: 2, products: tea },
      { id: 2, quantity: 3, products: milk }
    ] satisfies CartItem[]);
    await nextTurn();

    expect(cart.count()).toBe(5);
    expect(cart.subtotal()).toBe(2 * 140 + 3 * 9);
    expect(cart.itemFor(7)?.quantity).toBe(2);
  });

  it('adds an item and refreshes from the server', async () => {
    login();
    http.expectOne(`${base}/cartitems/user/17`).flush([]);
    await nextTurn();

    const done = cart.add(tea, 2);
    const post = http.expectOne(`${base}/cartitems`);
    expect(post.request.body).toEqual({ userId: 17, productId: 7, quantity: 2 });
    post.flush('Item added');
    await nextTurn();
    http.expectOne(`${base}/cartitems/user/17`).flush([{ id: 9, quantity: 2, products: tea }]);
    await done;

    expect(cart.count()).toBe(2);
  });

  it('rolls back an optimistic quantity change when the server rejects it', async () => {
    login();
    http.expectOne(`${base}/cartitems/user/17`).flush([{ id: 1, quantity: 2, products: tea }]);
    await nextTurn();

    const change = cart.setQuantity(cart.items()[0], 5);
    expect(cart.count()).toBe(5);
    http.expectOne(`${base}/cartitem/1`).flush('nope', { status: 500, statusText: 'Server Error' });
    await expectAsync(change).toBeRejected();

    expect(cart.count()).toBe(2);
  });

  it('clears items on logout', async () => {
    login();
    http.expectOne(`${base}/cartitems/user/17`).flush([{ id: 1, quantity: 1, products: tea }]);
    await nextTurn();

    TestBed.inject(AuthService).logout();
    flushEffects();

    expect(cart.items()).toEqual([]);
  });

  it('keeps a guest cart in this browser without calling the API', async () => {
    flushEffects();
    await cart.add(tea, 2);
    await cart.add(tea, 1);
    await cart.add(milk);

    expect(cart.count()).toBe(4);
    expect(cart.itemFor(7)?.quantity).toBe(3);
    expect(JSON.parse(localStorage.getItem(GUEST_CART_KEY)!).length).toBe(2);

    await cart.remove(cart.itemFor(2)!);
    expect(cart.count()).toBe(3);
    http.expectNone(`${base}/cartitems`);
  });

  it('moves the guest cart into the account on login, capped at the item limit', async () => {
    flushEffects();
    await cart.add(tea, 8);
    await cart.add(milk, 1);

    login();
    http.expectOne(`${base}/cartitems/user/17`).flush([{ id: 1, quantity: 5, products: tea }] satisfies CartItem[]);
    await nextTurn();
    const teaPost = http.expectOne(`${base}/cartitems`);
    expect(teaPost.request.body).toEqual({ userId: 17, productId: 7, quantity: 5 });
    teaPost.flush('Item added');
    await nextTurn();
    const milkPost = http.expectOne(`${base}/cartitems`);
    expect(milkPost.request.body).toEqual({ userId: 17, productId: 2, quantity: 1 });
    milkPost.flush('Item added');
    await nextTurn();
    http.expectOne(`${base}/cartitems/user/17`).flush([
      { id: 1, quantity: 10, products: tea },
      { id: 2, quantity: 1, products: milk }
    ] satisfies CartItem[]);
    await nextTurn();

    expect(cart.count()).toBe(11);
    expect(localStorage.getItem(GUEST_CART_KEY)).toBeNull();
  });
});
