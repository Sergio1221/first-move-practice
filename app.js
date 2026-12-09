"use strict";

const MAX_QUANTITY = 9;
const COURIER_FEE = 350;
const ORDER_STATUSES = ["Новый", "В обработке", "Собран"];

const storageKeys = {
  cart: "first-move-cart-v1",
  orders: "first-move-orders-v1",
  leads: "first-move-leads-v1"
};

const main = document.querySelector("main");
const statusRegion = document.querySelector("#status");
const productMap = new Map(products.map(product => [product.id, product]));

// В корзине хранятся только идентификатор товара и количество.
let cart = loadCart();
let orders = loadOrders();
let leads = loadLeads();
let staffSignedIn = false;
let lastOrder = null;

// Хранилище браузера
function readData(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Без доступа к хранилищу данные останутся в памяти до перезагрузки.
  }
}

function loadCart() {
  const saved = readData(storageKeys.cart, {});
  const validItems = Object.entries(saved).filter(([id, quantity]) => (
    productMap.has(id) && Number.isInteger(quantity) && quantity > 0 && quantity <= MAX_QUANTITY
  ));
  return Object.fromEntries(validItems);
}

function loadOrders(fallback = []) {
  const saved = readData(storageKeys.orders, fallback);
  if (!Array.isArray(saved)) return [];

  return saved.filter(order => (
    order &&
    /^ПХ-\d{3,12}$/.test(order.id) &&
    Number.isSafeInteger(order.amount) &&
    order.amount >= 0 &&
    ORDER_STATUSES.includes(order.status) &&
    Array.isArray(order.lines) &&
    order.lines.every(line => line && typeof line.name === "string" && Number.isInteger(line.quantity))
  ));
}

function loadLeads(fallback = []) {
  const saved = readData(storageKeys.leads, fallback);
  if (!Array.isArray(saved)) return [];

  return saved.filter(lead => (
    lead &&
    /^З-\d{3,12}$/.test(lead.id) &&
    typeof lead.purpose === "string" &&
    typeof lead.budget === "string"
  ));
}

// Корзина
function items() {
  return Object.entries(cart).map(([id, quantity]) => ({
    product: productMap.get(id),
    quantity
  }));
}

function subtotal() {
  let total = 0;
  for (const { product, quantity } of items()) {
    total += product.price * quantity;
  }
  return total;
}

function cartCount() {
  return Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
}

function showCartCount() {
  document.querySelector("#cart-count").textContent = cartCount();
}

function setQuantity(id, next) {
  if (!productMap.has(id) || !Number.isInteger(next)) return;

  if (next < 1) {
    delete cart[id];
  } else {
    cart[id] = Math.min(next, MAX_QUANTITY);
  }

  writeData(storageKeys.cart, cart);
  showCartCount();
}

function notify(message) {
  statusRegion.textContent = message;
  const notice = document.querySelector("#action-note");
  if (notice) notice.textContent = message;
}

function addToCart(id) {
  const quantity = cart[id] ?? 0;
  if (quantity >= MAX_QUANTITY) {
    notify(`В корзине уже ${MAX_QUANTITY} единиц этого товара.`);
    return;
  }

  setQuantity(id, quantity + 1);
  notify(`${productMap.get(id).name} — добавлено в корзину.`);
}

function refreshCart(id, delta) {
  render(false);
  const controls = [...main.querySelectorAll("[data-adjust]")]
    .filter(button => button.dataset.adjust === id && !button.disabled);
  const preferred = controls.find(button => Number(button.dataset.delta) === delta);
  (preferred ?? controls[0] ?? main.querySelector("a.button"))?.focus();
  notify(`В корзине ${cartCount()} шт. Сумма ${price(subtotal())}.`);
}

// Навигация: #catalog и другие адреса после решётки выбирают экран.
const routes = {
  home: homeView,
  catalog: catalogView,
  product: id => productView(productMap.get(id)),
  cart: () => cartView(items(), subtotal(), MAX_QUANTITY),
  checkout: () => items().length
    ? checkoutView(subtotal(), COURIER_FEE)
    : cartView([], 0, MAX_QUANTITY),
  done: () => confirmationView(lastOrder),
  help: helpView,
  delivery: () => deliveryView(COURIER_FEE),
  staff: () => staffView(staffSignedIn, orders, leads, ORDER_STATUSES),
  photos: photosView
};

