"use strict";

const rubleNumber = new Intl.NumberFormat("ru-RU");
const htmlEntities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

function price(amount) {
  return `${rubleNumber.format(amount)} ₽`;
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, character => htmlEntities[character]);
}

// Экранные функции возвращают HTML. Данные и действия поступают из API.
function photo(image, glyph, alt = "", variant = "") {
  return `
    <div class="photo ${variant}">
      <span aria-hidden="true">${glyph}</span>
      <img src="${image}" alt="${alt}" decoding="async">
    </div>`;
}

function productCard(product) {
  const { id, category, name, spec, image } = product;
  return `
    <article class="product-card">
      <a class="product-picture" href="#product/${id}" aria-label="Подробнее о товаре ${name}">
        ${photo(image, categories[category].glyph, "", "photo-product")}
      </a>
      <div class="product-info">
        <h3><a href="#product/${id}">${name}</a></h3>
        <p>${spec}</p>
      </div>
      <div class="product-buy">
        <strong>${price(product.price)}</strong>
        <button class="small outline" data-add="${id}" aria-label="В корзину: ${name}">В корзину</button>
      </div>
    </article>`;
}

function homeView() {
  const categoriesHtml = Object.entries(categories).map(([id, category]) => `
    <a href="#catalog/${id}" class="category">
      <span aria-hidden="true">${category.glyph}</span>
      <strong>${category.name}</strong>
      <span aria-hidden="true">↗</span>
    </a>`).join("");

  return `
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">Шахматный магазин</p>
        <h1>Всё для игры<br>в шахматы</h1>
        <p>Деревянные и дорожные наборы, доски и часы для домашних партий и клуба.</p>
        <a class="button" href="#catalog">Перейти в каталог <span aria-hidden="true">↗</span></a>
      </div>
      ${photo(products[0].image, "♞", products[0].imageAlt, "photo-hero")}
    </section>
    <section class="block" aria-labelledby="cat-title">
      <div class="section-heading"><h2 id="cat-title">Категории</h2></div>
      <div class="category-grid">${categoriesHtml}</div>
    </section>
    <section class="block" aria-labelledby="products-title">
      <div class="section-heading">
        <h2 id="products-title">Из каталога</h2>
        <a href="#catalog">Все товары ↗</a>
      </div>
      <div class="product-grid">${products.filter(product => product.featured).map(productCard).join("")}</div>
      <p id="action-note" class="notice"></p>
    </section>`;
}

function catalogView(category) {
  const active = Object.prototype.hasOwnProperty.call(categories, category) ? category : "";
  const visibleProducts = active ? products.filter(product => product.category === active) : products;
  const filters = Object.entries(categories).map(([id, item]) => `
    <a href="#catalog/${id}" ${id === active ? 'aria-current="page"' : ""}>${item.name}</a>`).join("");

  return `
    <section class="page">
      <h1>Каталог</h1>
      <nav class="filters" aria-label="Категории товаров">
        <a href="#catalog" ${active ? "" : 'aria-current="page"'}>Все товары</a>
        ${filters}
      </nav>
      <div class="product-grid">${visibleProducts.map(productCard).join("")}</div>
      <p id="action-note" class="notice"></p>
    </section>`;
}

function productView(product) {
  if (!product) return missingView();
  const { id, image, imageAlt, category, name, spec, description, details } = product;
  const categoryName = categories[category].name;
  return `
    <section class="page">
      <a class="back" href="#catalog/${category}">← ${categoryName}</a>
      <div class="product-detail">
        ${photo(image, categories[category].glyph, imageAlt, "photo-product")}
        <div>
          <p class="eyebrow">${categoryName}</p>
          <h1>${name}</h1>
          <p>${spec}</p>
          <p>${description}</p>
          <ul class="details">${details.map(detail => `<li>${detail}</li>`).join("")}</ul>
          <p class="large-price">${price(product.price)}</p>
          <button class="button" data-add="${id}">В корзину</button>
          <a class="text-action" href="#cart">Открыть корзину</a>
          <a class="text-action" href="#help/${id}">Заявка на подбор</a>
          <p id="action-note" class="notice"></p>
        </div>
      </div>
    </section>`;
}

function cartItemView({ product, quantity }, limit) {
  const { id, image, name, category } = product;
  return `
    <article class="line-item">
      <a href="#product/${id}" aria-label="Подробнее о товаре ${name}">
        ${photo(image, categories[category].glyph, "", "photo-product")}
      </a>
      <div>
        <h2><a href="#product/${id}">${name}</a></h2>
        <p>${price(product.price)} за шт.</p>
      </div>
      <div class="stepper" aria-label="Количество: ${name}">
        <button type="button" data-adjust="${id}" data-delta="-1" aria-label="Уменьшить количество: ${name}">−</button>
        <span>${quantity}</span>
        <button type="button" data-adjust="${id}" data-delta="1" aria-label="Увеличить количество: ${name}" ${quantity >= limit ? "disabled" : ""}>+</button>
      </div>
      <strong>${price(product.price * quantity)}</strong>
      <button class="text-button" data-remove="${id}" aria-label="Удалить: ${name}">Удалить</button>
    </article>`;
}

