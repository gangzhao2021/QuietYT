const enabled = document.querySelector("#enabled");
const direct = document.querySelector("#direct");
const quick = document.querySelector("#quick");
const fallback = document.querySelector("#fallback");
const speed = document.querySelector("#speed");
function render() {
  direct.disabled = !enabled.checked;
  quick.disabled = !enabled.checked || !direct.checked;
  fallback.disabled = !enabled.checked;
  speed.disabled = !enabled.checked;
  document.querySelector("#state").textContent = enabled.checked ? "已开启" : "已暂停";
}
chrome.storage.local.get({ enabled: true, direct: true, quick: false, fallback: true, speed: false }, settings => {
  enabled.disabled = false;
  for (const input of [enabled, direct, quick, fallback, speed]) {
    input.checked = settings[input.id];
    input.onchange = () => {
      render();
      chrome.storage.local.set({ [input.id]: input.checked });
    };
  }
  render();
});
