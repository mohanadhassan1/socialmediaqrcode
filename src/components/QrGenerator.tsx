"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";

type DotStyle = "square" | "rounded" | "dots" | "diamond" | "inset";
type EyeStyle = "square" | "rounded" | "circle";
type LogoMode = "none" | "default" | "custom";
type GradientDir = "none" | "horizontal" | "vertical" | "diagonal";

const DOT_STYLES: { value: DotStyle; label: string }[] = [
  { value: "square", label: "Square" },
  { value: "rounded", label: "Rounded" },
  { value: "dots", label: "Dots" },
  { value: "diamond", label: "Diamond" },
  { value: "inset", label: "Inset" },
];

const EYE_STYLES: { value: EyeStyle; label: string }[] = [
  { value: "square", label: "Square" },
  { value: "rounded", label: "Rounded" },
  { value: "circle", label: "Circle" },
];

const GRADIENTS: { value: GradientDir; label: string }[] = [
  { value: "none", label: "Solid" },
  { value: "horizontal", label: "Horizontal" },
  { value: "vertical", label: "Vertical" },
  { value: "diagonal", label: "Diagonal" },
];

const PRESETS = [
  { name: "Classic", fg: "#000000", fg2: "#000000", bg: "#FFFFFF", grad: "none" as GradientDir },
  { name: "Ocean", fg: "#0ea5e9", fg2: "#1e3a8a", bg: "#FFFFFF", grad: "diagonal" as GradientDir },
  { name: "Sunset", fg: "#f97316", fg2: "#db2777", bg: "#FFFFFF", grad: "diagonal" as GradientDir },
  { name: "Forest", fg: "#16a34a", fg2: "#14532d", bg: "#F0FDF4", grad: "vertical" as GradientDir },
  { name: "Night", fg: "#a78bfa", fg2: "#38bdf8", bg: "#0f172a", grad: "horizontal" as GradientDir },
];

function isValidHttpUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

interface RenderOptions {
  text: string;
  size: number;
  margin: number;
  dotStyle: DotStyle;
  eyeStyle: EyeStyle;
  fg: string;
  fg2: string;
  gradient: GradientDir;
  eyeColor: string | null;
  bg: string;
  logoSrc: string | null;
  logoRatio: number;
}

async function renderQr(canvas: HTMLCanvasElement, o: RenderOptions) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const qr = QRCode.create(o.text, {
    errorCorrectionLevel: o.logoSrc ? "H" : "M",
  });
  const n = qr.modules.size;
  const total = n + o.margin * 2;
  const cell = o.size / total;

  canvas.width = o.size;
  canvas.height = o.size;

  ctx.fillStyle = o.bg;
  ctx.fillRect(0, 0, o.size, o.size);

  const makeFill = (): string | CanvasGradient => {
    if (o.gradient === "none") return o.fg;
    const s = o.size;
    const g =
      o.gradient === "horizontal"
        ? ctx.createLinearGradient(0, 0, s, 0)
        : o.gradient === "vertical"
          ? ctx.createLinearGradient(0, 0, 0, s)
          : ctx.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, o.fg);
    g.addColorStop(1, o.fg2);
    return g;
  };
  const dotFill = makeFill();
  const eyeFill = o.eyeColor ?? dotFill;

  const isEye = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);

  // Data modules
  ctx.fillStyle = dotFill;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (isEye(r, c) || !qr.modules.get(r, c)) continue;
      const x = (c + o.margin) * cell;
      const y = (r + o.margin) * cell;
      // slight overlap avoids hairline gaps for connected styles
      const pad = 0.4;
      ctx.beginPath();
      switch (o.dotStyle) {
        case "square":
          ctx.rect(x - pad / 2, y - pad / 2, cell + pad, cell + pad);
          break;
        case "rounded":
          roundRectPath(ctx, x, y, cell, cell, cell * 0.35);
          break;
        case "dots":
          ctx.arc(x + cell / 2, y + cell / 2, cell * 0.42, 0, Math.PI * 2);
          break;
        case "diamond":
          ctx.moveTo(x + cell / 2, y - cell * 0.05);
          ctx.lineTo(x + cell * 1.05, y + cell / 2);
          ctx.lineTo(x + cell / 2, y + cell * 1.05);
          ctx.lineTo(x - cell * 0.05, y + cell / 2);
          ctx.closePath();
          break;
        case "inset":
          roundRectPath(
            ctx,
            x + cell * 0.12,
            y + cell * 0.12,
            cell * 0.76,
            cell * 0.76,
            cell * 0.12,
          );
          break;
      }
      ctx.fill();
    }
  }

  // Finder patterns (eyes)
  const drawEye = (r0: number, c0: number) => {
    const x = (c0 + o.margin) * cell;
    const y = (r0 + o.margin) * cell;
    const outer = cell * 7;
    const mid = cell * 5;
    const inner = cell * 3;

    const shape = (px: number, py: number, s: number, kind: "outer" | "inner") => {
      if (o.eyeStyle === "circle") {
        ctx.moveTo(px + s, py + s / 2);
        ctx.arc(px + s / 2, py + s / 2, s / 2, 0, Math.PI * 2);
      } else if (o.eyeStyle === "rounded") {
        roundRectPath(ctx, px, py, s, s, s * (kind === "outer" ? 0.3 : 0.35));
      } else {
        ctx.rect(px, py, s, s);
      }
    };

    ctx.fillStyle = eyeFill;
    ctx.beginPath();
    shape(x, y, outer, "outer");
    shape(x + cell, y + cell, mid, "inner");
    ctx.fill("evenodd");

    ctx.beginPath();
    shape(x + cell * 2, y + cell * 2, inner, "inner");
    ctx.fill();
  };
  drawEye(0, 0);
  drawEye(0, n - 7);
  drawEye(n - 7, 0);

  // Optional logo
  if (o.logoSrc) {
    const logo = await loadImage(o.logoSrc);
    const box = o.size * o.logoRatio;
    const plate = box * 1.15;
    const cx = o.size / 2;

    ctx.beginPath();
    roundRectPath(ctx, cx - plate / 2, cx - plate / 2, plate, plate, plate * 0.2);
    ctx.fillStyle = o.bg;
    ctx.fill();

    const scale = Math.min(box / logo.width, box / logo.height);
    const w = logo.width * scale;
    const h = logo.height * scale;
    ctx.drawImage(logo, cx - w / 2, cx - h / 2, w, h);
  }
}

