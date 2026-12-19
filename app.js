"use strict";

const main = document.querySelector("main");
const statusRegion = document.querySelector("#status");
let categories = {};
let products = [];
let productMap = new Map();
let rules = {};
let cart = {};
let staffSignedIn = false;
let demoLogin = false;
let orders = [];
let leads = [];
let lastOrder = null;
let busy = false;

async function api(url, method = "GET", data = undefined) {
  const options = { method };
  if (data !== undefined) {
    options.headers = { "Content-Type": "application/json" };
    options.body = JSON.stringify(data);
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error("Сервер магазина недоступен. Запустите Start.bat и откройте адрес из его окна.");
  }
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Откройте магазин по локальному адресу из окна Start.bat.");
  }
  const value = await response.json();
  if (!response.ok) {
    const error = new Error(value.error || "Действие не выполнено.");
    error.status = response.status;
    throw error;
  }
  return value;
}

function notify(message) {
  statusRegion.textContent = message;
  const notice = document.querySelector("#action-note");
  if (notice) notice.textContent = message;
}

function items() {
  return Object.entries(cart).map(([id, quantity]) => ({ product: productMap.get(id), quantity }));
}

function subtotal() {
  return items().reduce((total, { product, quantity }) => total + product.price * quantity, 0);
}

function cartCount() {
  return Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
}

function showCartCount() {
  document.querySelector("#cart-count").textContent = cartCount();
}

async function setQuantity(id, next) {
  const quantity = Math.min(rules.maxQuantity, Math.max(0, next));
  ({ cart } = await api("/api/cart/" + encodeURIComponent(id), "PUT", { quantity }));
  showCartCount();
}

function refreshCart(id, delta) {
  render(false);
  const controls = [...main.querySelectorAll("[data-adjust]")]
    .filter(button => button.dataset.adjust === id && !button.disabled);
  const preferred = controls.find(button => Number(button.dataset.delta) === delta);
  (preferred ?? controls[0] ?? main.querySelector("a.button"))?.focus();
  notify("В корзине " + cartCount() + " шт. Сумма " + price(subtotal()) + ".");
}

const routes = {
  home: homeView,
  catalog: catalogView,
  product: id => productView(productMap.get(id)),
  cart: () => cartView(items(), subtotal(), rules.maxQuantity),
  checkout: () => items().length
    ? checkoutView(subtotal(), rules.courierFee)
    : cartView([], 0, rules.maxQuantity),
  done: () => confirmationView(lastOrder),
  help: helpView,
  delivery: () => deliveryView(rules.courierFee),
  staff: () => staffView(staffSignedIn, orders, leads, rules.orderStatuses, demoLogin),
  photos: photosView
};

