const SHARP = 1.5;
const EDGE = "#0b6f9e";

function offset(node, root) {
  let x = 0;
  let y = 0;
  for (let step = node; step && step !== root; step = step.offsetParent) {
    x += step.offsetLeft;
    y += step.offsetTop;
  }
  return { x, y, width: node.offsetWidth, height: node.offsetHeight };
}

function gradient(ctx, box, stops) {
  const fill = ctx.createLinearGradient(0, box.y, 0, box.y + box.height);
  for (const [at, colour] of stops) fill.addColorStop(at, colour);
  return fill;
}

function lines(ctx, text, width) {
  return text.split("\n").flatMap((paragraph) => {
    const out = [""];
    for (const word of paragraph.split(/(\s+)/)) {
      const joined = out.at(-1) + word;
      if (ctx.measureText(joined.trimEnd()).width <= width) {
        out[out.length - 1] = joined;
        continue;
      }
      if (out.at(-1).trim()) out.push("");
      for (const letter of word.trimStart()) {
        if (ctx.measureText(out.at(-1) + letter).width > width) out.push("");
        out[out.length - 1] += letter;
      }
    }
    return out.map((line) => line.trimEnd());
  });
}

function write(ctx, node, box) {
  const style = getComputedStyle(node);
  const size = parseFloat(style.fontSize);
  const leading = parseFloat(style.lineHeight) || size * 1.3;
  const centred = style.textAlign === "center";
  const top = box.y + parseFloat(style.paddingTop);
  ctx.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
  ctx.fillStyle = style.color;
  ctx.textBaseline = "middle";
  ctx.textAlign = centred ? "center" : "left";
  lines(ctx, node.textContent, box.width + 1).forEach((line, i) => {
    const y = top + leading * (i + 0.5);
    ctx.fillText(line, centred ? box.x + box.width / 2 : box.x, y);
    if (node.tagName === "A")
      ctx.fillRect(box.x, y + size * 0.52, ctx.measureText(line).width, 1);
  });
}

function pill(ctx, node, box) {
  const green = node.classList.contains("go");
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, box.height / 2);
  ctx.fillStyle = gradient(
    ctx,
    box,
    green
      ? [
          [0, "#f8ffe9"],
          [0.48, "#d3f58f"],
          [0.52, "#8fd13c"],
          [1, "#d3f58f"],
        ]
      : [
          [0, "#f0fdff"],
          [0.48, "#c3f1fc"],
          [0.52, "#8edcf5"],
          [1, "#c3f1fc"],
        ],
  );
  ctx.fill();
  ctx.strokeStyle = green ? "#3f7a12" : EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
  const style = getComputedStyle(node);
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  ctx.fillStyle = style.color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(node.textContent, box.x + box.width / 2, box.y + box.height / 2);
}

function paper(ctx, note, root, scrolled) {
  const box = offset(note, root);
  box.y -= scrolled;
  const style = getComputedStyle(note);
  ctx.save();
  ctx.translate(box.x + box.width / 2, box.y + box.height / 2);
  ctx.rotate(
    ((parseFloat(note.style.getPropertyValue("--tilt")) || 0) * Math.PI) / 180,
  );
  ctx.translate(-box.width / 2, -box.height / 2);
  ctx.shadowColor = "rgb(3 44 68 / 0.24)";
  ctx.shadowBlur = 14 * SHARP;
  ctx.shadowOffsetY = 7 * SHARP;
  ctx.fillStyle = style.backgroundColor;
  ctx.fillRect(0, 0, box.width, box.height);
  ctx.shadowColor = "transparent";

  for (const picture of note.querySelectorAll(".guest-picture")) {
    const frame = offset(picture, note);
    ctx.fillStyle = "#fff";
    ctx.fillRect(frame.x, frame.y, frame.width, frame.height);
    ctx.strokeStyle = "rgb(3 44 68 / 0.25)";
    ctx.strokeRect(frame.x, frame.y, frame.width, frame.height);
    const image = picture.querySelector("img");
    if (!image?.complete || !image.naturalWidth) continue;
    const held = offset(image, note);
    const scale = Math.min(
      held.width / image.naturalWidth,
      held.height / image.naturalHeight,
    );
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(
      image,
      held.x + (held.width - width) / 2,
      held.y + (held.height - height) / 2,
      width,
      height,
    );
  }
  for (const words of note.querySelectorAll(
    ".guest-message, .guest-missing, .guest-signed > *, .guest-reply",
  ))
    write(ctx, words, offset(words, note));
  for (const answer of note.querySelectorAll(".guest-reply")) {
    const at = offset(answer, note);
    ctx.strokeStyle = "rgb(3 44 68 / 0.4)";
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(at.x, at.y);
    ctx.lineTo(at.x + at.width, at.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const x = box.width / 2;
  const head = ctx.createRadialGradient(x - 3, -2, 0, x, 2, 11);
  head.addColorStop(0, "#fff");
  head.addColorStop(0.12, "#fff");
  head.addColorStop(0.38, style.getPropertyValue("--pin").trim());
  head.addColorStop(1, style.getPropertyValue("--pin").trim());
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(x, 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function paintBoard(canvas, root, pixels) {
  const width = pixels.width * SHARP;
  const height = pixels.height * SHARP;
  if (canvas.width !== width || canvas.height !== height)
    Object.assign(canvas, { width, height });
  const ctx = canvas.getContext("2d");
  ctx.setTransform(SHARP, 0, 0, SHARP, 0, 0);

  const whole = { x: 0, y: 0, ...pixels };
  ctx.fillStyle = gradient(ctx, whole, [
    [0, "#d9f4ff"],
    [0.6, "#9adcf3"],
    [1, "#7fd0ee"],
  ]);
  ctx.fillRect(0, 0, pixels.width, pixels.height);

  const wall = root.querySelector(".guest-wall");
  if (wall.offsetHeight) {
    const area = offset(wall, root);
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x, area.y, area.width, area.height);
    ctx.clip();
    for (const note of wall.querySelectorAll(".guest-note"))
      paper(ctx, note, root, wall.scrollTop);
    ctx.restore();
  }
  for (const words of root.querySelectorAll(".guest-state p"))
    write(ctx, words, offset(words, root));
  for (const button of root.querySelectorAll(".guest-state button"))
    pill(ctx, button, offset(button, root));

  const heading = root.querySelector(".guest-heading");
  const bar = offset(heading, root);
  ctx.save();
  ctx.shadowColor = "rgb(3 44 68 / 0.18)";
  ctx.shadowBlur = 16 * SHARP;
  ctx.shadowOffsetY = 6 * SHARP;
  ctx.fillStyle = gradient(ctx, bar, [
    [0, "#ffffff"],
    [0.48, "#e9faff"],
    [0.52, "#c8eefc"],
    [1, "#eefbff"],
  ]);
  ctx.fillRect(bar.x, bar.y, bar.width, bar.height);
  ctx.restore();
  ctx.fillStyle = EDGE;
  ctx.fillRect(bar.x, bar.y + bar.height - 1, bar.width, 1);
  for (const words of heading.querySelectorAll("h2, p"))
    write(ctx, words, offset(words, root));
  for (const button of heading.querySelectorAll("button"))
    pill(ctx, button, offset(button, root));
}
