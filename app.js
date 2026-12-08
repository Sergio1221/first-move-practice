"use strict";

const main = document.querySelector("main");
const statusRegion = document.querySelector("#status");
const storage = { cart: "first-move-cart-v1", orders: "first-move-orders-v1", leads: "first-move-leads-v1" };
const productMap = new Map(products.map(product => [product.id, product]));
const money = new Intl.NumberFormat("ru-RU");
const escapeText = text => String(text).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
const price = amount => `${money.format(amount)} ₽`;
const orderStatuses = ["Новый", "В обработке", "Собран"];

function readData(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function writeData(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* The demo can still be used with browser storage disabled. */ }
}

function validRecords(value, validate) {
  return Array.isArray(value) ? value.filter(record => record && validate(record)) : [];
}

function loadOrders(fallback = []) {
  return validRecords(readData(storage.orders, fallback), order => /^ПХ-\d{3,12}$/.test(order.id) && Number.isSafeInteger(order.amount) && order.amount >= 0 && orderStatuses.includes(order.status) && Array.isArray(order.lines) && order.lines.every(line => line && typeof line.name === "string" && Number.isInteger(line.quantity)));
}

function loadLeads(fallback = []) {
  return validRecords(readData(storage.leads, fallback), lead => /^З-\d{3,12}$/.test(lead.id) && typeof lead.purpose === "string" && typeof lead.budget === "string");
}

const storedCart = readData(storage.cart, {});
let cart = Object.fromEntries(Object.entries(storedCart).filter(([id, count]) => productMap.has(id) && Number.isInteger(count) && count > 0 && count <= 9));
let orders = loadOrders();
let leads = loadLeads();
let staffSignedIn = false;
let lastOrder = null;

function notify(message) {
  statusRegion.textContent = message;
  const notice = document.querySelector("#action-note");
  if (notice) notice.textContent = message;
}

function items() {
  return Object.entries(cart).map(([id, quantity]) => ({ product: productMap.get(id), quantity }));
}

function subtotal() {
  return items().reduce((sum, { product, quantity }) => sum + product.price * quantity, 0);
}

function showCartCount() {
  document.querySelector("#cart-count").textContent = Object.values(cart).reduce((sum, count) => sum + count, 0);
}

function setQuantity(id, next) {
  if (!productMap.has(id) || !Number.isInteger(next)) return;
  if (next < 1) delete cart[id];
  else cart[id] = Math.min(next, 9);
  writeData(storage.cart, cart);
  showCartCount();
}

function photo(image, glyph, alt = "") {
  return `<div class="photo"><span aria-hidden="true">${glyph}</span><img src="${image}" alt="${alt}" decoding="async"></div>`;
}

function card(product) {
  const { id, category, name, spec, image } = product;
  return `<article class="product-card">
    <a class="product-picture" href="#product/${id}" aria-label="Подробнее о товаре ${name}">${photo(image, categories[category].glyph)}</a>
    <div class="product-info"><h3><a href="#product/${id}">${name}</a></h3><p>${spec}</p></div>
    <div class="product-buy"><strong>${price(product.price)}</strong><button class="small outline" data-add="${id}" aria-label="В корзину: ${name}">В корзину</button></div>
  </article>`;
}

function home() {
  return `<section class="hero"><div class="hero-copy">
    <p class="eyebrow">Шахматный магазин</p><h1>Всё для игры<br>в шахматы</h1>
    <p>Деревянные и дорожные наборы, доски и часы для домашних партий и клуба.</p>
    <a class="button" href="#catalog">Перейти в каталог <span aria-hidden="true">↗</span></a>
  </div>${photo("assets/classic.webp", "♞", "Деревянные шахматы на доске")}</section>
  <section class="block" aria-labelledby="cat-title"><div class="section-heading"><h2 id="cat-title">Категории</h2></div>
    <div class="category-grid">${Object.entries(categories).map(([id, category]) => `<a href="#catalog/${id}" class="category"><span aria-hidden="true">${category.glyph}</span><strong>${category.name}</strong><span aria-hidden="true">↗</span></a>`).join("")}</div>
  </section>
  <section class="block" aria-labelledby="products-title"><div class="section-heading"><h2 id="products-title">Из каталога</h2><a href="#catalog">Все товары ↗</a></div>
    <div class="product-grid">${products.map(card).join("")}</div><p id="action-note" class="notice"></p>
  </section>`;
}

