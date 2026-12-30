// packages/rtf-viewer/src/lifecycle.ts
function abortError() {
  return new DOMException("The operation was aborted.", "AbortError");
}
function checkAbort(signal) {
  if (signal?.aborted) throw abortError();
}
function nextTask() {
  const scheduler = globalThis.scheduler;
  if (typeof scheduler?.yield === "function") return scheduler.yield();
  if (typeof MessageChannel === "function") {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}
function abortable(promise, signal, late) {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    let settled = false;
    const abort = () => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      reject(abortError());
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        if (settled) {
          late?.(value);
          return;
        }
        settled = true;
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", abort);
        if (settled) return;
        settled = true;
        reject(error);
      }
    );
  });
}
function freezeDeep(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freezeDeep(child);
  }
  return value;
}

// packages/rtf-viewer/src/layout.ts
var graphemes = new Intl.Segmenter(void 0, { granularity: "grapheme" });
var cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
var opening = /[（［｛〈《「『【〔〖〘〚“‘([{]$/u;
var closing = /^[、。，．？！：；）］｝〉》」』】〕〗〙〛”’!?,.;:)\]}]/u;
var MIN_COLUMN_WIDTH = 1;
var EPSILON = 1e-3;
var YIELD_EVERY = 32;
async function tokenize(paragraph, signal) {
  const result = [];
  let current;
  let previous = "";
  let count = 0;
  let tokenClusters = 0;
  const end = () => {
    current = void 0;
    previous = "";
  };
  const marker = paragraph.listMarker;
  if (marker) {
    result.push({ kind: "text", parts: [{ text: marker.text, style: paragraph.markStyle }] });
    if (marker.follow === "tab") result.push({ kind: "tab" });
    else if (marker.follow === "space")
      result.push({ kind: "space", parts: [{ text: " ", style: paragraph.markStyle }] });
  }
  for (const run of paragraph.runs) {
    if (run.kind === "image") {
      end();
      result.push({ kind: "image", id: run.imageId });
      continue;
    }
    if (run.style.hidden) continue;
    for (const { segment } of graphemes.segment(run.text)) {
      if (++count % 2048 === 0) {
        await nextTask();
        checkAbort(signal);
      }
      if (segment === "\n" || segment === "	") {
        end();
        result.push({ kind: segment === "\n" ? "break" : "tab" });
        continue;
      }
      const space = segment === " ";
      const boundary = previous && (cjk.test(previous) || cjk.test(segment)) && !opening.test(previous) && !closing.test(segment);
      if (!current || current.kind !== (space ? "space" : "text") || boundary) {
        current = { kind: space ? "space" : "text", parts: [] };
        tokenClusters = 0;
        result.push(current);
      }
      if (++tokenClusters > 16384)
        throw new RangeError("An unbroken text token exceeds 16,384 grapheme clusters.");
      const last = current.parts.at(-1);
      if (last && last.style === run.style) last.text += segment;
      else current.parts.push({ text: segment, style: run.style });
      previous = segment;
    }
  }
  return result;
}
function measured(token, services) {
  if (token.kind === "image") {
    const size = services.imageSize(token.id);
    return [{ kind: "image", id: token.id, width: size.width, ascent: size.height, descent: 0 }];
  }
  if (token.kind === "tab" || token.kind === "break") return [];
  return token.parts.map((part) => ({
    kind: "text",
    part,
    ...services.measure(part.text, part.style)
  }));
}
var totalWidth = (parts) => parts.reduce((sum, part) => sum + part.width, 0);
function splitText(token, width, services) {
  const fitted = [];
  const remaining = [];
  let available = width;
  for (let index = 0; index < token.parts.length; index++) {
    const part = token.parts[index];
    if (remaining.length) {
      remaining.push(part);
      continue;
    }
    const size = services.measure(part.text, part.style).width;
    if (size <= available) {
      fitted.push(part);
      available -= size;
      continue;
    }
    const chars = Array.from(graphemes.segment(part.text), (item) => item.segment);
    let low = 0, high = chars.length;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (services.measure(chars.slice(0, mid).join(""), part.style).width <= available) low = mid;
      else high = mid - 1;
    }
    if (low === 0 && fitted.length === 0) low = 1;
    if (low > 0) fitted.push({ ...part, text: chars.slice(0, low).join("") });
    if (low < chars.length) remaining.push({ ...part, text: chars.slice(low).join("") });
  }
  return [
    { kind: token.kind, parts: fitted },
    remaining.length ? { kind: token.kind, parts: remaining } : void 0
  ];
}
function colour(model, index, fallback = "#000000") {
  return (index === null ? null : model.colors[index]) ?? fallback;
}
var channels = (value) => {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) return void 0;
  const number = Number.parseInt(match[1], 16);
  return [number >> 16 & 255, number >> 8 & 255, number & 255];
};
function shadingFill(model, shading) {
  if (!shading) return void 0;
  const background = colour(model, shading.background, "#ffffff");
  if (shading.intensity === null) {
    return shading.background === null ? void 0 : background;
  }
  const back = channels(background);
  const front = channels(colour(model, shading.foreground, "#000000"));
  if (!back || !front) return background;
  const ratio = Math.min(1, Math.max(0, shading.intensity / 1e4));
  const mix = (index) => Math.round(back[index] + (front[index] - back[index]) * ratio);
  return `#${[0, 1, 2].map((index) => mix(index).toString(16).padStart(2, "0")).join("")}`;
}
async function layoutParagraph(block, blockIndex, columnLeft, columnWidth, ctx) {
  const style = block.style;
  const paragraphLeft = columnLeft + style.leftIndent;
  let paragraphWidth = columnWidth - style.leftIndent - style.rightIndent;
  if (![
    paragraphLeft,
    paragraphWidth,
    style.firstLineIndent,
    style.spaceBefore,
    style.spaceAfter
  ].every(Number.isFinite))
    throw new RangeError("Paragraph geometry is not a finite number.");
  if (paragraphWidth - Math.max(0, style.firstLineIndent) < MIN_COLUMN_WIDTH) {
    ctx.warn(
      "narrow-column",
      "Paragraph indents leave no usable line width; the line box was clamped to a minimum."
    );
    paragraphWidth = MIN_COLUMN_WIDTH + Math.max(0, style.firstLineIndent);
  }
  if (style.lineSpacing.kind !== "auto" && !(style.lineSpacing.value > 0))
    throw new RangeError("Invalid line spacing.");
  const lines = [];
  const tokens = await tokenize(block, ctx.signal);
  const mark = ctx.services.measure("Mg", block.markStyle);
  let firstLine = true;
  let parts = [];
  let width = 0;
  let forcedEnding = false;
  let y = 0;
  const lineX = () => paragraphLeft + (firstLine ? style.firstLineIndent : 0);
  const available = () => paragraphWidth - (firstLine ? style.firstLineIndent : 0);
  const emit = (last, forced = false) => {
    while (parts.at(-1)?.kind === "text" && /^ +$/.test(parts.at(-1).part.text)) {
      width -= parts.pop().width;
    }
    let ascent = mark.ascent, descent = mark.descent;
    for (const part of parts) {
      const shift2 = part.kind === "text" ? part.part.style.baseline : 0;
      ascent = Math.max(ascent, part.ascent + shift2);
      descent = Math.max(descent, part.descent - shift2);
    }
    const natural = Math.max(1, ascent + descent);
    let height = natural;
    const spacing = style.lineSpacing;
    if (spacing.kind === "exact") height = Math.max(0.1, spacing.value);
    else if (spacing.kind === "atLeast") height = Math.max(natural, spacing.value);
    else if (spacing.kind === "multiple") height = Math.max(0.1, natural * spacing.value);
    if (height > ctx.contentHeight)
      ctx.warn(
        "oversized-line",
        "A line is taller than the page content area; it is placed once and may overflow."
      );
    if (width > available() + EPSILON)
      ctx.warn(
        "oversized-inline",
        "An indivisible text cluster or inline image is wider than the paragraph."
      );
    let x = lineX();
    const slack = Math.max(0, available() - width);
    if (style.align === "center") x += slack / 2;
    if (style.align === "right") x += slack;
    const spaces = parts.filter((part) => part.kind === "text" && /^ +$/.test(part.part.text));
    const extraSpace = style.align === "justify" && !last && !forced && spaces.length > 0 ? slack / spaces.length : 0;
    const baseline = y + ascent + (height - natural) / 2;
    const fragments = [];
    const startX = x;
    for (const part of parts) {
      if (part.kind === "image") {
        fragments.push({
          kind: "image",
          imageId: part.id,
          x,
          y: baseline - part.ascent,
          width: part.width,
          height: part.ascent
        });
      } else {
        const textStyle = part.part.style;
        const spaceExtra = /^ +$/.test(part.part.text) ? extraSpace : 0;
        fragments.push({
          kind: "text",
          text: part.part.text,
          x,
          y,
          width: part.width + spaceExtra,
          height,
          baseline: baseline - textStyle.baseline,
          font: ctx.services.font(textStyle),
          fontSize: textStyle.fontSize,
          color: colour(ctx.model, textStyle.color),
          highlight: textStyle.highlight === null ? null : ctx.model.colors[textStyle.highlight] ?? null,
          underline: textStyle.underline,
          strike: textStyle.strike
        });
        x += spaceExtra;
      }
      x += part.width;
    }
    lines.push({
      x: startX,
      y,
      width: x - startX,
      height,
      paragraphIndex: blockIndex,
      fragments
    });
    y += height;
    firstLine = false;
    parts = [];
    width = 0;
  };
  for (let index = 0; index < tokens.length; index++) {
    if (lines.length > 0 && lines.length % 64 === 0) await ctx.tick();
    let token = tokens[index];
    if (token.kind === "break") {
      emit(false, true);
      forcedEnding = true;
      continue;
    }
    forcedEnding = false;
    if (token.kind === "tab") {
      const tab = ctx.model.defaultTab > 0 ? ctx.model.defaultTab : 36;
      const tabAdvance = () => {
        const position = lineX() - columnLeft + width;
        return tab - (position % tab + tab) % tab;
      };
      let advance = tabAdvance();
      if (width + advance > available() && parts.length > 0) {
        emit(false);
        advance = tabAdvance();
      }
      parts.push({
        kind: "text",
        part: { text: " ", style: block.markStyle },
        width: advance,
        ascent: mark.ascent,
        descent: mark.descent
      });
      width += advance;
      continue;
    }
    let additions = measured(token, ctx.services);
    let additionWidth = totalWidth(additions);
    if (width + additionWidth > available() + EPSILON && parts.length > 0) {
      emit(false);
      if (token.kind === "space") continue;
    }
    if (additionWidth > available() && (token.kind === "text" || token.kind === "space")) {
      const [head, tail] = splitText(token, available(), ctx.services);
      additions = measured(head, ctx.services);
      additionWidth = totalWidth(additions);
      if (tail) {
        tokens[index] = tail;
        index--;
      }
    }
    parts.push(...additions);
    width += additionWidth;
  }
  if (parts.length > 0 || firstLine || forcedEnding) emit(true);
  return lines;
}
function shift(line, delta) {
  line.y += delta;
  for (const fragment of line.fragments) {
    fragment.y += delta;
    if (fragment.kind === "text") fragment.baseline += delta;
  }
  return line;
}
async function layoutColumn(blocks, blockIndex, columnLeft, columnWidth, ctx) {
  const lines = [];
  let y = 0;
  for (const block of blocks) {
    if (block.kind !== "paragraph") {
      ctx.warn("unsupported-cell-content", "Only paragraphs are laid out inside a table cell.");
      continue;
    }
    await ctx.tick();
    y += Math.max(0, block.style.spaceBefore);
    for (const line of await layoutParagraph(block, blockIndex, columnLeft, columnWidth, ctx)) {
      lines.push(shift(line, y));
    }
    y = lines.at(-1) ? lines.at(-1).y + lines.at(-1).height : y;
    y += Math.max(0, block.style.spaceAfter);
  }
  return { lines, height: y };
}
function border(rules, model, side, x, y, width, height) {
  if (!side || !(side.width > 0)) return;
  const half = side.width / 2;
  rules.push(
    width === 0 ? {
      kind: "rule",
      x: x - half,
      y,
      width: side.width,
      height,
      color: colour(model, side.color)
    } : {
      kind: "rule",
      x,
      y: y - half,
      width,
      height: side.width,
      color: colour(model, side.color)
    }
  );
}
async function layoutDocument(model, services, options = {}) {
  checkAbort(options.signal);
  const p = model.page;
  const values = [p.width, p.height, p.marginLeft, p.marginRight, p.marginTop, p.marginBottom];
  if (!values.every(Number.isFinite) || p.width <= 0 || p.height <= 0 || p.width > 14400 || p.height > 14400 || values.slice(2).some((v) => v < 0) || p.width <= p.marginLeft + p.marginRight || p.height <= p.marginTop + p.marginBottom) {
    throw new RangeError("Invalid RTF paper size or margins.");
  }
  const maxPages = options.maxPages ?? 2e3;
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 2e3)
    throw new RangeError("Invalid page limit.");
  const pages = [];
  const diagnostics = [];
  const reported = /* @__PURE__ */ new Set();
  const warn = (code, message) => {
    if (!reported.has(code)) {
      reported.add(code);
      diagnostics.push({ code, message, offset: 0 });
    }
  };
  let page;
  let sinceYield = 0;
  let y = p.marginTop;
  const newPage = () => {
    if (pages.length >= maxPages)
      throw new RangeError("RTF page count exceeds the configured limit.");
    page = { index: pages.length, width: p.width, height: p.height, lines: [], decorations: [] };
    pages.push(page);
    y = p.marginTop;
  };
  newPage();
  const bottom = p.height - p.marginBottom;
  const contentLeft = p.marginLeft;
  const contentWidth = p.width - p.marginLeft - p.marginRight;
  const ctx = {
    model,
    services,
    signal: options.signal,
    contentHeight: bottom - p.marginTop,
    warn,
    // One counted yield point for the whole flow. Yielding once per unit of work instead ties
    // the cost to the document's shape: a table calls this once per cell, and a yield costs a
    // clamped timer, which made laying out a thousand rows cost more in timers than in layout.
    tick: async () => {
      checkAbort(options.signal);
      if (++sinceYield < YIELD_EVERY) return;
      sinceYield = 0;
      await nextTask();
      checkAbort(options.signal);
    }
  };
  for (let blockIndex = 0; blockIndex < model.blocks.length; blockIndex++) {
    await ctx.tick();
    const block = model.blocks[blockIndex];
    if (block.kind === "pageBreak") {
      newPage();
      continue;
    }
    if (block.kind === "row") {
      await layoutRow(block, blockIndex);
      continue;
    }
    if (block.runs.some(
      (run) => run.kind === "text" && /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Devanagari}\p{Script=Thai}]/u.test(
        run.text
      )
    ))
      warn(
        "complex-script-layout",
        "This script needs additional bidirectional or dictionary layout rules; rendering uses the initial horizontal layout."
      );
    const style = block.style;
    if (style.pageBreakBefore && (page.lines.length > 0 || y > p.marginTop)) newPage();
    let before = Math.max(0, style.spaceBefore);
    if (y + before >= bottom && page.lines.length > 0) {
      newPage();
      before = 0;
    }
    y += before;
    const lines = await layoutParagraph(block, blockIndex, contentLeft, contentWidth, ctx);
    for (const line of lines) {
      if (y + line.height > bottom + EPSILON && page.lines.length > 0) newPage();
      page.lines.push(shift(line, y - line.y));
      y += line.height;
    }
    y += Math.max(0, style.spaceAfter);
  }
  checkAbort(options.signal);
  return { pages, diagnostics };
  async function layoutRow(row, blockIndex) {
    if (row.cells.length === 0) return;
    let rightmost = row.left;
    for (const cell of row.cells)
      if (Number.isFinite(cell.right) && cell.right > rightmost) rightmost = cell.right;
    const shiftX = rowShift(row, rightmost);
    const plans = [];
    let previous = row.left;
    for (const cell of row.cells) {
      if (!Number.isFinite(cell.right) || cell.right <= previous) {
        warn(
          "invalid-cell-boundary",
          "A table cell boundary does not advance to the right; the cell was skipped."
        );
        continue;
      }
      const left = contentLeft + shiftX + previous;
      const right = contentLeft + shiftX + cell.right;
      previous = cell.right;
      const padding = {
        left: Math.max(0, cell.padding.left),
        right: Math.max(0, cell.padding.right),
        top: Math.max(0, cell.padding.top),
        bottom: Math.max(0, cell.padding.bottom)
      };
      let width = right - left - padding.left - padding.right;
      if (width < MIN_COLUMN_WIDTH) {
        warn(
          "narrow-table-cell",
          "Cell padding leaves no usable content width; the content box was clamped to a minimum."
        );
        width = MIN_COLUMN_WIDTH;
      }
      const content = await layoutColumn(cell.blocks, blockIndex, left + padding.left, width, ctx);
      plans.push({
        left,
        right,
        padding,
        borders: cell.borders,
        verticalAlign: cell.verticalAlign,
        fill: shadingFill(model, cell.shading),
        lines: content.lines.map((line) => shift(line, padding.top)),
        height: padding.top + content.height + padding.bottom
      });
    }
    if (plans.length === 0) return;
    const natural = Math.max(...plans.map((plan) => plan.height));
    let height = natural;
    if (row.height.kind === "atLeast") height = Math.max(natural, Math.max(0, row.height.value));
    else if (row.height.kind === "exact") {
      height = Math.max(0, row.height.value);
      if (natural > height + EPSILON)
        warn(
          "table-row-overflow",
          "Cell content is taller than the exact row height; it is drawn without clipping."
        );
    }
    if (height <= 0) return;
    const split = height > ctx.contentHeight;
    for (const plan of plans) {
      if (plan.verticalAlign !== "center" && plan.verticalAlign !== "bottom") continue;
      if (split) {
        warn(
          "unsupported-split-row-alignment",
          "A table row that continues across a page keeps its cell content top aligned."
        );
        continue;
      }
      const slack = height - plan.height;
      if (slack <= EPSILON) continue;
      const offset = plan.verticalAlign === "center" ? slack / 2 : slack;
      for (const line of plan.lines) shift(line, offset);
      plan.height += offset;
    }
    const stops = [
      ...new Set(plans.flatMap((plan) => plan.lines.map((line) => line.y + line.height)))
    ].sort((a, b) => a - b);
    let consumed = 0;
    for (; ; ) {
      const available = bottom - y;
      if (height - consumed <= available + EPSILON) {
        emitFragment(plans, consumed, height, true);
        return;
      }
      let cut = stops.filter((stop) => stop > consumed + EPSILON && stop - consumed <= available + EPSILON).at(-1);
      if (cut === void 0) {
        if (page.lines.length > 0 || page.decorations.length > 0) {
          newPage();
          continue;
        }
        const next = stops.find((stop) => stop > consumed + EPSILON);
        if (next === void 0) cut = Math.min(height, consumed + available);
        else {
          cut = next;
          warn(
            "oversized-table-row",
            "A table line is taller than the page content area; it is placed once and may overflow."
          );
        }
      }
      emitFragment(plans, consumed, cut, false);
      consumed = cut;
      newPage();
    }
  }
  function rowShift(row, rightmost) {
    const width = rightmost - row.left;
    if (!Number.isFinite(width) || width <= 0) return 0;
    if (row.align === "center") return (contentWidth - width) / 2 - row.left;
    if (row.align === "right") return contentWidth - width - row.left;
    return 0;
  }
  function emitFragment(plans, from, to, closing2) {
    const height = to - from;
    const top = y;
    for (const plan of plans) {
      if (plan.fill === void 0) continue;
      page.decorations.push({
        kind: "rule",
        x: plan.left,
        y: top,
        width: plan.right - plan.left,
        height,
        color: plan.fill
      });
    }
    for (const plan of plans) {
      const remaining = [];
      for (const line of plan.lines) {
        if (closing2 || line.y + line.height <= to + EPSILON)
          page.lines.push(shift(line, top - from));
        else remaining.push(line);
      }
      plan.lines = remaining;
      const rules = page.decorations;
      const width = plan.right - plan.left;
      const topSide = from > EPSILON ? plan.borders.top ?? plan.borders.bottom : plan.borders.top;
      const bottomSide = closing2 ? plan.borders.bottom : plan.borders.bottom ?? plan.borders.top;
      border(rules, model, plan.borders.left, plan.left, top, 0, height);
      border(rules, model, plan.borders.right, plan.right, top, 0, height);
      border(rules, model, topSide, plan.left, top, width, 0);
      border(rules, model, bottomSide, plan.left, top + height, width, 0);
    }
    y = top + height;
  }
}

