import { animate } from './preview-motion.js';
import { createElement, Mail, GraduationCap, MessagesSquare } from './demo/lucide.js';
import { scoreEntries, isWeak, prepareEstimator, stopEstimator } from './demo/strength.js?v=dae62013';

const button = document.querySelector('#sample-fix');
const grade = document.querySelector('#sample-grade');
const count = document.querySelector('#sample-count b');
const comparison = document.querySelector('#sample-comparison');
const current = document.querySelector('#sample-old');
const candidate = document.querySelector('#sample-new');
const rating = document.querySelector('#sample-rating');
const bar = document.querySelector('#sample-strength');
const again = document.querySelector('#sample-again');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const icons = [Mail, GraduationCap, MessagesSquare];
document.querySelectorAll('.sample-service').forEach((row, i) => {
  row.prepend(createElement(icons[i], { 'aria-hidden': 'true', 'stroke-width': 1.65 }));
});
for (const part of document.querySelectorAll('#sample-count, #sample-fix, #sample-feedback, #sample-note')) part.hidden = false;

// This exercise has a separate, temporary record. It never opens a vault session.
const initialPassword = '123456';
const mail = { service: 'Почта', login: 'alex@example.com', password: initialPassword };
const passwordLength = 20;
let draft;
let step = 'fix';

function present(next, label, status) {
  step = next;
  button.textContent = label;
  grade.textContent = status;
  comparison.inert = next === 'fix';
  comparison.classList.toggle('open', next !== 'fix');
  document.querySelector('#sample-before').textContent = next === 'repeat' ? 'Было' : 'Текущий пароль';
  document.querySelector('#sample-after').textContent = next === 'repeat' ? 'Стало' : 'Новый пароль';
  again.hidden = next !== 'save';
  count.textContent = next === 'repeat' ? '0' : '1';
  if (!reduced.matches && count.animate && (next === 'repeat' || next === 'fix')) {
    animate(count, { transform: ['translateY(4px)', 'translateY(0)'], opacity: [.3, 1] }, { duration: .24 });
  }
}

function preview(password, label, score) {
  candidate.textContent = password;
  rating.textContent = label;
  const scale = score === undefined ? 0 : (score + 1) / 5;
  bar.style.transform = `scaleX(${scale})`;
  if (password && !reduced.matches && candidate.animate) {
    candidate.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }],
      { duration: 420, easing: 'ease-out' });
    bar.animate([{ transform: 'scaleX(0)' }, { transform: bar.style.transform }],
      { duration: 420, easing: 'ease-out' });
  }
}

async function generatePassword() {
  if (button.disabled) return;
  const trigger = document.activeElement;
  button.disabled = again.disabled = true;
  grade.textContent = 'Проверяем новый пароль…';
  try {
    const { generate } = await import('./demo/demo.js?v=8c675b96');
    const { password } = generate({ length: passwordLength, groups: ['lower', 'upper', 'digits', 'symbols'] });
    const [score] = await scoreEntries([{ ...mail, password }]);
    if (isWeak(score)) {
      draft = undefined;
      preview(password, 'Недостаточно надёжный', score);
      present('generate', 'Сгенерировать', 'Этот вариант легко угадать. Создайте другой.');
      return;
    }
    draft = password;
    const strength = score === 4 ? 'Очень надёжный' : 'Надёжный';
    preview(password, `${strength} · ${password.length} символов`, score);
    present('save', 'Сохранить', 'В новом пароле есть заглавные и строчные буквы, цифры и знаки.');
  } catch {
    grade.textContent = 'Не удалось проверить пароль. Попробуйте ещё раз.';
  } finally {
    stopEstimator();
    button.disabled = again.disabled = false;
    if (document.activeElement === document.body && (trigger === button || trigger === again)) {
      (trigger.hidden ? button : trigger).focus({ preventScroll: true });
    }
  }
}

again.addEventListener('click', generatePassword);
button.addEventListener('click', () => {
  if (step === 'fix') {
    current.textContent = mail.password;
    preview('', `${passwordLength} случайных символов`);
    present('generate', 'Сгенерировать', 'Шесть цифр подряд легко угадать.');
    prepareEstimator();
  } else if (step === 'generate') {
    void generatePassword();
  } else if (step === 'save') {
    mail.password = draft;
    draft = undefined;
    present('repeat', 'Повторить', 'Пароль сохранён в примере. Слабых паролей нет.');
  } else {
    mail.password = initialPassword;
    present('fix', 'Исправить', 'Слабый пароль');
  }
});