function cartView(lines, amount, limit) {
  if (!lines.length) return `
    <section class="page narrow">
      <h1>Корзина</h1>
      <div class="box">
        <h2>Корзина пуста</h2>
        <p>Выберите набор, доску или часы в каталоге.</p>
        <a class="button" href="#catalog">Открыть каталог</a>
      </div>
    </section>`;

  return `
    <section class="page">
      <h1>Корзина</h1>
      <p class="notice" id="action-note"></p>
      <div class="columns">
        <div class="order-list">${lines.map(line => cartItemView(line, limit)).join("")}</div>
        <aside class="box summary">
          <h2>Ваш заказ</h2>
          <p class="amount"><span>Товары</span><strong>${price(amount)}</strong></p>
          <p>Стоимость получения будет указана при оформлении.</p>
          <a class="button" href="#checkout">К оформлению</a>
        </aside>
      </div>
    </section>`;
}

function checkoutView(amount, courierFee) {
  return `
    <section class="page">
      <a class="back" href="#cart">← Корзина</a>
      <h1>Оформление заказа</h1>
      <div class="columns">
        <form class="box form" id="checkout-form" autocomplete="off">
          <h2>Контакты</h2>
          <p class="muted">Для демонстрации используйте вымышленные контакты. Заказ хранится в локальной базе.</p>
          <label>Имя<input name="name" required minlength="2" maxlength="60" placeholder="Иван"></label>
          <label>Телефон<input name="phone" required type="tel" inputmode="tel" maxlength="24" placeholder="+7 900 000-00-00"></label>
          <fieldset>
            <legend>Получение</legend>
            <label class="choice"><input type="radio" name="delivery" value="pickup" checked> Самовывоз · бесплатно</label>
            <label class="choice"><input type="radio" name="delivery" value="courier"> Курьер · ${price(courierFee)}</label>
          </fieldset>
          <label id="address-field" hidden>Адрес доставки<input name="address" maxlength="120" placeholder="Улица, дом, квартира" disabled></label>
          <fieldset>
            <legend>Демонстрационная оплата</legend>
            <label class="choice"><input type="radio" name="payment" value="arrival" checked> При получении</label>
            <label class="choice"><input type="radio" name="payment" value="test"> Тестовая онлайн-оплата</label>
            <label class="choice"><input type="radio" name="payment" value="test_declined"> Тестовая онлайн-оплата с отказом</label>
          </fieldset>
          <button class="button" type="submit">Подтвердить демозаказ</button>
          <p class="notice" id="action-note"></p>
        </form>
        <aside class="box summary">
          <h2>Сумма заказа</h2>
          <p class="amount"><span>Товары</span><strong>${price(amount)}</strong></p>
          <p class="amount"><span>Получение</span><strong id="delivery-cost">${price(0)}</strong></p>
          <p class="amount total"><span>Итого</span><strong id="checkout-total">${price(amount)}</strong></p>
        </aside>
      </div>
    </section>`;
}

const PAYMENT_TEXT = {
  pending: {
    customer: "Выбрана оплата при получении.",
    staff: "При получении"
  },
  demo_paid: {
    customer: "Тестовая оплата отмечена в журнале. Списания не было.",
    staff: "Тестовая оплата выполнена"
  },
  demo_declined: {
    customer: "Тестовая оплата отклонена. Заказ сохранён и остаётся неоплаченным.",
    staff: "Тестовая оплата отклонена. Заказ не оплачен."
  }
};

function confirmationView(order) {
  const heading = order ? "Демозаказ оформлен" : "Оформление завершено";
  const paymentNote = PAYMENT_TEXT[order?.paymentStatus]?.customer;
  const details = order ? `
    <p class="eyebrow">Заказ ${escapeText(order.id)}</p>
    <p>К оплате по сценарию: <strong>${price(order.amount)}</strong>.</p>
    <p>${paymentNote}</p>` : "";

  return `
    <section class="page narrow">
      <h1>${heading}</h1>
      <div class="box">
        ${details}
        <a class="button" href="#catalog">Вернуться в каталог</a>
      </div>
    </section>`;
}

