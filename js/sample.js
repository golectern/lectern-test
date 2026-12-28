/* Invented students, so every feature can be tried safely. No real person is listed here. */
window.sampleData = function () {
  'use strict';
  const F = [['Arin', 'ئارین'], ['Lana', 'لانا'], ['Hersh', 'هێرش'], ['Shene', 'شنێ'], ['Karwan', 'کاروان'], ['Rozhan', 'ڕۆژان'], ['Akam', 'ئاکام'], ['Berivan', 'بێریڤان'], ['Dler', 'دلێر'], ['Narmin', 'نەرمین'], ['Zana', 'زانا'], ['Hana', 'هانا'], ['Rebwar', 'ڕێبوار'], ['Tara', 'تارا'], ['Soran', 'سۆران'], ['Naz', 'ناز'], ['Hawre', 'هاوڕێ'], ['Shilan', 'شیلان'], ['Aso', 'ئاسۆ'], ['Kazhal', 'کەژاڵ']];
  const L = [['Example', 'نموونە'], ['Sample', 'تاقیکاری'], ['Test', 'تێست'], ['Demo', 'دیمۆ']];
  const make = (short, n, groups) => Array.from({ length: n }, (_, i) => {
    const f = F[i % F.length], l = L[Math.floor(i / F.length) % L.length];
    return { id: short + '-' + String(i + 1).padStart(2, '0'), name: f[0] + ' ' + l[0], alt: f[1] + ' ' + l[1], group: groups[Math.floor(i / (n / groups.length))] };
  });
  return {
    app: 'lectern-class', v: 1, demo: true,
    courses: [
      { id: 'LLA', name: 'Language Learning Approaches', groups: ['A', 'B'] },
      { id: 'RW3', name: 'Reading & Writing III', groups: ['A', 'B'] },
      { id: 'SLL', name: 'Introduction to SLL', groups: ['Morning', 'Evening'] },
    ],
    students: { LLA: make('LLA', 24, ['A', 'B']), RW3: make('RW3', 80, ['A', 'B']), SLL: make('SLL', 40, ['Morning', 'Evening']) },
    att: {}, pts: {}, picks: {}, made: {}, hist: {}, apart: {}, ui: { course: 'LLA', group: 'A' }, set: {}, share: {}, attset: {},
  };
};