function catalog(category) {
  const active = categories[category] ? category : "";
  return `<section class="page"><h1>Каталог</h1>
    <nav class="filters" aria-label="Категории товаров"><a href="#catalog" ${active ? "" : 'aria-current="page"'}>Все товары</a>
    ${Object.entries(categories).map(([id, value]) => `<a href="#catalog/${id}" ${id === active ? 'aria-current="page"' : ""}>${value.name}</a>`).join("")}</nav>
    <div class="product-grid">${products.filter(product => !active || product.category === active).map(card).join("")}</div><p id="action-note" class="notice"></p>
  </section>`;
}

function productPage(product) {
  if (!product) return missing();
  const { id, image, category, name, spec, description, details } = product;
  return `<section class="page"><a class="back" href="#catalog/${category}">← ${categories[category].name}</a>
    <div class="product-detail">${photo(image, categories[category].glyph, name)}
      <div><p class="eyebrow">${categories[category].name}</p><h1>${name}</h1><p>${spec}</p><p>${description}</p>
      <ul class="details">${details.map(detail => `<li>${detail}</li>`).join("")}</ul>
      <p class="large-price">${price(product.price)}</p><button class="button" data-add="${id}">В корзину</button>
      <a class="text-action" href="#cart">Открыть корзину</a><p id="action-note" class="notice"></p></div>
    </div></section>`;
}

function cartPage() {
  if (!items().length) return `<section class="page narrow"><h1>Корзина</h1><div class="box"><h2>Корзина пуста</h2><p>Выберите набор, доску или часы в каталоге.</p><a class="button" href="#catalog">Открыть каталог</a></div></section>`;
  return `<section class="page"><h1>Корзина</h1><div class="columns"><div class="order-list">
    ${items().map(({ product, quantity }) => `<article class="line-item">
      <a href="#product/${product.id}">${photo(product.image, categories[product.category].glyph)}</a>
      <div><h2><a href="#product/${product.id}">${product.name}</a></h2><p>${price(product.price)} за шт.</p></div>
      <div class="stepper" aria-label="Количество: ${product.name}"><button type="button" data-adjust="${product.id}" data-delta="-1" aria-label="Уменьшить количество: ${product.name}">−</button><span>${quantity}</span><button type="button" data-adjust="${product.id}" data-delta="1" aria-label="Увеличить количество: ${product.name}" ${quantity >= 9 ? "disabled" : ""}>+</button></div>
      <strong>${price(product.price * quantity)}</strong><button class="text-button" data-remove="${product.id}" aria-label="Удалить: ${product.name}">Удалить</button>
    </article>`).join("")}
    </div><aside class="box summary"><h2>Ваш заказ</h2><p class="amount"><span>Товары</span><strong>${price(subtotal())}</strong></p><p>Стоимость получения будет указана при оформлении.</p><a class="button" href="#checkout">К оформлению</a></aside>
  </div></section>`;
}

function checkout() {
  if (!items().length) return cartPage();
  return `<section class="page"><a class="back" href="#cart">← Корзина</a><h1>Оформление заказа</h1><div class="columns">
    <form class="box form" id="checkout-form" autocomplete="off"><h2>Контакты</h2><p class="muted">Для проверки используйте вымышленные данные. Контакты не сохраняются.</p>
    <label>Имя<input name="name" required minlength="2" maxlength="60" placeholder="Иван"></label>
    <label>Телефон<input name="phone" required type="tel" inputmode="tel" maxlength="24" placeholder="+7 900 000-00-00"></label>
    <fieldset><legend>Получение</legend><label class="choice"><input type="radio" name="delivery" value="pickup" checked> Самовывоз · бесплатно</label><label class="choice"><input type="radio" name="delivery" value="courier"> Курьер · 350 ₽</label></fieldset>
    <label id="address-field" hidden>Адрес доставки<input name="address" maxlength="120" placeholder="Улица, дом, квартира" disabled></label>
    <fieldset><legend>Демонстрационная оплата</legend><label class="choice"><input type="radio" name="payment" value="arrival" checked> При получении</label><label class="choice"><input type="radio" name="payment" value="test"> Тестовая онлайн-оплата</label></fieldset>
    <button class="button" type="submit">Подтвердить демозаказ</button></form>
    <aside class="box summary"><h2>Сумма заказа</h2><p class="amount"><span>Товары</span><strong>${price(subtotal())}</strong></p><p class="amount"><span>Получение</span><strong id="delivery-cost">${price(0)}</strong></p><p class="amount total"><span>Итого</span><strong id="checkout-total">${price(subtotal())}</strong></p></aside>
    </div></section>`;
}

