const enabled = document.querySelector("#enabled");
const speed = document.querySelector("#speed");
function render() {
  speed.disabled = !enabled.checked;
  document.querySelector("#state").textContent = enabled.checked ? "已开启" : "已暂停";
}
chrome.storage.local.get({ enabled: true, speed: false }, settings => {
  enabled.disabled = false;
  for (const input of [enabled, speed]) {
    input.checked = settings[input.id];
    input.onchange = () => {
      render();
      chrome.storage.local.set({ [input.id]: input.checked });
    };
  }
  render();
});
