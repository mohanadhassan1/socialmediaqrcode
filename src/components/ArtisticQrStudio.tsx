"use client";

import { useEffect, useRef, useState } from "react";
import {
  type ArtisticOptions,
  type DotShape,
  type EyeShape,
  type ImageFit,
  loadImage,
  renderArtisticQr,
  suggestColors,
  verifyScannable,
} from "@/lib/artisticQr";
import { isValidHttpUrl } from "@/lib/qrcode";

type StyleId = "halftone" | "mosaic" | "overlay" | "logo";

type StylePreset = Pick<
  ArtisticOptions,
  | "imageFit"
  | "imageScale"
  | "washImage"
  | "drawLightDots"
  | "useImageColors"
  | "dotShape"
  | "dotSize"
>;

const STYLES: { id: StyleId; name: string; hint: string; preset: StylePreset }[] = [
  {
    id: "halftone",
    name: "Halftone",
    hint: "Full photo with fine dots",
    preset: {
      imageFit: "cover",
      imageScale: 1,
      washImage: false,
      drawLightDots: true,
      useImageColors: true,
      dotShape: "circle",
      dotSize: 0.42,
    },
  },
  {
    id: "mosaic",
    name: "Mosaic",
    hint: "Logo painted with modules",
    preset: {
      imageFit: "contain",
      imageScale: 1,
      washImage: true,
      drawLightDots: false,
      useImageColors: true,
      dotShape: "sparkle",
      dotSize: 0.9,
    },
  },
  {
    id: "overlay",
    name: "Overlay",
    hint: "Image under a crisp grid",
    preset: {
      imageFit: "contain",
      imageScale: 0.8,
      washImage: false,
      drawLightDots: true,
      useImageColors: false,
      dotShape: "square",
      dotSize: 0.5,
    },
  },
  {
    id: "logo",
    name: "Logo center",
    hint: "Logo floats in dot field",
    preset: {
      imageFit: "contain",
      imageScale: 0.62,
      washImage: false,
      drawLightDots: true,
      useImageColors: false,
      dotShape: "circle",
      dotSize: 0.38,
    },
  },
];

const DOT_SHAPES: { value: DotShape; label: string }[] = [
  { value: "circle", label: "Circle" },
  { value: "square", label: "Square" },
  { value: "rounded", label: "Rounded" },
  { value: "diamond", label: "Diamond" },
  { value: "sparkle", label: "Sparkle" },
];

