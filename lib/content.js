'use strict';

// Content the app shows. Lesson IDs are public YouTube video IDs. Check each one
// (watch it, confirm the licence allows embedding) before a public launch.
const LESSONS = [
  { id: 'Svd9EcxsNy8', title: 'Full body, no equipment', mins: 15, note: 'Start here. Led by a qualified personal trainer.' },
  { id: 'xCSaHRtgw1w', title: 'Total beginner, no jumping', mins: 15, note: 'Low impact. Joints-friendly pace.' },
  { id: 'Jz3PX_GrXO0', title: 'Made for total beginners', mins: 15, note: 'Written for people who are just starting out.' },
  { id: 'O10UIdBa1Ig', title: 'Simple full body routine', mins: 15, note: 'Simple moves, repeated so you learn them.' },
  { id: 'DfX8vu9xTRU', title: 'Easier versions on screen', mins: 15, note: 'Shows an easier option for every move.' }
];

const FOODS = [
  { id: 'curd-bowl', emo: '🥣', name: 'Curd & fruit bowl', desc: 'Yogurt with seasonal fruit and a little crunch.', cats: ['quick', 'vegetarian', 'eggfree'] },
  { id: 'dal-rice', emo: '🍚', name: 'Dal & rice plate', desc: 'A familiar home-style meal with vegetables if you have them.', cats: ['indian', 'vegetarian', 'eggfree'] },
  { id: 'paneer-sandwich', emo: '🥪', name: 'Paneer sandwich', desc: 'Paneer, vegetables and bread. Filling for a busy day.', cats: ['quick', 'vegetarian', 'eggfree'] },
  { id: 'banana-toast', emo: '🍌', name: 'Banana & peanut toast', desc: 'Fruit, carbs and fats. Check for nut allergies first.', cats: ['quick', 'vegetarian', 'eggfree'] },
  { id: 'moong-chilla', emo: '🫓', name: 'Moong chilla & curd', desc: 'A savoury lentil pancake with a cooling side of curd.', cats: ['indian', 'vegetarian', 'eggfree'] },
  { id: 'banana-smoothie', emo: '🥛', name: 'Milk & banana smoothie', desc: 'Blend milk or a suitable alternative with fruit.', cats: ['quick', 'vegetarian', 'eggfree'] },
  { id: 'sambar-idli', emo: '🍲', name: 'Sambar & idli', desc: 'Lentils and steamed rice cakes. Easy to adjust.', cats: ['indian', 'vegetarian', 'eggfree'] },
  { id: 'veggie-wrap', emo: '🧀', name: 'Cheese & veggie wrap', desc: 'Cheese, vegetables and a sauce you enjoy.', cats: ['quick', 'vegetarian', 'eggfree'] },
  { id: 'chana-fruit', emo: '🥜', name: 'Roasted chana & fruit', desc: 'A portable snack with crunch and variety.', cats: ['indian', 'vegetarian', 'eggfree'] }
];

module.exports = { LESSONS, FOODS };
