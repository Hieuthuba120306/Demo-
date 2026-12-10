(function () {
  const dialog = document.querySelector(".gift-draw");
  if (!dialog || typeof dialog.showModal !== "function") return;

  const stateKey = "wonderlab.christmas.draw";
  const voucherKey = "wonderlab.christmas.voucher";
  let state = {};
  try {
    state = JSON.parse(sessionStorage.getItem(stateKey) || "{}") || {};
  } catch {}
  if (state.dismissed) return;

  function saveState() {
    try {
      sessionStorage.setItem(stateKey, JSON.stringify(state));
    } catch {}
  }

  const boxes = Array.from(dialog.querySelectorAll("[data-gift-box]"));
  const status = dialog.querySelector(".gift-draw__status");
  const reward = dialog.querySelector(".gift-draw__reward");
  const prize = reward.querySelector(".gift-draw__prize");
  const note = reward.querySelector(".gift-draw__reward-note");
  const codeField = reward.querySelector("label");
  const code = reward.querySelector("input");
  const shop = dialog.querySelector(".gift-draw__shop");
  const api = window.WonderlabAPI;

  function showReward(button, result) {
    button.classList.add("is-open");
    status.classList.add("sr-only");
    status.textContent = "Chúc mừng! Bạn bốc được mức giảm " + result.percent + "%.";
    prize.querySelector("strong").textContent = result.percent + "%";
    note.hidden = !result.code;
    note.textContent = result.code ? "Mã dùng một lần trong 7 ngày." : "";
    codeField.hidden = !result.code;
    code.value = result.code || "";
    reward.hidden = false;
    shop.hidden = false;
  }

  function animatePrize(button) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !prize.animate) return;
    const box = button.querySelector(".gift-draw__present").getBoundingClientRect();
    const target = prize.getBoundingClientRect();
    const x = box.left + (box.width - target.width) / 2 - target.left;
    const y = box.top - target.top;
    prize.animate([
      { transform: `translate(${x}px, ${y}px) scale(0.25)`, opacity: 0 },
      { transform: "translateY(-8px) scale(1.08)", opacity: 1, offset: 0.78 },
      { transform: "translateY(0) scale(1)", opacity: 1 },
    ], { duration: 580, delay: 120, easing: "ease-out", fill: "backwards" });
  }

  dialog.addEventListener("close", () => {
    state.dismissed = true;
    saveState();
  });
  code.addEventListener("focus", () => code.select());

  for (const button of boxes) {
    button.addEventListener("click", async () => {
      const box = Number(button.dataset.giftBox);
      if (state.result) return;
      if (!state.id) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        state.id = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      }
      state.box = box;
      saveState();
      boxes.forEach(item => { item.disabled = true; });
      status.textContent = "Đang mở hộp quà…";

      try {
        await api?.ready;
        if (api?.online) {
          const response = await api.request("/christmas-draw", "POST", {
            playId: state.id,
            box,
          });
          state.result = response.data;
          try {
            sessionStorage.setItem(voucherKey, state.result.code);
          } catch {}
        } else {
          const discounts = [10, 20, 30];
          for (let index = discounts.length - 1; index > 0; index--) {
            const swap = Math.floor(Math.random() * (index + 1));
            [discounts[index], discounts[swap]] = [discounts[swap], discounts[index]];
          }
          state.result = { percent: discounts[box] };
        }
        saveState();
        showReward(button, state.result);
        button.classList.add("is-celebrating");
        if (dialog.open) {
          animatePrize(button);
          shop.focus({ preventScroll: true });
        }
      } catch (error) {
        status.textContent = error.message || "Chưa mở được hộp quà. Vui lòng thử lại.";
        boxes.forEach(item => { item.disabled = false; });
        if (dialog.open) button.focus();
      }
    });
  }

  if (state.result && boxes[state.box]) {
    boxes.forEach(button => { button.disabled = true; });
    showReward(boxes[state.box], state.result);
  }
  dialog.showModal();
})();
