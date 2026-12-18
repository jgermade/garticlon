import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type DrawOperation,
  type DrawPoint,
} from '../shared/types.ts';

function hexToRgba(hex: string): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255, 255];
}

export function clearCanvasSurface(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  ctx.restore();
}

export function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: DrawPoint[],
  color: string,
  size: number
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

export function floodFillSurface(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  hexColor: string
): void {
  const x0 = Math.floor(startX);
  const y0 = Math.floor(startY);
  if (x0 < 0 || x0 >= CANVAS_WIDTH || y0 < 0 || y0 >= CANVAS_HEIGHT) return;

  const imgData = ctx.getImageData(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  const data = imgData.data;
  const startIdx = (y0 * CANVAS_WIDTH + x0) * 4;

  const targetR = data[startIdx];
  const targetG = data[startIdx + 1];
  const targetB = data[startIdx + 2];

  const [fillR, fillG, fillB, fillA] = hexToRgba(hexColor);
  if (
    Math.abs(targetR - fillR) <= 4 &&
    Math.abs(targetG - fillG) <= 4 &&
    Math.abs(targetB - fillB) <= 4
  ) {
    return;
  }

  const tolerance = 34;
  const visited = new Uint8Array(CANVAS_WIDTH * CANVAS_HEIGHT);

  const matches = (pixelPos: number): boolean => {
    const idx = pixelPos * 4;
    return (
      Math.abs(data[idx] - targetR) <= tolerance &&
      Math.abs(data[idx + 1] - targetG) <= tolerance &&
      Math.abs(data[idx + 2] - targetB) <= tolerance
    );
  };

  const stack: number[] = [x0, y0];

  while (stack.length > 0) {
    const y = stack.pop()!;
    let x = stack.pop()!;

    let rowOffset = y * CANVAS_WIDTH;
    while (x >= 0 && !visited[rowOffset + x] && matches(rowOffset + x)) {
      x--;
    }
    x++;

    let spanAbove = false;
    let spanBelow = false;

    while (x < CANVAS_WIDTH && !visited[rowOffset + x] && matches(rowOffset + x)) {
      const pos = rowOffset + x;
      visited[pos] = 1;
      const idx = pos * 4;
      data[idx] = fillR;
      data[idx + 1] = fillG;
      data[idx + 2] = fillB;
      data[idx + 3] = fillA;

      if (y > 0) {
        const upPos = pos - CANVAS_WIDTH;
        const upMatch = !visited[upPos] && matches(upPos);
        if (!spanAbove && upMatch) {
          stack.push(x, y - 1);
          spanAbove = true;
        } else if (spanAbove && !upMatch) {
          spanAbove = false;
        }
      }

      if (y < CANVAS_HEIGHT - 1) {
        const downPos = pos + CANVAS_WIDTH;
        const downMatch = !visited[downPos] && matches(downPos);
        if (!spanBelow && downMatch) {
          stack.push(x, y + 1);
          spanBelow = true;
        } else if (spanBelow && !downMatch) {
          spanBelow = false;
        }
      }

      x++;
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

export function renderDrawOperation(
  ctx: CanvasRenderingContext2D,
  op: DrawOperation
): void {
  if (op.points.length === 0) return;

  switch (op.tool) {
    case 'brush':
      drawSmoothStroke(ctx, op.points, op.color, op.size);
      break;
    case 'eraser':
      drawSmoothStroke(ctx, op.points, '#FFFFFF', op.size);
      break;
    case 'fill':
      floodFillSurface(ctx, op.points[0].x, op.points[0].y, op.color);
      break;
    case 'line': {
      const start = op.points[0];
      const end = op.points[op.points.length - 1];
      ctx.save();
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.size;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(start.x, start.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      ctx.restore();
      break;
    }
    case 'rect': {
      const start = op.points[0];
      const end = op.points[op.points.length - 1];
      ctx.save();
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.size;
      ctx.lineJoin = 'round';
      ctx.strokeRect(start.x, start.y, end.x - start.x, end.y - start.y);
      ctx.restore();
      break;
    }
    case 'circle': {
      const start = op.points[0];
      const end = op.points[op.points.length - 1];
      const cx = (start.x + end.x) / 2;
      const cy = (start.y + end.y) / 2;
      const rx = Math.abs(end.x - start.x) / 2;
      const ry = Math.abs(end.y - start.y) / 2;
      ctx.save();
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.size;
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }
  }
}

export function replayOperations(
  ctx: CanvasRenderingContext2D,
  ops: DrawOperation[]
): void {
  clearCanvasSurface(ctx);
  for (const op of ops) {
    renderDrawOperation(ctx, op);
  }
}