function done() {
  if (!lastOrder) return `<section class="page narrow"><h1>Оформление завершено</h1><a class="button" href="#catalog">Вернуться в каталог</a></section>`;
  return `<section class="page narrow"><h1>Демозаказ оформлен</h1><div class="box"><p class="eyebrow">Заказ ${lastOrder.id}</p><p>К оплате по сценарию: <strong>${price(lastOrder.amount)}</strong>.</p><p>${lastOrder.payment === "test" ? "Тестовая оплата отмечена в журнале. Списания не было." : "Выбрана оплата при получении."}</p><a class="button" href="#catalog">Вернуться в каталог</a></div></section>`;
}

function help() {
  return `<section class="page narrow"><h1>Помощь с выбором</h1><form id="lead-form" class="box form">
    <h2>Заявка на подбор</h2><p class="muted">Используйте вымышленные контакты для демонстрации.</p>
    <label>Что подбираете<select name="purpose" required><option value="">Выберите вариант</option><option>Первый набор</option><option>Комплект в подарок</option><option>Инвентарь для клуба</option></select></label>
    <label>Предпочтительный бюджет<select name="budget" required><option value="">Выберите диапазон</option><option>До 3 000 ₽</option><option>3 000–5 000 ₽</option><option>От 5 000 ₽</option></select></label>
    <label>Тестовая почта<input type="email" name="email" placeholder="demo@example.com" maxlength="100" required></label>
    <button type="submit" class="button">Отправить демозаявку</button><p class="notice" id="action-note"></p></form></section>`;
}

function delivery() {
  return `<section class="page narrow"><h1>Получение и оплата</h1><div class="box prose"><h2>Самовывоз</h2><p>В учебном сценарии доступен бесплатный самовывоз в Новосибирске.</p><h2>Курьер</h2><p>Стоимость в прототипе составляет 350 ₽. Она добавляется к заказу при выборе курьера.</p><h2>Оплата</h2><p>Можно выбрать оплату при получении или показать тестовую онлайн-операцию. Оплата моделируется, реквизиты карты не запрашиваются.</p><a href="#catalog" class="button">К каталогу</a></div></section>`;
}

function staff() {
  if (!staffSignedIn) return `<section class="page narrow"><h1>Журнал магазина</h1><div class="box"><p>Откройте деморежим, чтобы посмотреть оформленные в этом браузере заказы и заявки.</p><button class="button" id="staff-signin">Войти в деморежим</button></div></section>`;
  return `<section class="page"><div class="section-heading"><h1>Журнал магазина</h1><button class="small outline" id="staff-signout">Выйти</button></div>
    <section class="box admin"><h2>Заказы</h2>${orders.length ? orders.map(order => `<article class="staff-row"><div><strong>${escapeText(order.id)}</strong><p>${escapeText(order.lines.map(line => `${line.name} × ${line.quantity}`).join(", "))}</p></div><div><strong>${price(order.amount)}</strong><p>${order.payment === "test" ? "Тестовая оплата" : "При получении"}</p></div><label>Статус<select data-order="${escapeText(order.id)}" aria-label="Статус заказа ${escapeText(order.id)}">${orderStatuses.map(status => `<option ${status === order.status ? "selected" : ""}>${status}</option>`).join("")}</select></label></article>`).join("") : "<p>Пока заказов нет.</p>"}</section>
    <section class="box admin"><h2>Заявки на подбор</h2>${leads.length ? `<ul>${leads.map(lead => `<li>${escapeText(lead.id)} · ${escapeText(lead.purpose)} · ${escapeText(lead.budget)}</li>`).join("")}</ul>` : "<p>Пока заявок нет.</p>"}</section></section>`;
}

function missing() {
  return `<section class="page narrow"><h1>Страница не найдена</h1><p>Проверьте ссылку или вернитесь в каталог.</p><a href="#catalog" class="button">Открыть каталог</a></section>`;
}