const EYE_SHAPES: { value: EyeShape; label: string }[] = [
  { value: "rounded", label: "Rounded" },
  { value: "square", label: "Square" },
  { value: "circle", label: "Circle" },
  { value: "leaf", label: "Leaf" },
];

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
          className={`flex-1 rounded-lg px-2.5 py-1.5 text-sm font-medium cursor-pointer ${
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
      <span className="text-xs font-medium text-gray-700">{label}</span>
      <div className="mt-1 flex items-center gap-2 rounded-xl border px-2 py-1.5">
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

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => `${Math.round(v * 100)}%`,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="block">
      <div className="flex justify-between text-xs font-medium text-gray-700">
        <span>{label}</span>
        <span className="text-gray-500">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full cursor-pointer"
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-900">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

type ScanState = "idle" | "checking" | "ok" | "fail";

export default function ArtisticQrStudio() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [url, setUrl] = useState("https://www.example.com");
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<{ src: string; img: HTMLImageElement } | null>(null);
  const image = loaded && loaded.src === imageSrc ? loaded.img : null;
  const [dragOver, setDragOver] = useState(false);

  const [styleId, setStyleId] = useState<StyleId>("halftone");
  const [preset, setPreset] = useState<StylePreset>(STYLES[0].preset);
  const [contrast, setContrast] = useState(0.5);

  const [darkColor, setDarkColor] = useState("#111827");
  const [lightColor, setLightColor] = useState("#FFFFFF");
  const [background, setBackground] = useState("#FFFFFF");
  const [eyeShape, setEyeShape] = useState<EyeShape>("rounded");
  const [eyeOuterColor, setEyeOuterColor] = useState("#111827");
  const [eyeInnerColor, setEyeInnerColor] = useState("#111827");

  const [frameOn, setFrameOn] = useState(false);
  const [frameColor, setFrameColor] = useState("#111827");
  const [caption, setCaption] = useState("Scan me");

  const [size, setSize] = useState(1000);
  const [error, setError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanState>("checking");

  const targetUrl = url.trim();
  const canGenerate = isValidHttpUrl(targetUrl);
  const scan: ScanState = canGenerate ? scanResult : "idle";

  const update = <K extends keyof StylePreset>(key: K, value: StylePreset[K]) =>
    setPreset((p) => ({ ...p, [key]: value }));

  // Load the image whenever the source changes.
  useEffect(() => {
    if (!imageSrc) return;
    let cancelled = false;
    loadImage(imageSrc)
      .then((img) => {
        if (cancelled) return;
        setLoaded({ src: imageSrc, img });
        const { dark, accent } = suggestColors(img);
        setDarkColor(dark);
        setEyeOuterColor(dark);
        setEyeInnerColor(accent);
        setFrameColor(dark);
      })
      .catch(() => !cancelled && setError("Could not read that image."));
    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  // Revoke blob URLs we created.
  useEffect(() => {
    return () => {
      if (imageSrc?.startsWith("blob:")) URL.revokeObjectURL(imageSrc);
    };
  }, [imageSrc]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }
    setError(null);
    setImageSrc(URL.createObjectURL(file));
  };

  // Render (debounced so sliders stay smooth), then verify it scans.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!canGenerate) {
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        await renderArtisticQr(canvas, {
          text: targetUrl,
          size: Math.min(2000, Math.max(400, size || 1000)),
          margin: 2,
          image,
          ...preset,
          contrast,
          darkColor,
          lightColor,
          background,
          eyeShape,
          eyeOuterColor,
          eyeInnerColor,
          frame: { enabled: frameOn, color: frameColor, caption },
        });
        if (cancelled) return;
        setError(null);
        setScanResult(verifyScannable(canvas, targetUrl) ? "ok" : "fail");
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to generate QR.");
        setScanResult("fail");
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    targetUrl, canGenerate, size, image, preset, contrast, darkColor, lightColor,
    background, eyeShape, eyeOuterColor, eyeInnerColor, frameOn, frameColor, caption,
  ]);

  const downloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "artistic-qr.png";
    a.click();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[440px_1fr]">
      <div className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-900">Artistic QR</h2>
        <p className="mt-1 text-sm text-gray-600">
          Blend your logo or photo into the QR code itself.
        </p>

        <div className="mt-5 space-y-6">
          <div>
            <label className={labelCls}>URL</label>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className={inputCls}
              placeholder="https://www.example.com"
            />
          </div>

          {/* Image */}
          <div>
            <span className={labelCls}>Logo or image</span>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={`mt-2 flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed p-3 ${
                dragOver ? "border-black bg-gray-50" : "border-gray-200"
              }`}
            >
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-100">
                {imageSrc ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageSrc} alt="" className="h-full w-full object-contain" />
                ) : (
                  <span className="text-xl text-gray-400">+</span>
                )}
              </div>
              <div className="text-sm">
                <div className="font-medium text-gray-900">
                  {imageSrc ? "Change image" : "Upload or drop an image"}
                </div>
                <div className="text-xs text-gray-500">
                  PNG with transparent background works best. Stays in your browser.
                </div>
              </div>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <div className="mt-2 flex gap-3 text-xs">
              {imageSrc && (
                <button
                  type="button"
                  onClick={() => setImageSrc(null)}
                  className="cursor-pointer font-medium text-gray-500 underline"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          {/* Style presets */}
          <div>
            <span className={labelCls}>Style</span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setStyleId(s.id);
                    setPreset(s.preset);
                  }}
                  className={`cursor-pointer rounded-xl border p-3 text-left ${
                    styleId === s.id ? "border-black ring-1 ring-black" : "hover:bg-gray-50"
                  }`}
                >
                  <div className="text-sm font-semibold text-gray-900">{s.name}</div>
                  <div className="text-xs text-gray-500">{s.hint}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Image placement */}
          {image && (
            <div className="space-y-3">
              <span className={labelCls}>Image placement</span>
              <Segmented<ImageFit>
                value={preset.imageFit}
                onChange={(v) => update("imageFit", v)}
                options={[
                  { value: "cover", label: "Fill" },
                  { value: "contain", label: "Fit" },
                ]}
              />
              <Slider
                label="Image size"
                value={preset.imageScale}
                min={0.3}
                max={1}
                step={0.02}
                onChange={(v) => update("imageScale", v)}
              />
              <div className="space-y-2">
                <Toggle
                  label="Color dots from image"
                  checked={preset.useImageColors}
                  onChange={(v) => update("useImageColors", v)}
                />
                <Toggle
                  label="Soften image (mosaic look)"
                  checked={preset.washImage}
                  onChange={(v) => update("washImage", v)}
                />
                <Toggle
                  label="Show light dots"
                  checked={preset.drawLightDots}
                  onChange={(v) => update("drawLightDots", v)}
                />
              </div>
            </div>
          )}

          {/* Modules */}
          <div className="space-y-3">
            <div>
              <span className={labelCls}>Dot shape</span>
              <Segmented value={preset.dotShape} options={DOT_SHAPES} onChange={(v) => update("dotShape", v)} />
            </div>
            <Slider
              label="Dot size"
              value={preset.dotSize}
              min={0.3}
              max={1}
              step={0.02}
              onChange={(v) => update("dotSize", v)}
            />
            <Slider
              label="Scan safety (contrast)"
              value={contrast}
              min={0}
              max={1}
              step={0.05}
              onChange={setContrast}
            />
          </div>

          {/* Eyes */}
          <div>
            <span className={labelCls}>Corner eyes</span>
            <Segmented value={eyeShape} options={EYE_SHAPES} onChange={setEyeShape} />
            <div className="mt-3 grid grid-cols-2 gap-3">
              <ColorField label="Eye frame" value={eyeOuterColor} onChange={setEyeOuterColor} />
              <ColorField label="Eye center" value={eyeInnerColor} onChange={setEyeInnerColor} />
            </div>
          </div>

          {/* Colors */}
          <div>
            <span className={labelCls}>Colors</span>
            <div className="mt-2 grid grid-cols-3 gap-3">
              <ColorField label="Dark dots" value={darkColor} onChange={setDarkColor} />
              <ColorField label="Light dots" value={lightColor} onChange={setLightColor} />
              <ColorField label="Background" value={background} onChange={setBackground} />
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Colors are nudged automatically so dark stays dark and light stays light.
            </p>
          </div>

          {/* Frame */}
          <div className="space-y-3">
            <Toggle label='Add "scan me" frame' checked={frameOn} onChange={setFrameOn} />
            {frameOn && (
              <div className="grid grid-cols-[1fr_auto] gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-gray-700">Caption</span>
                  <input
                    value={caption}
                    maxLength={32}
                    onChange={(e) => setCaption(e.target.value)}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm text-gray-900 outline-none"
                  />
                </label>
                <ColorField label="Frame" value={frameColor} onChange={setFrameColor} />
              </div>
            )}
          </div>

          <div>
            <label className={labelCls}>Size (px)</label>
            <input
              type="number"
              min={400}
              max={2000}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
              className={inputCls}
            />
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
        </div>
      </div>

      <div className="rounded-2xl border bg-white p-5 shadow-sm lg:sticky lg:top-6 lg:self-start">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900">Preview</h3>
            <p className="mt-1 break-all text-xs text-gray-500">{targetUrl}</p>
          </div>
          <ScanBadge state={scan} />
        </div>

        <div className="mt-6 flex justify-center">
          <canvas
            ref={canvasRef}
            className="rounded-xl border bg-white"
            style={{ maxWidth: "520px", width: "100%", height: "auto" }}
          />
        </div>

        {scan === "fail" && (
          <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
            Our scanner couldn&apos;t read this design. Try raising <b>Scan safety</b>,
            increasing <b>Dot size</b>, or turning on <b>Show light dots</b>.
          </p>
        )}
        <p className="mt-4 text-xs text-gray-500">
          Artistic codes are checked automatically, but always test with a real phone camera
          (iPhone + Android) before printing.
        </p>
      </div>
    </div>
  );
}

function ScanBadge({ state }: { state: ScanState }) {
  if (state === "idle") return null;
  const map = {
    checking: { text: "Checking…", cls: "bg-gray-100 text-gray-600" },
    ok: { text: "✓ Scannable", cls: "bg-green-100 text-green-800" },
    fail: { text: "✕ Not scannable", cls: "bg-red-100 text-red-700" },
  } as const;
  const { text, cls } = map[state];
  return (
    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${cls}`}>{text}</span>
  );
}
