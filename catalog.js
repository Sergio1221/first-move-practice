"use strict";

const categories = {
  sets: { name: "Наборы", glyph: "♞" },
  boards: { name: "Доски", glyph: "▦" },
  clocks: { name: "Часы", glyph: "◷" }
};

// Одна запись в списке соответствует одной карточке в каталоге.
const products = [
  {
    id: "classic-40",
    category: "sets",
    name: "Классика 40",
    featured: true,
    price: 4690,
    spec: "Дерево · 40 × 40 см",
    image: "assets/classic.jpg",
    imageAlt: "Светлые и тёмные деревянные фигуры на доске из ореха и клёна",
    description: "Складной деревянный комплект для домашних партий. Внутри доски есть место для хранения фигур.",
    details: ["Доска и 32 фигуры", "Складная доска 40 × 40 см", "Фигуры с мягкими основаниями"],
    credit: {
      author: "Wilfredor",
      source: "https://commons.wikimedia.org/wiki/File:Staunton_chess_set_on_a_walnut_and_maple_board.jpg",
      license: "CC0 1.0",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/"
    }
  },
  {
    id: "travel-25",
    category: "sets",
    name: "Дорожный 25",
    price: 2390,
    spec: "Магнитный · 25 × 25 см",
    image: "assets/travel.jpg",
    imageAlt: "Вид сверху на складную деревянную шахматную доску с ручками",
    description: "Компактный набор для поездок. Магнитные основания удерживают фигуры на клетках при небольших толчках.",
    details: ["Доска и 32 фигуры", "Складная доска 25 × 25 см", "Магнитные основания"],
    credit: {
      author: "Wilfredor",
      source: "https://commons.wikimedia.org/wiki/File:Staunton_chess_set_on_a_folding_board,_from_above.jpg",
      license: "CC0 1.0",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/"
    }
  },
  {
    id: "tempo",
    category: "clocks",
    name: "Темп",
    price: 3190,
    spec: "Цифровые · добавление времени",
    image: "assets/clock.jpg",
    imageAlt: "Цифровые шахматные часы DGT 2010 с двумя дисплеями",
    description: "Электронные часы для блица, рапида и тренировок с добавлением времени после хода.",
    details: ["Два дисплея", "Настраиваемый контроль времени", "Питание от батареек"],
    credit: {
      author: "Ajepbah",
      source: "https://commons.wikimedia.org/wiki/File:DGT_2010_digital_chess_clock.ajb.jpg",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/"
    }
  },
  {
    id: "club-50",
    category: "boards",
    name: "Клубная 50",
    price: 1290,
    spec: "Винил · 50 × 50 см",
    image: "assets/board.jpg",
    imageAlt: "Частично свёрнутая зелёная виниловая шахматная доска",
    description: "Гибкая доска для занятий и клубных турниров. Сворачивается в рулон. Подходит для полноразмерных фигур.",
    details: ["Доска 50 × 50 см", "Координаты по краям", "Доска без фигур"],
    credit: {
      author: "Jud McCranie (Bubba73)",
      source: "https://commons.wikimedia.org/wiki/File:Rollup_chessboard.jpg",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/"
    }
  },
  {
    id: "tournament-48",
    category: "sets",
    name: "Турнирный 48",
    featured: true,
    price: 6490,
    spec: "Дерево · 48 × 48 см",
    image: "assets/tournament.jpg",
    imageAlt: "Деревянные фигуры Стаунтона на доске с координатами",
    description: "Полноразмерный комплект для тренировок и длинных партий. Координаты по краям доски помогают разбирать позиции и записывать ходы.",
    details: ["Доска и 32 фигуры", "Доска 48 × 48 см", "Фигуры Стаунтона"],
    credit: {
      author: "Mikkel Houmøller",
      source: "https://commons.wikimedia.org/wiki/File:Chess_set.jpg",
      license: "CC BY-SA 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/"
    }
  },
  {
    id: "wooden-45",
    category: "boards",
    name: "Деревянная 45",
    featured: true,
    price: 2790,
    spec: "Складная · 45 × 45 см",
    image: "assets/wooden-board.jpg",
    imageAlt: "Раскрытая шахматная доска из светлого дерева без фигур",
    description: "Складная доска для тех, у кого уже есть фигуры. Складывается пополам для хранения и перевозки.",
    details: ["Доска 45 × 45 см", "Деревянное игровое поле", "Фигуры приобретаются отдельно"],
    credit: {
      author: "Paul Lloyd",
      source: "https://commons.wikimedia.org/wiki/File:Empty_wooden_chessboard.jpg",
      license: "CC0 1.0",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/"
    }
  },
  {
    id: "garde-mechanical",
    category: "clocks",
    name: "Garde Механика",
    featured: true,
    price: 4290,
    spec: "Механические · два циферблата",
    image: "assets/garde.jpg",
    imageAlt: "Механические часы Garde с двумя циферблатами в деревянном корпусе",
    description: "Механические часы для партий с фиксированным временем. Время выставляется на двух циферблатах, ход переключается верхней кнопкой.",
    details: ["Два механических циферблата", "Ручной завод", "Работают без батареек"],
    credit: {
      author: "Jwinius",
      source: "https://commons.wikimedia.org/wiki/File:Garde-chess-clock.jpg",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/"
    }
  }
];