function render(focus = true) {
  const [route, argument] = (location.hash.slice(1) || "home").split("/");
  const views = { home, catalog: () => catalog(argument), product: () => productPage(productMap.get(argument)), cart: cartPage, checkout, done, help, delivery, staff };
  main.innerHTML = (Object.hasOwn(views, route) ? views[route] : missing)();
  const headline = main.querySelector("h1");
  document.title = route === "home" ? "Первый ход — шахматный магазин" : `${headline.textContent} — Первый ход`;
  document.querySelectorAll("[data-nav]").forEach(link => {
    if (link.dataset.nav === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  main.querySelectorAll(".photo img").forEach(img => {
    img.addEventListener("error", () => { img.hidden = true; }, { once: true });
    if (img.complete && !img.naturalWidth) img.hidden = true;
  });
  showCartCount();
  if (focus) { headline.tabIndex = -1; headline.focus(); window.scrollTo(0, 0); }
}

function nextId(prefix, records) {
  const max = records.reduce((latest, record) => Math.max(latest, Number(record.id.split("-").at(-1))), 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

function refreshCart(id, delta) {
  render(false);
  const controls = [...main.querySelectorAll("[data-adjust]")].filter(button => button.dataset.adjust === id);
  (controls.find(button => Number(button.dataset.delta) === delta && !button.disabled) ?? controls.find(button => !button.disabled) ?? main.querySelector("a.button"))?.focus();
  notify(`В корзине ${Object.values(cart).reduce((sum, count) => sum + count, 0)} шт. Сумма ${price(subtotal())}.`);
}

document.addEventListener("click", event => {
  if (event.target.closest(".skip")) { event.preventDefault(); main.focus(); return; }
  const button = event.target.closest("button");
  if (!button) return;
  const { add, remove, adjust, delta } = button.dataset;
  if (add) {
    const quantity = cart[add] ?? 0;
    if (quantity >= 9) notify("В корзине уже 9 единиц этого товара.");
    else { setQuantity(add, quantity + 1); notify(`${productMap.get(add).name} — добавлено в корзину.`); }
  }
  if (remove) { setQuantity(remove, 0); refreshCart(remove, 0); }
  if (adjust) { setQuantity(adjust, (cart[adjust] ?? 0) + Number(delta)); refreshCart(adjust, Number(delta)); }
  if (button.id === "staff-signin") { staffSignedIn = true; render(); }
  if (button.id === "staff-signout") { staffSignedIn = false; render(); }
});

function refreshDelivery(form) {
  const fee = form.elements.delivery.value === "courier" ? 350 : 0;
  const address = form.elements.address;
  document.querySelector("#address-field").hidden = !fee;
  address.disabled = !fee;
  address.required = Boolean(fee);
  document.querySelector("#delivery-cost").textContent = price(fee);
  document.querySelector("#checkout-total").textContent = price(subtotal() + fee);
  return fee;
}

document.addEventListener("change", event => {
  const field = event.target;
  if (field.name === "delivery" && field.form?.id === "checkout-form") refreshDelivery(field.form);
  if (field.dataset.order && staffSignedIn && orderStatuses.includes(field.value)) {
    const order = orders.find(item => item.id === field.dataset.order);
    if (order) { order.status = field.value; writeData(storage.orders, orders); notify(`Заказ ${order.id}: ${order.status}.`); }
  }
});

document.addEventListener("input", event => {
  if (event.target.form?.id === "checkout-form" && typeof event.target.setCustomValidity === "function") event.target.setCustomValidity("");
});

function validateCheckout(form) {
  const { name, phone, address } = form.elements;
  name.setCustomValidity(name.value.trim().length < 2 ? "Введите имя из двух или более символов." : "");
  phone.setCustomValidity(!/^(?:7|8)\d{10}$/.test(phone.value.replace(/[^\d]/g, "")) || /[^\d\s()+-]/.test(phone.value) ? "Введите 11 цифр, начиная с +7 или 8." : "");
  address.setCustomValidity(address.required && address.value.trim().length < 5 ? "Введите улицу и номер дома." : "");
  return form.reportValidity();
}

document.addEventListener("submit", event => {
  const form = event.target;
  if (form.id === "lead-form") {
    event.preventDefault();
    const data = new FormData(form);
    leads = loadLeads(leads);
    const id = nextId("З", leads);
    leads = [{ id, purpose: data.get("purpose"), budget: data.get("budget") }, ...leads];
    writeData(storage.leads, leads);
    form.reset();
    notify(`Демозаявка ${id} добавлена в журнал магазина.`);
  }
  if (form.id === "checkout-form") {
    event.preventDefault();
    if (!items().length || !validateCheckout(form)) return;
    const fee = refreshDelivery(form);
    orders = loadOrders(orders);
    lastOrder = { id: nextId("ПХ", orders), lines: items().map(({ product, quantity }) => ({ name: product.name, quantity })), amount: subtotal() + fee, payment: form.elements.payment.value, delivery: form.elements.delivery.value, status: "Новый" };
    orders = [lastOrder, ...orders];
    writeData(storage.orders, orders);
    cart = {};
    writeData(storage.cart, cart);
    showCartCount();
    location.hash = "done";
  }
});

window.addEventListener("hashchange", () => render());
window.addEventListener("storage", event => {
  const atStaff = location.hash === "#staff";
  if (event.key === storage.orders) orders = loadOrders();
  if (event.key === storage.leads) leads = loadLeads();
  if (atStaff && staffSignedIn && [storage.orders, storage.leads].includes(event.key)) render(false);
});
render(false);
