import { animate } from './preview-motion.js';
import { createElement, Mail, GraduationCap, MessagesSquare } from './demo/lucide.js';
import { scoreEntries, isWeak, prepareEstimator, stopEstimator } from './demo/strength.js?v=dae62013';

const button = document.querySelector('#sample-fix');
const grade = document.querySelector('#sample-grade');
const count = document.querySelector('#sample-count b');
const bar = document.querySelector('.sample-track span');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const icons = [Mail, GraduationCap, MessagesSquare];
document.querySelectorAll('.sample-service').forEach((row, i) => {
  row.prepend(createElement(icons[i], { 'aria-hidden': 'true', 'stroke-width': 1.65 }));
});
for (const part of document.querySelectorAll('.vault-sample [hidden]')) part.hidden = false;

// This exercise has a separate, temporary record. It never opens a vault session.
const mail = { service: 'Почта', login: 'alex@example.com', password: '123456' };
let draft;
let step = 'fix';
function present(next, label, status, score) {
  step = next;
  button.textContent = label;
  grade.textContent = status;
  count.textContent = next === 'repeat' ? '0' : '1';
  const transform = 'scaleX(' + ((score + 1) / 5) + ')';
  if (reduced.matches || !bar.animate) {
    bar.style.transform = transform;
    return;
  }
  animate(bar, { transform }, { duration: .34, ease: 'easeOut' });
  if (next === 'repeat' || next === 'fix') {
    animate(count, { transform: ['translateY(4px)', 'translateY(0)'], opacity: [.3, 1] }, { duration: .24 });
  }
}

button.addEventListener('click', async () => {
  if (step === 'fix') {
    present('generate', 'Сгенерировать', 'Создайте новый пароль для «Почты».', 0);
    prepareEstimator();
  } else if (step === 'generate') {
    button.disabled = true;
    grade.textContent = 'Проверяем новый пароль…';
    try {
      const { generate } = await import('./demo/demo.js?v=c868408c');
      draft = generate({ length: 20, groups: ['lower', 'upper', 'digits', 'symbols'] }).password;
      const [score] = await scoreEntries([{ ...mail, password: draft }]);
      if (isWeak(score)) present('generate', 'Сгенерировать', 'Попробуйте другой пароль.', score);
      else present('save', 'Сохранить', 'Надёжный пароль. Сохраните изменения.', score);
    } catch {
      grade.textContent = 'Не удалось проверить пароль. Попробуйте ещё раз.';
    } finally {
      stopEstimator();
      button.disabled = false;
    }
  } else if (step === 'save') {
    mail.password = draft;
    draft = undefined;
    present('repeat', 'Повторить', 'Пароль сохранён. Слабых паролей нет.', 4);
  } else {
    mail.password = '123456';
    present('fix', 'Исправить', 'Слабый пароль', 0);
  }
});
