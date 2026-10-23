const countOutput = document.querySelector('#visibleCount');
const savedCount = Number(window.localStorage.getItem('qa-test-run-count') ?? '0');
let count = Number.isFinite(savedCount) && savedCount >= 0 ? savedCount : 0;

function render() {
  countOutput.textContent = String(count);
  window.localStorage.setItem('qa-test-run-count', String(count));
}

document.querySelector('#increase').addEventListener('click', () => {
  count += 1;
  render();
});

document.querySelector('#reset').addEventListener('click', () => {
  count = 0;
  render();
});

render();