const inputCls =
  "mt-2 w-full rounded-xl border px-3 py-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-black/10";
const labelCls = "text-sm font-medium text-gray-900";

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="mt-2 flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium cursor-pointer ${
            value === opt.value ? "bg-white text-black shadow" : "text-gray-600"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      <div className="mt-2 flex items-center gap-2 rounded-xl border px-2 py-1.5">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <span className="text-xs uppercase text-gray-600">{value}</span>
      </div>
    </label>
  );
}

export default function QrGenerator() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [url, setUrl] = useState("https://www.example.com");
  const [size, setSize] = useState(900);
  const [margin, setMargin] = useState(2);

  // Logo (optional)
  const [logoMode, setLogoMode] = useState<LogoMode>("none");
  const [customLogoUrl, setCustomLogoUrl] = useState<string | null>(null);
  const [logoRatio, setLogoRatio] = useState(0.2);

  // Design
  const [dotStyle, setDotStyle] = useState<DotStyle>("square");
  const [eyeStyle, setEyeStyle] = useState<EyeStyle>("square");
  const [fg, setFg] = useState("#000000");
  const [fg2, setFg2] = useState("#000000");
  const [gradient, setGradient] = useState<GradientDir>("none");
  const [bg, setBg] = useState("#FFFFFF");
  const [customEye, setCustomEye] = useState(false);
  const [eyeColor, setEyeColor] = useState("#000000");

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (customLogoUrl) URL.revokeObjectURL(customLogoUrl);
    };
  }, [customLogoUrl]);

  const onLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    setCustomLogoUrl(URL.createObjectURL(file));
    setLogoMode("custom");
  };

  const logoSrc =
    logoMode === "default"
      ? "/logo.png"
      : logoMode === "custom"
        ? customLogoUrl
        : null;

  const targetUrl = url.trim();
  const canGenerate = useMemo(() => isValidHttpUrl(targetUrl), [targetUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!canGenerate) {
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let cancelled = false;
    renderQr(canvas, {
      text: targetUrl,
      size: Math.min(2000, Math.max(300, size || 900)),
      margin: Math.min(8, Math.max(0, margin)),
      dotStyle,
      eyeStyle,
      fg,
      fg2,
      gradient,
      eyeColor: customEye ? eyeColor : null,
      bg,
      logoSrc,
      logoRatio,
    })
      .then(() => {
        if (!cancelled) setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Failed to generate QR.");
      });

    return () => {
      cancelled = true;
    };
  }, [
    targetUrl, canGenerate, size, margin, dotStyle, eyeStyle, fg, fg2, gradient,
    customEye, eyeColor, bg, logoSrc, logoRatio,
  ]);

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setFg(p.fg);
    setFg2(p.fg2);
    setBg(p.bg);
    setGradient(p.grad);
  };

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "qr-code.png";
    a.click();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[440px_1fr]">
      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-900">QR Studio</h2>
        <p className="mt-1 text-sm text-gray-600">
          Enter a link, style your QR code, and optionally add a logo.
        </p>

        <div className="mt-5 space-y-5">
          <div>
            <label className={labelCls}>URL</label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className={inputCls}
              placeholder="https://www.example.com"
            />
          </div>

          {/* Logo */}
          <div>
            <span className={labelCls}>Logo (optional)</span>
            <Segmented<LogoMode>
              value={logoMode}
              onChange={setLogoMode}
              options={[
                { value: "none", label: "No logo" },
                { value: "default", label: "Default" },
                { value: "custom", label: "Upload" },
              ]}
            />
            {logoMode === "custom" && (
              <div className="mt-3">
                <input
                  type="file"
                  accept="image/*"
                  onChange={onLogoFile}
                  className="w-full text-sm text-gray-900 file:mr-3 file:cursor-pointer file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm file:font-medium"
                />
                <p className="mt-1 text-xs text-gray-500">
                  {customLogoUrl
                    ? "Logo loaded. Used only in your browser — never uploaded."
                    : "Choose an image to place in the center."}
                </p>
              </div>
            )}
            {logoSrc && (
              <div className="mt-3">
                <label className="text-xs font-medium text-gray-700">
                  Logo size
                </label>
                <input
                  type="range"
                  min={0.14}
                  max={0.26}
                  step={0.01}
                  value={logoRatio}
                  onChange={(e) => setLogoRatio(Number(e.target.value))}
                  className="w-full cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Design */}
          <div>
            <span className={labelCls}>Presets</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50"
                >
                  <span
                    className="h-4 w-4 rounded-full border"
                    style={{
                      background: `linear-gradient(135deg, ${p.fg}, ${p.fg2})`,
                      outline: `2px solid ${p.bg}`,
                    }}
                  />
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className={labelCls}>Dot style</span>
            <Segmented value={dotStyle} options={DOT_STYLES} onChange={setDotStyle} />
          </div>

          <div>
            <span className={labelCls}>Corner (eye) style</span>
            <Segmented value={eyeStyle} options={EYE_STYLES} onChange={setEyeStyle} />
          </div>

          <div>
            <span className={labelCls}>Color</span>
            <Segmented value={gradient} options={GRADIENTS} onChange={setGradient} />
            <div className="mt-3 grid grid-cols-2 gap-3">
              <ColorField label={gradient === "none" ? "Foreground" : "From"} value={fg} onChange={setFg} />
              {gradient !== "none" ? (
                <ColorField label="To" value={fg2} onChange={setFg2} />
              ) : (
                <ColorField label="Background" value={bg} onChange={setBg} />
              )}
              {gradient !== "none" && (
                <ColorField label="Background" value={bg} onChange={setBg} />
              )}
              <div className="flex items-end">
                <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm text-gray-900">
                  <input
                    type="checkbox"
                    checked={customEye}
                    onChange={(e) => setCustomEye(e.target.checked)}
                  />
                  Custom eye color
                </label>
              </div>
              {customEye && (
                <ColorField label="Eye color" value={eyeColor} onChange={setEyeColor} />
              )}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Keep strong contrast: dark pattern on a light background scans best.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Size (px)</label>
              <input
                type="number"
                min={300}
                max={2000}
                value={size}
                onChange={(e) => setSize(Number(e.target.value))}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Margin</label>
              <input
                type="number"
                min={0}
                max={8}
                value={margin}
                onChange={(e) => setMargin(Number(e.target.value))}
                className={inputCls}
              />
            </div>
          </div>

          {(!canGenerate || error) && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {!canGenerate ? "Please enter a valid http/https URL." : error}
            </div>
          )}

          <button
            type="button"
            onClick={downloadPng}
            disabled={!canGenerate}
            className="w-full rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
          >
            Download PNG
          </button>

          <div className="text-xs text-gray-500">
            Tip: For print, 900–1200px is great. Always test on iPhone + Android.
          </div>
        </div>
      </div>

      <div className="rounded-2xl border bg-white p-5 shadow-sm lg:sticky lg:top-6 lg:self-start">
        <h3 className="text-sm font-semibold text-gray-900">Preview</h3>
        <p className="mt-1 break-all text-xs text-gray-500">{targetUrl}</p>

        <div className="mt-6 flex justify-center">
          <canvas
            ref={canvasRef}
            className="rounded-xl border bg-white"
            style={{ maxWidth: "520px", width: "100%", height: "auto" }}
          />
        </div>
      </div>
    </div>
  );
}
