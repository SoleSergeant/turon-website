const menu = document.querySelector('.mobile-nav');
const summary = menu.querySelector('summary');

menu.addEventListener('click', event => {
  if (event.target.closest('a')) menu.open = false;
});

menu.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !menu.open) return;
  menu.open = false;
  summary.focus();
});