function render(focus = true) {
  const [route, argument] = (location.hash.slice(1) || "home").split("/");
  const showScreen = Object.hasOwn(routes, route) ? routes[route] : missingView;
  main.innerHTML = showScreen(argument);

  const headline = main.querySelector("h1");
  document.title = route === "home"
    ? "Первый ход — шахматный магазин"
    : `${headline.textContent} — Первый ход`;

  document.querySelectorAll("[data-nav]").forEach(link => {
    if (link.dataset.nav === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });

  main.querySelectorAll(".photo img").forEach(img => {
    img.addEventListener("error", () => { img.hidden = true; }, { once: true });
    if (img.complete && !img.naturalWidth) img.hidden = true;
  });

  showCartCount();
  if (focus) {
    headline.tabIndex = -1;
    headline.focus();
    window.scrollTo(0, 0);
  }
}

// Оформление и заявки
function refreshDelivery(form) {
  const isCourier = form.elements.delivery.value === "courier";
  const fee = isCourier ? COURIER_FEE : 0;
  const address = form.elements.address;

  document.querySelector("#address-field").hidden = !isCourier;
  address.disabled = !isCourier;
  address.required = isCourier;
  if (!isCourier) address.setCustomValidity("");

  document.querySelector("#delivery-cost").textContent = price(fee);
  document.querySelector("#checkout-total").textContent = price(subtotal() + fee);
  return fee;
}

function validateCheckout(form) {
  const { name, phone, address } = form.elements;
  const phoneDigits = phone.value.replace(/\D/g, "");
  const validPhone = /^(?:7|8)\d{10}$/.test(phoneDigits) && !/[^\d\s()+-]/.test(phone.value);

  name.setCustomValidity(name.value.trim().length < 2 ? "Введите имя из двух или более символов." : "");
  phone.setCustomValidity(validPhone ? "" : "Введите 11 цифр, начиная с +7 или 8.");
  address.setCustomValidity(address.required && address.value.trim().length < 5 ? "Введите улицу и номер дома." : "");

  return form.reportValidity();
}

function nextId(prefix, records) {
  const max = records.reduce((latest, record) => Math.max(latest, Number(record.id.split("-").at(-1))), 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

function submitLead(form) {
  const fields = new FormData(form);
  leads = loadLeads(leads);
  const lead = {
    id: nextId("З", leads),
    purpose: fields.get("purpose"),
    budget: fields.get("budget")
  };

  leads.unshift(lead);
  writeData(storageKeys.leads, leads);
  form.reset();
  notify(`Демозаявка ${lead.id} добавлена в журнал магазина.`);
}

function submitOrder(form) {
  if (!items().length || !validateCheckout(form)) return;
  const fee = refreshDelivery(form);
  orders = loadOrders(orders);

  // Контакты используются для проверки формы и в заказ не записываются.
  lastOrder = {
    id: nextId("ПХ", orders),
    lines: items().map(({ product, quantity }) => ({ name: product.name, quantity })),
    amount: subtotal() + fee,
    payment: form.elements.payment.value,
    delivery: form.elements.delivery.value,
    status: "Новый"
  };

  orders.unshift(lastOrder);
  writeData(storageKeys.orders, orders);
  cart = {};
  writeData(storageKeys.cart, cart);
  showCartCount();
  location.hash = "done";
}

function changeOrderStatus(id, status) {
  if (!staffSignedIn || !ORDER_STATUSES.includes(status)) return;
  const order = orders.find(item => item.id === id);
  if (!order) return;

  order.status = status;
  writeData(storageKeys.orders, orders);
  notify(`Заказ ${order.id}: ${order.status}.`);
}

// Связь между элементами страницы и действиями
document.addEventListener("click", event => {
  if (event.target.closest(".skip")) {
    event.preventDefault();
    main.focus();
    return;
  }

  const button = event.target.closest("button");
  if (!button) return;

  const { add, remove, adjust, delta } = button.dataset;
  if (add) addToCart(add);

  if (remove) {
    setQuantity(remove, 0);
    refreshCart(remove, 0);
  }

  if (adjust) {
    const change = Number(delta);
    setQuantity(adjust, (cart[adjust] ?? 0) + change);
    refreshCart(adjust, change);
  }

  if (button.id === "staff-signin" || button.id === "staff-signout") {
    staffSignedIn = button.id === "staff-signin";
    render();
  }
});

document.addEventListener("change", event => {
  const field = event.target;
  if (field.name === "delivery" && field.form?.id === "checkout-form") refreshDelivery(field.form);
  if (field.dataset.order) changeOrderStatus(field.dataset.order, field.value);
});

document.addEventListener("input", event => {
  const field = event.target;
  if (field.form?.id === "checkout-form" && typeof field.setCustomValidity === "function") {
    field.setCustomValidity("");
  }
});

document.addEventListener("submit", event => {
  const form = event.target;
  if (form.id === "lead-form") {
    event.preventDefault();
    submitLead(form);
  } else if (form.id === "checkout-form") {
    event.preventDefault();
    submitOrder(form);
  }
});

window.addEventListener("hashchange", () => render());
window.addEventListener("storage", event => {
  if (event.key === storageKeys.orders) orders = loadOrders();
  if (event.key === storageKeys.leads) leads = loadLeads();
  if (location.hash === "#staff" && staffSignedIn && [storageKeys.orders, storageKeys.leads].includes(event.key)) {
    render(false);
  }
});

render(false);