function render(focus = true) {
  const [route, argument] = (location.hash.slice(1) || "home").split("/");
  const showScreen = Object.prototype.hasOwnProperty.call(routes, route) ? routes[route] : missingView;
  main.innerHTML = showScreen(argument);

  const headline = main.querySelector("h1");
  document.title = route === "home"
    ? "Первый ход — шахматный магазин"
    : headline.textContent + " — Первый ход";

  for (const link of document.querySelectorAll("[data-nav]")) {
    if (link.dataset.nav === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const img of main.querySelectorAll(".photo img")) {
    img.addEventListener("error", () => { img.hidden = true; }, { once: true });
    if (img.complete && !img.naturalWidth) img.hidden = true;
  }
  showCartCount();
  if (focus) {
    headline.tabIndex = -1;
    headline.focus();
    window.scrollTo(0, 0);
  }
}

async function openRoute(focus = true) {
  const hash = location.hash;
  let error;
  try {
    if (hash === "#staff" && staffSignedIn) {
      ({ orders, requests: leads } = await api("/api/admin/dashboard"));
    }
    if (hash === "#done") {
      ({ order: lastOrder } = await api("/api/orders/latest"));
    }
  } catch (problem) {
    if (problem.status === 401) {
      staffSignedIn = false;
      orders = [];
      leads = [];
    }
    error = problem.message;
  }
  if (hash !== location.hash) return;
  render(focus);
  if (error) notify(error);
}

function refreshDelivery(form) {
  const isCourier = form.elements.delivery.value === "courier";
  const fee = isCourier ? rules.courierFee : 0;
  const address = form.elements.address;

  document.querySelector("#address-field").hidden = !isCourier;
  address.disabled = !isCourier;
  address.required = isCourier;
  if (!isCourier) address.setCustomValidity("");

  document.querySelector("#delivery-cost").textContent = price(fee);
  document.querySelector("#checkout-total").textContent = price(subtotal() + fee);
}

function validateCheckout(form) {
  const name = form.elements.namedItem("name");
  const { phone, address } = form.elements;
  const phoneDigits = phone.value.replace(/\D/g, "");
  const validPhone = /^(?:7|8)\d{10}$/.test(phoneDigits) && !/[^\d\s()+-]/.test(phone.value);
  name.setCustomValidity(name.value.trim().length < 2 ? "Введите имя из двух или более символов." : "");
  phone.setCustomValidity(validPhone ? "" : "Введите 11 цифр, начиная с +7 или 8.");
  address.setCustomValidity(address.required && address.value.trim().length < 5 ? "Введите улицу и номер дома." : "");
  return form.reportValidity();
}

async function runAction(control, action) {
  if (busy) return;
  busy = true;
  if (control) control.disabled = true;
  try {
    await action();
  } catch (error) {
    notify(error.message);
  } finally {
    busy = false;
    if (control?.isConnected) control.disabled = false;
  }
}

document.addEventListener("click", event => {
  if (event.target.closest(".skip")) {
    event.preventDefault();
    main.focus();
    return;
  }
  const button = event.target.closest("button");
  if (!button) return;
  const { add, remove, adjust, delta } = button.dataset;
  if (add) {
    runAction(button, async () => {
      const current = cart[add] ?? 0;
      if (current >= rules.maxQuantity) {
        notify("В корзине уже " + rules.maxQuantity + " единиц этого товара.");
        return;
      }
      await setQuantity(add, current + 1);
      notify(productMap.get(add).name + " добавлен в корзину.");
    });
  } else if (remove || adjust) {
    runAction(button, async () => {
      const id = remove || adjust;
      const change = remove ? 0 : Number(delta);
      await setQuantity(id, remove ? 0 : (cart[id] ?? 0) + change);
      refreshCart(id, change);
    });
  } else if (button.id === "staff-signout") {
    runAction(button, async () => {
      await api("/api/admin/logout", "POST", {});
      staffSignedIn = false;
      orders = [];
      leads = [];
      render();
    });
  }
});

document.addEventListener("change", event => {
  const field = event.target;
  if (field.name === "delivery" && field.form?.id === "checkout-form") refreshDelivery(field.form);
  if (field.dataset.order) {
    runAction(field, async () => {
      try {
        const { order } = await api("/api/admin/orders/" + field.dataset.order, "PATCH", { status: field.value });
        orders = orders.map(item => item.number === order.number ? order : item);
        notify("Заказ " + order.id + ". Статус " + order.status + ".");
      } catch (error) {
        await openRoute(false);
        throw error;
      }
    });
  }
});

document.addEventListener("input", event => {
  const field = event.target;
  if (field.form?.id === "checkout-form" && typeof field.setCustomValidity === "function") {
    field.setCustomValidity("");
  }
});

document.addEventListener("submit", event => {
  const form = event.target;
  if (!["lead-form", "checkout-form", "staff-form"].includes(form.id)) return;
  event.preventDefault();
  if (form.id === "checkout-form" && !validateCheckout(form)) return;
  const fields = Object.fromEntries(new FormData(form));
  runAction(event.submitter, async () => {
    if (form.id === "lead-form") {
      const { request } = await api("/api/requests", "POST", fields);
      form.reset();
      notify("Заявка " + request.id + " сохранена.");
    } else if (form.id === "checkout-form") {
      ({ order: lastOrder } = await api("/api/orders", "POST", fields));
      cart = {};
      showCartCount();
      location.hash = "done";
    } else {
      await api("/api/admin/login", "POST", fields);
      staffSignedIn = true;
      await openRoute();
    }
  });
});

async function start() {
  if (location.protocol === "file:") {
    main.innerHTML = '<section class="page narrow"><h1>Запустите магазин</h1>'
      + '<p>Распакуйте архив целиком и откройте <strong>Запустить_магазин.cmd</strong> '
      + 'в корне архива или <strong>Start.bat</strong> в папке проекта. '
      + 'Сервер откроет магазин в браузере.</p></section>';
    return;
  }
  try {
    const state = await api("/api/state");
    ({ products, categories, rules, cart, staff: staffSignedIn, demoLogin } = state);
    productMap = new Map(products.map(product => [product.id, product]));
    window.addEventListener("hashchange", () => openRoute());
    await openRoute(false);
  } catch (error) {
    main.innerHTML = '<section class="page narrow"><h1>Магазин недоступен</h1><p>' + escapeText(error.message) + '</p></section>';
  }
}

start();