function helpView(productId) {
  const productOptions = products.map(({ id, name }) =>
    `<option value="${id}" ${id === productId ? "selected" : ""}>${escapeText(name)}</option>`
  ).join("");
  const options = choices => choices.map(choice => `<option>${escapeText(choice)}</option>`).join("");
  return `
    <section class="page narrow">
      <h1>Помощь с выбором</h1>
      <form id="lead-form" class="box form">
        <h2>Заявка на подбор</h2>
        <p class="muted">Используйте вымышленные контакты для демонстрации.</p>
        <label>Что подбираете
          <select name="purpose" required>
            <option value="">Выберите вариант</option>
            ${options(rules.purposes)}
          </select>
        </label>
        <label>Предпочтительный бюджет
          <select name="budget" required>
            <option value="">Выберите диапазон</option>
            ${options(rules.budgets)}
          </select>
        </label>
        <label>Товар из каталога
          <select name="productId">
            <option value="">Пока не выбран</option>
            ${productOptions}
          </select>
        </label>
        <label>Тестовая почта<input type="email" name="email" placeholder="demo@example.com" maxlength="100" required></label>
        <button type="submit" class="button">Отправить демозаявку</button>
        <p class="notice" id="action-note"></p>
      </form>
    </section>`;
}

function deliveryView(courierFee) {
  return `
    <section class="page narrow">
      <h1>Получение и оплата</h1>
      <div class="box prose">
        <h2>Самовывоз</h2>
        <p>В учебном сценарии доступен бесплатный самовывоз в Новосибирске.</p>
        <h2>Курьер</h2>
        <p>Стоимость доставки составляет ${price(courierFee)}. Она добавляется к заказу при выборе курьера.</p>
        <h2>Оплата</h2>
        <p>Можно выбрать оплату при получении или показать тестовую онлайн-операцию. Оплата моделируется, реквизиты карты не запрашиваются.</p>
        <a href="#catalog" class="button">К каталогу</a>
      </div>
    </section>`;
}

function orderRowView(order, orderStatuses) {
  const lineSummary = order.lines.map(line => `${line.name} × ${line.quantity}`).join(", ");
  const statusOptions = orderStatuses.map(status => `
    <option ${status === order.status ? "selected" : ""}>${status}</option>`).join("");
  const orderId = escapeText(order.id);

  return `
    <article class="staff-row">
      <div><strong>${orderId}</strong><p>${escapeText(lineSummary)}</p></div>
      <div>
        <strong>${price(order.amount)}</strong>
        <p>${PAYMENT_TEXT[order.paymentStatus]?.staff}</p>
      </div>
      <label>Статус
        <select data-order="${order.number}" aria-label="Статус заказа ${orderId}">${statusOptions}</select>
      </label>
    </article>`;
}

function staffView(signedIn, orders, leads, orderStatuses, demoLogin) {
  if (!signedIn) return `
    <section class="page narrow">
      <h1>Журнал магазина</h1>
      <form class="box form" id="staff-form">
        <h2>Вход администратора</h2>
        ${demoLogin ? "<p class='muted'>Локальный демодоступ — admin / first-move-demo.</p>" : ""}
        <label>Логин<input name="username" autocomplete="username" required maxlength="60"></label>
        <label>Пароль<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label>
        <button class="button" type="submit">Войти</button>
        <p class="notice" id="action-note"></p>
      </form>
    </section>`;

  const orderRows = orders.map(order => orderRowView(order, orderStatuses)).join("");
  const leadRows = leads.map(lead => `
    <li>${escapeText(lead.id)} · ${escapeText(lead.purpose)} · ${escapeText(lead.budget)}
      ${lead.product ? " · " + escapeText(lead.product) : ""}</li>`).join("");

  return `
    <section class="page">
      <div class="section-heading">
        <h1>Журнал магазина</h1>
        <button class="small outline" id="staff-signout">Выйти</button>
      </div>
      <p class="notice" id="action-note"></p>
      <section class="box admin">
        <h2>Заказы</h2>
        ${orderRows || "<p>Пока заказов нет.</p>"}
      </section>
      <section class="box admin">
        <h2>Заявки на подбор</h2>
        ${leadRows ? `<ul>${leadRows}</ul>` : "<p>Пока заявок нет.</p>"}
      </section>
    </section>`;
}

function photosView() {
  const credits = products.map(({ name, credit }) => `
    <li>
      <strong>${name}</strong> — ${credit.author}.
      <a href="${credit.source}">Оригинал</a> · <a href="${credit.licenseUrl}">${credit.license}</a>.
    </li>`).join("");

  return `
    <section class="page narrow">
      <h1>Источники фотографий</h1>
      <div class="box prose">
        <p>Фотографии из Wikimedia Commons иллюстрируют демонстрационный ассортимент.</p>
        <ul class="credits">${credits}</ul>
        <p>Использованы уменьшенные копии из Wikimedia Commons. Интерфейс кадрирует фото под размер карточек.</p>
        <a href="#catalog" class="button">К каталогу</a>
      </div>
    </section>`;
}

function missingView() {
  return `
    <section class="page narrow">
      <h1>Страница не найдена</h1>
      <p>Проверьте ссылку или вернитесь в каталог.</p>
      <a href="#catalog" class="button">Открыть каталог</a>
    </section>`;
}
