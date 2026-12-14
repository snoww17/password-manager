import { driver } from './driver.js';

let guide;
export function close() {
  if (guide?.isActive()) guide.destroy();
}

export function pointingAt(id) {
  return guide?.isActive() && guide.getActiveElement()?.id === id;
}

function run(steps) {
  close();
  guide = driver({
    steps,
    animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    smoothScroll: false, stagePadding: 6, stageRadius: 6,
    popoverClass: 'snowward-tour', overlayOpacity: .68,
    nextBtnText: 'Далее', prevBtnText: 'Назад', doneBtnText: 'Готово',
    onPopoverRender({ closeButton }) {
      closeButton.setAttribute('aria-label', 'Закрыть тур');
    },
  });
  guide.drive();
}

// Keep the generator and save button live. Closing a hint never modifies a record.
function pointTo(id, title, description) {
  const element = document.getElementById(id);
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: 'center', behavior: 'instant' });
  run([{ element, popover: { title, description, side: 'top', showButtons: ['close'] } }]);
}

export function start() {
  const repeats = document.querySelectorAll('#reused-list li');
  const steps = [
    { element: '[aria-labelledby="weak-title"] header', popover: {
      title: 'Что стоит проверить',
      description: 'Счётчик показывает, сколько паролей легко угадать. Нажмите «Исправить» у записи, чтобы сменить пароль.',
      showButtons: ['next', 'close'],
    } },
    { element: '[aria-labelledby="reused-title"] header', popover: {
      title: repeats.length === 2 ? 'Почему две записи?' : 'Как считаются повторы',
      description: repeats.length === 2
        ? 'У двух записей один пароль. Достаточно изменить его у одной из них, чтобы обе исчезли из списка.'
        : repeats.length ? 'Здесь посчитаны все записи с одинаковыми паролями. Создайте для каждой свой.'
          : 'Сейчас у каждой записи свой пароль. Здесь появятся совпадения, если они возникнут.',
    } },
  ];
  if (repeats.length) {
    const row = repeats[0];
    steps.push({ element: row, disableActiveInteraction: true, popover: {
      title: 'Замените один пароль',
      description: 'Откройте выделенную запись и создайте для неё отдельный пароль. Запись изменится только после сохранения.',
      doneBtnText: 'К редактору',
      onNextClick() {
        close();
        row.querySelector('button').click();
        pointTo('generate', 'Новый пароль', 'Нажмите «Сгенерировать пароль». В редакторе появятся новый пароль и оценка его надёжности.');
      },
    } });
  }
  run(steps);
}

export function showSave() {
  pointTo('save', 'Проверьте результат', 'Нажмите «Сохранить запись», чтобы обновить пароль в демо и снова проверить совпадения.');
}

export function showResult(report) {
  run([{ element: '[aria-labelledby="reused-title"] header', popover: {
    title: report.reused.length ? 'Проверка обновлена' : 'Совпадений нет',
    description: report.reused.length ? 'Новый пароль сохранён. Ниже остались записи, которым ещё нужна замена.'
      : 'Теперь у каждой записи свой пароль. Список повторов пуст.',
    showButtons: ['next', 'close'],
  } }]);
}