// packages/rtf-viewer/src/paint.ts
function ceilPixels(value) {
  const nearest = Math.round(value);
  return nearest > 0 && Math.abs(value - nearest) <= Number.EPSILON * Math.abs(value) * 4 ? nearest : Math.ceil(value);
}
function pixelSize(page, options = {}) {
  const ppi = options.ppi ?? 96, scale = options.scale ?? 1, ratio = options.pixelRatio ?? 1;
  if (![ppi, scale, ratio].every((v) => Number.isFinite(v) && v > 0))
    throw new RangeError("PPI, scale and pixelRatio must be positive finite numbers.");
  if (![page.width, page.height].every((v) => Number.isFinite(v) && v > 0))
    throw new RangeError("Page dimensions must be positive finite numbers.");
  const factor = ppi / 72 * scale * ratio;
  if (!Number.isFinite(factor) || factor <= 0)
    throw new RangeError("Output scale exceeds the numeric range.");
  const width = ceilPixels(page.width * factor), height = ceilPixels(page.height * factor);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 32767 || height > 32767 || width * height > 32e6)
    throw new RangeError("Output canvas exceeds 32 million pixels or the dimension limit.");
  return { width, height, factor };
}
async function paintPage(canvas, page, images, options) {
  checkAbort(options.signal);
  const { width, height, factor } = pixelSize(page, options);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable.");
  context.save();
  try {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.setTransform(factor, 0, 0, factor, 0, 0);
    context.textBaseline = "alphabetic";
    context.fontKerning = "normal";
    context.direction = "ltr";
    for (const rule of page.decorations) {
      context.fillStyle = rule.color;
      context.fillRect(rule.x, rule.y, rule.width, rule.height);
    }
    for (let lineIndex = 0; lineIndex < page.lines.length; lineIndex++) {
      if (lineIndex % 32 === 0) {
        await nextTask();
        checkAbort(options.signal);
      }
      for (const fragment of page.lines[lineIndex].fragments) {
        if (fragment.kind === "image") {
          const image = images.get(fragment.imageId);
          if (image)
            context.drawImage(image, fragment.x, fragment.y, fragment.width, fragment.height);
          else {
            context.fillStyle = "#f1f3f5";
            context.fillRect(fragment.x, fragment.y, fragment.width, fragment.height);
            context.strokeStyle = "#9aa3ac";
            context.lineWidth = 0.5;
            context.strokeRect(fragment.x, fragment.y, fragment.width, fragment.height);
            context.beginPath();
            context.moveTo(fragment.x, fragment.y);
            context.lineTo(fragment.x + fragment.width, fragment.y + fragment.height);
            context.stroke();
          }
          continue;
        }
        if (fragment.highlight) {
          context.fillStyle = fragment.highlight;
          context.fillRect(fragment.x, fragment.y, fragment.width, fragment.height);
        }
        context.font = fragment.font;
        context.fillStyle = fragment.color;
        context.fillText(fragment.text, fragment.x, fragment.baseline);
        context.strokeStyle = fragment.color;
        context.lineWidth = Math.max(0.5, fragment.fontSize / 16);
        for (const position of [
          fragment.underline ? fragment.baseline + fragment.fontSize * 0.12 : null,
          fragment.strike ? fragment.baseline - fragment.fontSize * 0.3 : null
        ]) {
          if (position === null) continue;
          context.beginPath();
          context.moveTo(fragment.x, position);
          context.lineTo(fragment.x + fragment.width, position);
          context.stroke();
        }
      }
    }
    checkAbort(options.signal);
  } finally {
    context.restore();
  }
}

