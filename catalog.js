"use strict";

const categories = {
  sets: { name: "Наборы", glyph: "♞", image: "assets/classic.webp" },
  boards: { name: "Доски", glyph: "▦", image: "assets/board.webp" },
  clocks: { name: "Часы", glyph: "◷", image: "assets/clock.webp" }
};

const products = [
  { id: "classic-40", category: "sets", name: "Классика 40", price: 4690, spec: "Дерево · 40 × 40 см", image: "assets/classic.webp", description: "Складной деревянный комплект для домашних партий. Внутри доски есть место для хранения фигур.", details: ["Доска и 32 фигуры", "Складная доска 40 × 40 см", "Фигуры с мягкими основаниями"] },
  { id: "travel-25", category: "sets", name: "Дорожный 25", price: 2390, spec: "Магнитный · 25 × 25 см", image: "assets/travel.webp", description: "Компактный набор для поездок. Магнитные основания удерживают фигуры на клетках при небольших толчках.", details: ["Доска и 32 фигуры", "Складная доска 25 × 25 см", "Магнитные основания"] },
  { id: "tempo", category: "clocks", name: "Темп", price: 3190, spec: "Цифровые · добавление времени", image: "assets/clock.webp", description: "Электронные часы для блица, рапида и тренировок с добавлением времени после хода.", details: ["Два дисплея", "Настраиваемый контроль времени", "Питание от батареек"] },
  { id: "club-50", category: "boards", name: "Клубная 50", price: 1290, spec: "Винил · 50 × 50 см", image: "assets/board.webp", description: "Гибкая доска для занятий и клубных турниров. Сворачивается в рулон. Подходит для полноразмерных фигур.", details: ["Доска 50 × 50 см", "Координаты по краям", "Доска без фигур"] }
];
