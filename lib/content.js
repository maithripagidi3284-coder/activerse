'use strict';

// Content the app shows. Lesson IDs are public YouTube video IDs. Check each one
// (watch it, confirm the licence allows embedding) before a public launch.
const LESSONS = [
  { id: 'cbKkB3POqaY', title: 'Lesson 1', mins: 15, note: 'Follow along with the video. Stop if anything hurts.' },
  { id: 'Sou12pLJFCc', title: 'Lesson 2', mins: 15, note: 'Follow along with the video. Stop if anything hurts.' },
  { id: 'PfAAU3hVu5U', title: 'Lesson 3', mins: 15, note: 'Follow along with the video. Stop if anything hurts.' },
  { id: 'iMqj2R62CO8', title: 'Lesson 4', mins: 15, note: 'Follow along with the video. Stop if anything hurts.' },
  { id: '-SwqeFpf26Y', title: 'Lesson 5', mins: 15, note: 'Follow along with the video. Stop if anything hurts.' }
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