// packages/rtf-viewer/src/parser-client.ts
var MAX_BYTES = 16 * 1024 * 1024;
async function parseInput(input, options) {
  checkAbort(options.signal);
  if (!(input instanceof Blob) && !(input instanceof ArrayBuffer) && !(input instanceof Uint8Array))
    throw new TypeError("Expected a Blob, ArrayBuffer or Uint8Array.");
  const size = input instanceof Blob ? input.size : input.byteLength;
  if (!Number.isFinite(size) || size > MAX_BYTES) throw new RangeError("RTF input exceeds 16 MiB.");
  let bytes;
  if (input instanceof Blob) bytes = await abortable(input.arrayBuffer(), options.signal);
  else if (input instanceof ArrayBuffer) bytes = input.slice(0);
  else if (input instanceof Uint8Array) bytes = new Uint8Array(input).buffer;
  else throw new TypeError("Expected a Blob, ArrayBuffer or Uint8Array.");
  checkAbort(options.signal);
  const timeout = options.parseTimeoutMs ?? 3e4;
  if (!Number.isFinite(timeout) || timeout < 1 || timeout > 12e4)
    throw new RangeError("Invalid parser timeout.");
  const wasmUrl = options.wasmUrl ? new URL(String(options.wasmUrl), globalThis.location.href).href : new URL("./rtf_parser_bg.wasm", import.meta.url).href;
  const worker = options.workerUrl ? new Worker(options.workerUrl, { type: "module" }) : new Worker(new URL("./parser.worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, model) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", abort);
      worker.terminate();
      if (error) reject(error);
      else resolve(model);
    };
    const abort = () => finish(abortError());
    const timer = setTimeout(
      () => finish(new Error("RTF parsing exceeded its time limit.")),
      timeout
    );
    worker.onmessage = ({ data }) => {
      try {
        if (!data || typeof data !== "object" || typeof data.ok !== "boolean")
          throw new Error("Invalid parser Worker response.");
        if (!data.ok) {
          finish(new Error(data.message));
          return;
        }
        if (!data.model || data.model.schemaVersion !== 2 || !Array.isArray(data.model.blocks) || !Array.isArray(data.model.images))
          throw new Error("Unsupported RTF model schema.");
        finish(void 0, data.model);
      } catch (error) {
        finish(error);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      finish(new Error(event.message || "Parser Worker failed."));
    };
    worker.onmessageerror = () => finish(new Error("Invalid parser Worker response."));
    options.signal?.addEventListener("abort", abort, { once: true });
    if (options.signal?.aborted) {
      abort();
      return;
    }
    try {
      worker.postMessage({ bytes, wasmUrl }, [bytes]);
    } catch (error) {
      finish(error);
    }
  });
}

