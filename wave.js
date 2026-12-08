(() => {
  "use strict";

  function compileExpression(source) {
    const tokenPattern = /\s*(?:(\d+(?:\.\d*)?|\.\d+)|([a-z]+)|([+*/^()-]))/iy;
    const input = source.trim().toLowerCase();
    if (!input || input.length > 120) throw new Error("Enter a function up to 120 characters long.");
    const tokens = [];
    while (tokenPattern.lastIndex < input.length) {
      const match = tokenPattern.exec(input);
      if (!match) throw new Error("Use numbers, x, t, pi, and standard arithmetic.");
      tokens.push(match[1] ? Number(match[1]) : match[2] ?? match[3]);
    }

    const functions = new Map([
      ["sin", Math.sin], ["cos", Math.cos], ["abs", Math.abs], ["sqrt", Math.sqrt],
    ]);
    const operations = {
      "+": (a, b) => a + b,
      "-": (a, b) => a - b,
      "*": (a, b) => a * b,
      "/": (a, b) => a / b,
      "^": (a, b) => a ** b,
    };
    const precedence = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
    let index = 0;

    function group() {
      const value = expression(0);
      if (tokens[index++] !== ")") throw new Error("Close each opening parenthesis.");
      return value;
    }

    function term() {
      const token = tokens[index++];
      if (typeof token === "number") return () => token;
      if (token === "x") return (x) => x;
      if (token === "t") return (_, t) => t;
      if (token === "pi") return () => Math.PI;
      if (token === "(") return group();
      if (token === "-" || token === "+") {
        const value = expression(3);
        return token === "-" ? (x, t) => -value(x, t) : value;
      }

      if (functions.has(token)) {
        if (tokens[index++] !== "(") throw new Error("Put the function’s argument in parentheses.");
        const value = group();
        const fn = functions.get(token);
        return (x, t) => fn(value(x, t));
      }
      throw new Error("Try numbers, x, t, pi, sin, cos, abs, or sqrt.");
    }

    function expression(minimum) {
      let left = term();
      while (Object.hasOwn(precedence, tokens[index]) && precedence[tokens[index]] >= minimum) {
        const operator = tokens[index++];
        const evaluateRight = expression(precedence[operator] + (operator === "^" ? 0 : 1));
        const evaluateLeft = left;
        const combine = operations[operator];
        left = (x, t) => combine(evaluateLeft(x, t), evaluateRight(x, t));
      }
      return left;
    }

    const evaluate = expression(0);
    if (index !== tokens.length) throw new Error("Check the parentheses and write * for multiplication.");
    return evaluate;
  }

  function estimateRange(evaluate) {
    let max = 0;
    let finite = false;
    for (const time of [0, .5, 1, 2, 4]) {
      for (let step = 0; step <= 96; step++) {
        const value = evaluate(step / 96 * 2 * Math.PI, time);
        if (!Number.isFinite(value)) continue;
        finite = true;
        max = Math.max(max, Math.abs(value));
      }
    }
    if (!finite) throw new Error("This function has no plottable values in the sampled range.");
    return Math.max(1, max);
  }

  function startPlayground() {
    const canvas = document.querySelector("#wave");
    const context = canvas.getContext("2d");
    if (!context) return;

    const control = document.querySelector(".wave-control");
    const input = document.querySelector("#wave-expression");
    const status = document.querySelector("#wave-status");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let evaluate = compileExpression(input.value);
    let currentExpression = input.value;
    let range = 1;
    let elapsed = 0;
    let previousTime = null;
    let frame = 0;
    let inView = false;
    let remaining = 4600;

    function draw() {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.round(width * ratio);
      const pixelHeight = Math.round(height * ratio);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

      const mid = height / 2;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      context.lineWidth = 1;
      context.strokeStyle = "#c2cec0";
      context.beginPath();
      for (let tick = 0; tick <= 8; tick++) {
        const x = tick * width / 8;
        context.moveTo(x, mid - 4);
        context.lineTo(x, mid + 4);
      }
      context.moveTo(0, mid);
      context.lineTo(width, mid);
      context.stroke();

      const breathe = currentExpression === "sin(3*x-t)";
      const amplitude = breathe ? .64 + .36 * Math.sin(elapsed * .64 + Math.PI / 5) : 1;
      const samples = Math.ceil(width / 2);
      let lastY = null;
      context.lineWidth = 2;
      context.strokeStyle = "#563675";
      context.beginPath();
      for (let step = 0; step <= samples; step++) {
        const position = step / samples;
        const value = evaluate(position * 2 * Math.PI, elapsed);
        const y = mid - (value / range) * amplitude * (mid - 8);
        if (!Number.isFinite(y) || Math.abs(y - mid) > 2 * height) {
          lastY = null;
          continue;
        }
        if (lastY === null || Math.abs(y - lastY) > height) context.moveTo(position * width, y);
        else context.lineTo(position * width, y);
        lastY = y;
      }
      context.stroke();
    }

    function animate(time) {
      frame = 0;
      if (previousTime !== null) {
        const delta = time - previousTime;
        remaining -= delta;
        elapsed += Math.min(delta, 50) / 780;
      }
      previousTime = time;
      draw();
      syncAnimation();
    }

    function syncAnimation() {
      if (!motion.matches && inView && !document.hidden && remaining > 0) {
        if (!frame) frame = requestAnimationFrame(animate);
      } else {
        cancelAnimationFrame(frame);
        frame = 0;
        previousTime = null;
      }
    }

    function plot(reportError = false) {
      const source = input.value.trim();
      if (!reportError) {
        input.removeAttribute("aria-invalid");
        status.textContent = "";
      }
      if (source === currentExpression) return;
      try {
        const expression = compileExpression(source);
        const suitableRange = estimateRange(expression);
        currentExpression = source;
        evaluate = expression;
        range = suitableRange;
        elapsed = 0;
        previousTime = null;
        remaining = 4600;
        canvas.setAttribute("aria-label", "Graph of " + currentExpression);
        draw();
        syncAnimation();
      } catch (error) {
        if (reportError) {
          input.setAttribute("aria-invalid", "true");
          status.textContent = error.message;
        }
      }
    }

    input.addEventListener("input", () => plot());
    input.addEventListener("blur", () => plot(true));
    motion.addEventListener("change", syncAnimation);
    document.addEventListener("visibilitychange", syncAnimation);
    new ResizeObserver(draw).observe(canvas);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) remaining = 4600;
      syncAnimation();
    }).observe(canvas);

    control.hidden = false;
    draw();
    syncAnimation();
  }

  if (typeof document !== "undefined") startPlayground();
})();
