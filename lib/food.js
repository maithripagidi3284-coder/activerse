'use strict';

/**
 * Calorie values for the food log. Approximate values for one typical serving,
 * for everyday estimates only. They are not a substitute for a dietitian's advice.
 */
const CALORIE_FOODS = [
  { id: 'roti', name: 'Roti (wheat)', serving: '1 piece', kcal: 100 },
  { id: 'rice', name: 'Cooked rice', serving: '1 cup', kcal: 205 },
  { id: 'dal', name: 'Dal (lentil curry)', serving: '1 cup', kcal: 180 },
  { id: 'idli', name: 'Idli', serving: '1 piece', kcal: 60 },
  { id: 'dosa', name: 'Plain dosa', serving: '1 piece', kcal: 130 },
  { id: 'sambar', name: 'Sambar', serving: '1 cup', kcal: 110 },
  { id: 'paneer', name: 'Paneer', serving: '100 g', kcal: 265 },
  { id: 'curd', name: 'Curd (yogurt)', serving: '1 cup', kcal: 150 },
  { id: 'milk', name: 'Milk (whole)', serving: '1 cup', kcal: 150 },
  { id: 'chai', name: 'Tea with milk and sugar', serving: '1 cup', kcal: 80 },
  { id: 'egg', name: 'Boiled egg', serving: '1 egg', kcal: 78 },
  { id: 'chicken', name: 'Grilled chicken breast', serving: '100 g', kcal: 165 },
  { id: 'banana', name: 'Banana', serving: '1 medium', kcal: 105 },
  { id: 'apple', name: 'Apple', serving: '1 medium', kcal: 95 },
  { id: 'oats', name: 'Oats (cooked)', serving: '40 g dry', kcal: 150 },
  { id: 'bread', name: 'Bread', serving: '1 slice', kcal: 80 },
  { id: 'peanut-butter', name: 'Peanut butter', serving: '1 tbsp', kcal: 95 },
  { id: 'chana', name: 'Roasted chana', serving: '30 g', kcal: 120 },
  { id: 'cheese', name: 'Cheese', serving: '1 slice', kcal: 70 },
  { id: 'salad', name: 'Mixed salad', serving: '1 bowl', kcal: 50 },
  { id: 'sprouts', name: 'Sprouts', serving: '1 cup', kcal: 120 },
  { id: 'samosa', name: 'Samosa (fried)', serving: '1 piece', kcal: 260 },
  { id: 'soft-drink', name: 'Soft drink', serving: '330 ml can', kcal: 140 },
  { id: 'biscuit', name: 'Biscuits', serving: '2 pieces', kcal: 120 }
];

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

function findFood(id) {
  return CALORIE_FOODS.find(f => f.id === id) || null;
}

module.exports = { CALORIE_FOODS, MEALS, findFood };