// third-party/office-open-xml-viewer/upstream/packages/core/src/image/tiff-contract.ts
function isTiff(bytes) {
  if (bytes.length < 4) return false;
  const little = bytes[0] === 73 && bytes[1] === 73;
  const big = bytes[0] === 77 && bytes[1] === 77;
  if (!little && !big) return false;
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(2, little) === 42;
}
function sniffTiffDimensions(bytes) {
  if (!isTiff(bytes) || bytes.length < 8) return null;
  const little = bytes[0] === 73;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const contains = (offset, length) => Number.isSafeInteger(offset) && offset >= 0 && length >= 0 && offset <= view.byteLength - length;
  const ifdOffset = view.getUint32(4, little);
  if (!contains(ifdOffset, 2)) return null;
  const count = view.getUint16(ifdOffset, little);
  if (!contains(ifdOffset + 2, count * 12 + 4)) return null;
  let width;
  let height;
  for (let index = 0; index < count; index++) {
    const offset = ifdOffset + 2 + index * 12;
    const tag = view.getUint16(offset, little);
    if (tag !== 256 && tag !== 257) continue;
    const type = view.getUint16(offset + 2, little);
    const valueCount = view.getUint32(offset + 4, little);
    if (valueCount !== 1 || type !== 1 && type !== 3 && type !== 4) return null;
    const value = type === 1 ? view.getUint8(offset + 8) : type === 3 ? view.getUint16(offset + 8, little) : view.getUint32(offset + 8, little);
    if (tag === 256) width = value;
    else height = value;
  }
  return width === void 0 || height === void 0 ? null : { width, height };
}

// third-party/office-open-xml-viewer/upstream/packages/core/src/image/raster-dimensions.ts
function beU16(b, o) {
  return b[o] << 8 | b[o + 1];
}
function beU32(b, o) {
  return (b[o] << 24 | b[o + 1] << 16 | b[o + 2] << 8 | b[o + 3]) >>> 0;
}
function leU16(b, o) {
  return b[o] | b[o + 1] << 8;
}
function leI32(b, o) {
  return b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24 | 0;
}
function sniffRasterDimensions(head) {
  const n = head.length;
  if (n >= 24 && head[0] === 137 && head[1] === 80 && // P
  head[2] === 78 && // N
  head[3] === 71 && // G
  head[4] === 13 && head[5] === 10 && head[6] === 26 && head[7] === 10) {
    if (head[12] === 73 && head[13] === 72 && head[14] === 68 && head[15] === 82) {
      return { width: beU32(head, 16), height: beU32(head, 20) };
    }
    return null;
  }
  if (n >= 10 && head[0] === 71 && // G
  head[1] === 73 && // I
  head[2] === 70 && // F
  head[3] === 56 && // 8
  (head[4] === 55 || head[4] === 57) && // 7 | 9
  head[5] === 97) {
    return { width: leU16(head, 6), height: leU16(head, 8) };
  }
  if (n >= 26 && head[0] === 66 && head[1] === 77) {
    const dibSize = beU32Le(head, 14);
    if (dibSize === 12) {
      return { width: leU16(head, 18), height: leU16(head, 20) };
    }
    return { width: Math.abs(leI32(head, 18)), height: Math.abs(leI32(head, 22)) };
  }
  if (n >= 16 && head[0] === 82 && // R
  head[1] === 73 && // I
  head[2] === 70 && // F
  head[3] === 70 && // F
  head[8] === 87 && // W
  head[9] === 69 && // E
  head[10] === 66 && // B
  head[11] === 80) {
    return sniffWebp(head);
  }
  if (n >= 4 && head[0] === 255 && head[1] === 216) {
    return sniffJpegSof(head);
  }
  if (n >= 4 && (head[0] === 73 && head[1] === 73 || head[0] === 77 && head[1] === 77)) {
    return sniffTiffDimensions(head);
  }
  return null;
}
function beU32Le(b, o) {
  return (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
}
function sniffWebp(b) {
  const n = b.length;
  const c0 = b[12];
  const c1 = b[13];
  const c2 = b[14];
  const c3 = b[15];
  if (c0 === 86 && c1 === 80 && c2 === 56 && c3 === 32) {
    if (n < 30) return null;
    const width = leU16(b, 26) & 16383;
    const height = leU16(b, 28) & 16383;
    return { width, height };
  }
  if (c0 === 86 && c1 === 80 && c2 === 56 && c3 === 76) {
    if (n < 25) return null;
    if (b[20] !== 47) return null;
    const bits = beU32Le(b, 21);
    const width = (bits & 16383) + 1;
    const height = (bits >>> 14 & 16383) + 1;
    return { width, height };
  }
  if (c0 === 86 && c1 === 80 && c2 === 56 && c3 === 88) {
    if (n < 30) return null;
    const width = (b[24] | b[25] << 8 | b[26] << 16) + 1;
    const height = (b[27] | b[28] << 8 | b[29] << 16) + 1;
    return { width, height };
  }
  return null;
}
function isJpegExifPayload(payload) {
  return payload.length >= 6 && payload[0] === 69 && payload[1] === 120 && payload[2] === 105 && payload[3] === 102 && payload[4] === 0 && payload[5] === 0;
}
function sniffJpegExifOrientation(payload) {
  if (payload.length < 14 || !isJpegExifPayload(payload)) return null;
  const tiffOffset = 6;
  const little = payload[tiffOffset] === 73 && payload[tiffOffset + 1] === 73;
  const big = payload[tiffOffset] === 77 && payload[tiffOffset + 1] === 77;
  if (!little && !big) return null;
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  if (view.getUint16(tiffOffset + 2, little) !== 42) return null;
  const ifdRelativeOffset = view.getUint32(tiffOffset + 4, little);
  const ifdOffset = tiffOffset + ifdRelativeOffset;
  if (ifdRelativeOffset < 8 || ifdOffset + 2 > payload.length) return null;
  const entryCount = view.getUint16(ifdOffset, little);
  const entriesOffset = ifdOffset + 2;
  const readableEntryCount = Math.min(
    entryCount,
    Math.floor((payload.length - entriesOffset) / 12)
  );
  for (let index = 0; index < readableEntryCount; index++) {
    const entryOffset = entriesOffset + index * 12;
    if (view.getUint16(entryOffset, little) !== 274) continue;
    if (view.getUint16(entryOffset + 2, little) !== 3) continue;
    if (view.getUint32(entryOffset + 4, little) !== 1) continue;
    const orientation = view.getUint16(entryOffset + 8, little);
    if (orientation >= 1 && orientation <= 8) return orientation;
  }
  return null;
}
function orientJpegDimensions(dimensions, orientation) {
  return orientation !== null && orientation >= 5 && orientation <= 8 ? { width: dimensions.height, height: dimensions.width } : dimensions;
}
function sniffJpegSof(b) {
  const n = b.length;
  let i = 2;
  let orientation = null;
  let sawExif = false;
  let dimensions = null;
  while (i + 1 < n) {
    if (b[i] !== 255) {
      i += 1;
      continue;
    }
    const marker = b[i + 1];
    if (marker === 255) {
      i += 1;
      continue;
    }
    if (marker === 216 || marker === 1 || marker >= 208 && marker <= 215) {
      i += 2;
      continue;
    }
    if (marker === 217 || marker === 218) {
      return dimensions ? orientJpegDimensions(dimensions, orientation) : null;
    }
    if (i + 3 >= n) return null;
    const segLen = beU16(b, i + 2);
    const isSof = marker >= 192 && marker <= 207 && marker !== 196 && marker !== 200 && marker !== 204;
    if (isSof) {
      if (segLen < 7 || i + 8 >= n) return null;
      const height = beU16(b, i + 5);
      const width = beU16(b, i + 7);
      dimensions ??= { width, height };
    }
    if (segLen < 2) return null;
    const segmentEnd = i + 2 + segLen;
    if (segmentEnd > n) {
      return dimensions ? orientJpegDimensions(dimensions, orientation) : null;
    }
    if (marker === 225 && !sawExif) {
      const payload = b.subarray(i + 4, segmentEnd);
      if (isJpegExifPayload(payload)) {
        sawExif = true;
        orientation = sniffJpegExifOrientation(payload);
      }
    }
    i = segmentEnd;
  }
  return dimensions ? orientJpegDimensions(dimensions, orientation) : null;
}

// packages/rtf-viewer/src/vendor/raster-dimensions.ts
function sniffRasterDimensions2(bytes) {
  const isPng = bytes.length >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10;
  const isJpeg = bytes.length >= 2 && bytes[0] === 255 && bytes[1] === 216;
  if (!isPng && !isJpeg) return null;
  const dimensions = sniffRasterDimensions(bytes);
  return dimensions === null ? null : { width: dimensions.width, height: dimensions.height };
}

// packages/rtf-viewer/src/resources.ts
var METRIC_REFERENCE_SIZE = 1e3;
var GENERIC_FONT_FAMILIES = /* @__PURE__ */ new Set(["serif", "sans-serif", "monospace", "system-ui"]);
var sanitizeFontFamily = (name) => name.replace(/[\r\n\x00-\x1f]/g, "").slice(0, 200);
var fontFamilyKey = (name) => sanitizeFontFamily(name).toLowerCase();
var BrowserResources = class {
  constructor(model, options) {
    this.model = model;
    this.options = options;
    const context = this.canvas.getContext("2d");
    if (!context) throw new Error("Canvas 2D is unavailable.");
    this.context = context;
    this.context.textBaseline = "alphabetic";
    this.context.fontKerning = "normal";
    this.context.direction = "ltr";
    this.names = new Map(
      model.fonts.map((font) => {
        const mapped = options.fonts && Object.hasOwn(options.fonts, font.name) ? options.fonts[font.name] : void 0;
        return [font.id, typeof mapped === "string" ? mapped : font.name];
      })
    );
    this.lineBoxes = new Map(
      model.fonts.flatMap((font) => {
        const declared = options.lineHeights && Object.hasOwn(options.lineHeights, font.name) ? options.lineHeights[font.name] : void 0;
        return typeof declared === "number" && Number.isFinite(declared) && declared > 0 ? [[font.id, declared]] : [];
      })
    );
    for (const block of model.blocks) {
      if (block.kind !== "paragraph") continue;
      this.rememberFontFamily(block.markStyle);
      for (const run of block.runs) {
        if (run.kind === "text" && !run.style.hidden && run.text.length > 0)
          this.rememberFontFamily(run.style);
      }
    }
    document.fonts.addEventListener("loadingdone", this.fontListener);
  }
  model;
  options;
  diagnostics = [];
  images = /* @__PURE__ */ new Map();
  sizes = /* @__PURE__ */ new Map();
  metrics = /* @__PURE__ */ new Map();
  names;
  /** Declared line box per em, by font id, from the caller's `lineHeights`. */
  lineBoxes;
  faceMetrics = /* @__PURE__ */ new Map();
  canvas = new OffscreenCanvas(1, 1);
  context;
  usedFontFamilies = /* @__PURE__ */ new Set();
  preparedFontFaces = /* @__PURE__ */ new WeakSet();
  closed = false;
  fontEpoch = 0;
  fontListener = (event) => {
    const faces = "fontfaces" in event ? event.fontfaces : [];
    if (faces.length > 0 && faces.some((face) => !this.preparedFontFaces.has(face) && this.fontFaceMayAffectLayout(face))) {
      this.fontEpoch++;
    }
  };
  family(style) {
    return this.names.get(style.fontId) || this.options.fallbackFont || "serif";
  }
  rememberFontFamily(style) {
    this.usedFontFamilies.add(fontFamilyKey(this.family(style)));
    if (this.options.fallbackFont)
      this.usedFontFamilies.add(fontFamilyKey(this.options.fallbackFont));
    this.usedFontFamilies.add("serif");
  }
  fontFaceMayAffectLayout(face) {
    let family = face?.family;
    if (typeof family !== "string" || family.length === 0) return true;
    if (family.includes("\\")) return true;
    const openingQuote = family[0] === '"' || family[0] === "'" ? family[0] : void 0;
    const closingQuote = family.at(-1) === '"' || family.at(-1) === "'" ? family.at(-1) : void 0;
    if (openingQuote || closingQuote) {
      if (!openingQuote || openingQuote !== closingQuote) return true;
      family = family.slice(1, -1);
    }
    if (/["']/.test(family)) return true;
    family = fontFamilyKey(family);
    return family.length === 0 || this.usedFontFamilies.has(family);
  }
  font(style) {
    if (!Number.isFinite(style.fontSize) || style.fontSize <= 0 || style.fontSize > 2048 || !Number.isFinite(style.baseline) || Math.abs(style.baseline) > 2048)
      throw new RangeError("Text size or baseline exceeds the supported physical range.");
    const family = this.family(style);
    const quoted = (name) => GENERIC_FONT_FAMILIES.has(name) ? name : JSON.stringify(sanitizeFontFamily(name));
    const fallback = this.options.fallbackFont ? `${quoted(this.options.fallbackFont)}, ` : "";
    return `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${style.fontSize}px ${quoted(family)}, ${fallback}serif`;
  }
  /**
   * Ascent and descent per em for one face, measured once at a large size and scaled.
   * A browser rounds font bounding box metrics to whole pixels, so measuring at the size the
   * document asks for makes the line box depend on that size: Liberation Serif reports 11.00 pt
   * at 10 pt where the face is 11.07. Measuring large removes the rounding without asking the
   * browser for anything it computes differently from its peers.
   */
  faceEm(style) {
    const face = this.font({ ...style, fontSize: METRIC_REFERENCE_SIZE, baseline: 0 });
    const key = `${style.fontId}\0${face}`;
    const known = this.faceMetrics.get(key);
    if (known) return known;
    this.context.font = face;
    const metrics = this.context.measureText("Mg");
    const em = {
      ascent: (metrics.fontBoundingBoxAscent ?? Math.max(metrics.actualBoundingBoxAscent, METRIC_REFERENCE_SIZE * 0.8)) / METRIC_REFERENCE_SIZE,
      descent: (metrics.fontBoundingBoxDescent ?? Math.max(metrics.actualBoundingBoxDescent, METRIC_REFERENCE_SIZE * 0.2)) / METRIC_REFERENCE_SIZE
    };
    const declared = this.lineBoxes.get(style.fontId);
    if (declared !== void 0) {
      const natural = em.ascent + em.descent;
      const scale = natural > 0 ? declared / natural : 0;
      em.ascent *= scale;
      em.descent *= scale;
    }
    if (!Number.isFinite(em.ascent) || !Number.isFinite(em.descent))
      throw new Error("Invalid font metrics.");
    if (this.faceMetrics.size < 1024) this.faceMetrics.set(key, em);
    return em;
  }
  measure(text, style) {
    if (this.closed) throw new Error("Document resources were destroyed.");
    const font = this.font(style);
    const key = `${font}\0${text}`;
    const known = this.metrics.get(key);
    if (known) return known;
    this.context.font = font;
    const metrics = this.context.measureText(text);
    const em = this.faceEm(style);
    const measured2 = {
      width: metrics.width,
      ascent: em.ascent * style.fontSize,
      descent: em.descent * style.fontSize
    };
    if (![measured2.width, measured2.ascent, measured2.descent].every(Number.isFinite))
      throw new Error("Invalid font metrics.");
    if (this.metrics.size < 2e4 && text.length < 1024) this.metrics.set(key, measured2);
    return measured2;
  }
  imageSize(id) {
    return this.sizes.get(id) ?? { width: 72, height: 54 };
  }
  async prepareFonts(signal) {
    const fonts = /* @__PURE__ */ new Map();
    for (const block of this.model.blocks) {
      if (block.kind !== "paragraph") continue;
      fonts.set(this.font(block.markStyle), "Mg");
      for (const run of block.runs) {
        if (run.kind !== "text" || run.style.hidden || run.text.length === 0) continue;
        const font = this.font(run.style);
        const sample = (fonts.get(font) ?? "") + run.text.slice(0, 128);
        fonts.set(font, sample.slice(0, 512));
      }
    }
    const faces = await abortable(
      Promise.all(Array.from(fonts, ([font, sample]) => document.fonts.load(font, sample))),
      signal
    );
    for (const batch of faces) for (const face of batch) this.preparedFontFaces.add(face);
    await abortable(document.fonts.ready, signal);
    checkAbort(signal);
    this.metrics.clear();
  }
  async prepare(signal) {
    await this.prepareFonts(signal);
    let pixels = 0;
    for (const resource of this.model.images) {
      checkAbort(signal);
      if (this.closed) throw new Error("Document resources were destroyed.");
      const fallbackSize = { width: resource.width ?? 72, height: resource.height ?? 54 };
      if (![fallbackSize.width, fallbackSize.height].every(
        (v) => Number.isFinite(v) && v > 0 && v <= 14400
      ))
        throw new RangeError("Invalid image display dimensions.");
      this.sizes.set(resource.id, fallbackSize);
      if (resource.raster) {
        const { width: width2, height: height2, data } = resource.raster;
        if (!Number.isInteger(width2) || !Number.isInteger(height2) || width2 <= 0 || height2 <= 0 || width2 > 32767 || height2 > 32767 || data.length !== width2 * height2 * 4 || width2 * height2 + pixels > 32e6) {
          throw new RangeError(
            `Image ${resource.id} has an invalid embedded bitmap or exceeds the decoded image budget.`
          );
        }
        pixels += width2 * height2;
        const source = new ImageData(new Uint8ClampedArray(data), width2, height2);
        let embedded;
        try {
          embedded = await abortable(createImageBitmap(source), signal, (late) => late.close());
        } catch (error) {
          checkAbort(signal);
          this.diagnostics.push({
            code: "image-decode-failed",
            message: `Image ${resource.id} could not be decoded: ${String(error)}`,
            offset: 0
          });
          continue;
        }
        if (this.closed || signal?.aborted) {
          embedded.close();
          checkAbort(signal);
          throw new Error("Document resources were destroyed.");
        }
        this.images.set(resource.id, embedded);
        continue;
      }
      if (resource.format !== "png" && resource.format !== "jpeg") {
        this.diagnostics.push({
          code: "unsupported-image-format",
          message: `Image ${resource.id}: ${resource.format} needs an optional decoder. A placeholder is retained.`,
          offset: 0
        });
        continue;
      }
      const bytes = new Uint8Array(resource.data);
      const dims = sniffRasterDimensions2(bytes);
      if (!dims || dims.width <= 0 || dims.height <= 0 || dims.width > 32767 || dims.height > 32767 || dims.width * dims.height + pixels > 32e6) {
        throw new RangeError(
          `Image ${resource.id} is invalid or exceeds the decoded image budget.`
        );
      }
      const signatureMatches = resource.format === "png" ? bytes[0] === 137 && bytes[1] === 80 : bytes[0] === 255 && bytes[1] === 216;
      if (!signatureMatches)
        throw new Error(`Image ${resource.id} does not match its RTF picture format.`);
      pixels += dims.width * dims.height;
      let bitmap;
      try {
        bitmap = await abortable(
          createImageBitmap(new Blob([bytes], { type: `image/${resource.format}` })),
          signal,
          (late) => late.close()
        );
      } catch (error) {
        checkAbort(signal);
        this.diagnostics.push({
          code: "image-decode-failed",
          message: `Image ${resource.id} could not be decoded: ${String(error)}`,
          offset: 0
        });
        continue;
      }
      if (this.closed || signal?.aborted) {
        bitmap.close();
        checkAbort(signal);
        throw new Error("Document resources were destroyed.");
      }
      if (bitmap.width * bitmap.height > dims.width * dims.height) {
        bitmap.close();
        throw new RangeError("Decoded image dimensions exceed admitted dimensions.");
      }
      this.images.set(resource.id, bitmap);
      const width = resource.width ?? bitmap.width * 72 / 96;
      const height = resource.height ?? bitmap.height * 72 / 96;
      if (![width, height].every((v) => Number.isFinite(v) && v > 0 && v <= 14400))
        throw new RangeError("Invalid image display dimensions.");
      this.sizes.set(resource.id, { width, height });
    }
    if (!this.options.fonts)
      this.diagnostics.push({
        code: "system-font-environment",
        message: "Font availability and fallback depend on this browser. Supply prepared fonts and a font mapping for reproducible pagination.",
        offset: 0
      });
  }
  destroy() {
    if (this.closed) return;
    this.closed = true;
    document.fonts.removeEventListener("loadingdone", this.fontListener);
    for (const bitmap of this.images.values()) bitmap.close();
    this.images.clear();
    this.metrics.clear();
    this.sizes.clear();
    this.canvas.width = this.canvas.height = 1;
  }
};

// packages/rtf-viewer/src/document.ts
var activeCanvases = /* @__PURE__ */ new WeakSet();
var RtfDocument = class _RtfDocument {
  constructor(model, resources, layout) {
    this.model = model;
    this.resources = resources;
    this.layout = layout;
    this.fontEpoch = resources.fontEpoch;
  }
  model;
  resources;
  layout;
  closed = false;
  fontEpoch;
  updating = false;
  revision = 1;
  lifetime = new AbortController();
  static async load(input, options = {}) {
    const model = await parseInput(input, options);
    checkAbort(options.signal);
    const resources = new BrowserResources(model, options);
    try {
      await resources.prepare(options.signal);
      const epoch = resources.fontEpoch;
      const layout = await layoutDocument(model, resources, { signal: options.signal });
      if (resources.fontEpoch !== epoch)
        throw new Error("Fonts changed during layout. Retry after fonts settle.");
      checkAbort(options.signal);
      return new _RtfDocument(freezeDeep(model), resources, freezeDeep(layout));
    } catch (error) {
      resources.destroy();
      throw error;
    }
  }
  get pageCount() {
    return this.layout.pages.length;
  }
  get layoutRevision() {
    return this.revision;
  }
  get needsRelayout() {
    return this.fontEpoch !== this.resources.fontEpoch;
  }
  get destroyed() {
    return this.closed;
  }
  get diagnostics() {
    return freezeDeep([
      ...this.model.diagnostics,
      ...this.resources.diagnostics,
      ...this.layout.diagnostics
    ]);
  }
  getPageSize(index) {
    const page = this.getPageLayout(index);
    return { width: page.width, height: page.height };
  }
  getPageLayout(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.pageCount)
      throw new RangeError("Page index is out of range (zero-based).");
    return this.layout.pages[index];
  }
  ensureReady(revision = this.revision) {
    if (this.closed) throw new Error("The RTF document has been destroyed.");
    if (this.needsRelayout)
      throw new Error("Fonts changed. Call document.relayout() before rendering.");
    if (this.updating) throw new Error("Document layout is being refreshed.");
    if (revision !== this.revision)
      throw new Error("Document layout changed during rendering. Retry with the current layout.");
  }
  signal(signal) {
    return signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal;
  }
  async relayout(options = {}) {
    if (this.closed) throw new Error("The RTF document has been destroyed.");
    if (this.updating) throw new Error("Document layout is already being refreshed.");
    this.updating = true;
    const signal = this.signal(options.signal);
    try {
      await this.resources.prepareFonts(signal);
      const epoch = this.resources.fontEpoch;
      const layout = await layoutDocument(this.model, this.resources, { signal });
      if (this.resources.fontEpoch !== epoch)
        throw new Error("Fonts changed during layout. Retry after fonts settle.");
      checkAbort(signal);
      this.layout = freezeDeep(layout);
      this.fontEpoch = epoch;
      this.revision++;
    } finally {
      this.updating = false;
    }
  }
  async renderPage(canvas, index, options = {}) {
    this.ensureReady();
    const revision = this.revision;
    const page = this.getPageLayout(index);
    if (activeCanvases.has(canvas)) throw new Error("A render is already active on this canvas.");
    const signal = this.signal(options.signal);
    checkAbort(signal);
    activeCanvases.add(canvas);
    try {
      await paintPage(canvas, page, this.resources.images, { ...options, signal });
      this.ensureReady(revision);
    } finally {
      activeCanvases.delete(canvas);
    }
  }
  async renderPageToBitmap(index, options = {}) {
    this.ensureReady();
    const revision = this.revision;
    const size = pixelSize(this.getPageLayout(index), options);
    const canvas = new OffscreenCanvas(size.width, size.height);
    const signal = this.signal(options.signal);
    try {
      await this.renderPage(canvas, index, { ...options, signal });
      const bitmap = await abortable(createImageBitmap(canvas), signal, (late) => late.close());
      try {
        checkAbort(signal);
        this.ensureReady(revision);
      } catch (error) {
        bitmap.close();
        throw error;
      }
      return bitmap;
    } finally {
      canvas.width = canvas.height = 1;
    }
  }
  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.lifetime.abort();
    this.resources.destroy();
  }
};

export {
  abortError,
  checkAbort,
  layoutDocument,
  pixelSize,
  RtfDocument
};
//# sourceMappingURL=shared-6NCHZLKA.js.map
