"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, Crop, RotateCcw, RotateCw, Upload, WandSparkles } from "lucide-react";

type Point = { x: number; y: number };
type CropRect = { x: number; y: number; width: number; height: number };

export function ReceiptScanner({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [contrast, setContrast] = useState(145);
  const [grayscale, setGrayscale] = useState(true);
  const [returnDays, setReturnDays] = useState("");
  const [manufacturerWarrantyMonths, setManufacturerWarrantyMonths] = useState("");
  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [dragStart, setDragStart] = useState<Point | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const drawPreview = useCallback(() => {
    const source = baseRef.current;
    const canvas = canvasRef.current;
    if (!source || !canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    canvas.width = source.width;
    canvas.height = source.height;
    context.drawImage(source, 0, 0);
    if (crop && crop.width > 8 && crop.height > 8) {
      context.fillStyle = "rgba(0,0,0,.48)";
      context.fillRect(0, 0, canvas.width, crop.y);
      context.fillRect(0, crop.y + crop.height, canvas.width, canvas.height - crop.y - crop.height);
      context.fillRect(0, crop.y, crop.x, crop.height);
      context.fillRect(crop.x + crop.width, crop.y, canvas.width - crop.x - crop.width, crop.height);
      context.strokeStyle = "#377dff";
      context.lineWidth = Math.max(2, canvas.width / 500);
      context.strokeRect(crop.x, crop.y, crop.width, crop.height);
    }
  }, [crop]);

  const processImage = useCallback((image: HTMLImageElement) => {
    const source = document.createElement("canvas");
    const swap = Math.abs(rotation % 180) === 90;
    const width = Math.min(1800, swap ? image.naturalHeight : image.naturalWidth);
    const height = Math.min(2400, swap ? image.naturalWidth : image.naturalHeight);
    source.width = width;
    source.height = height;
    const context = source.getContext("2d");
    if (!context) return;
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate((rotation * Math.PI) / 180);
    context.filter = `${grayscale ? "grayscale(100%) " : ""}contrast(${contrast}%)`;
    const drawWidth = swap ? height : width;
    const drawHeight = swap ? width : height;
    context.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
    context.restore();
    baseRef.current = source;
    setCrop(null);
    const preview = canvasRef.current;
    const previewContext = preview?.getContext("2d");
    if (preview && previewContext) {
      preview.width = source.width;
      preview.height = source.height;
      previewContext.drawImage(source, 0, 0);
    }
  }, [contrast, grayscale, rotation]);

  useEffect(() => {
    if (!previewUrl) return;
    const image = new Image();
    image.onload = () => processImage(image);
    image.onerror = () => setError("Das Bild konnte nicht geöffnet werden.");
    image.src = previewUrl;
  }, [previewUrl, processImage]);

  useEffect(() => {
    drawPreview();
  }, [drawPreview]);

  function loadImage(selected: File) {
    setFile(selected);
    setError("");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (selected.type === "application/pdf") {
      setPreviewUrl("");
      baseRef.current = null;
      return;
    }
    const url = URL.createObjectURL(selected);
    setPreviewUrl(url);
    setError("");
  }

  async function openCamera() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => { if (videoRef.current) videoRef.current.srcObject = stream; });
    } catch {
      setError("Kamerazugriff nicht möglich. Bitte erlaube den Zugriff oder lade eine Datei hoch.");
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  function captureCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d")?.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) loadImage(new File([blob], `bonvault-${Date.now()}.jpg`, { type: "image/jpeg" }));
      closeCamera();
    }, "image/jpeg", 0.92);
  }

  function canvasPoint(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * canvas.width / rect.width)),
      y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * canvas.height / rect.height))
    };
  }

  function beginCrop(event: React.PointerEvent<HTMLCanvasElement>) {
    const point = canvasPoint(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragStart(point);
    setCrop({ x: point.x, y: point.y, width: 0, height: 0 });
  }

  function moveCrop(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragStart) return;
    const point = canvasPoint(event);
    setCrop({
      x: Math.min(dragStart.x, point.x),
      y: Math.min(dragStart.y, point.y),
      width: Math.abs(point.x - dragStart.x),
      height: Math.abs(point.y - dragStart.y)
    });
    requestAnimationFrame(drawPreview);
  }

  function autoCrop() {
    const source = baseRef.current;
    const context = source?.getContext("2d");
    if (!source || !context) return;
    const pixels = context.getImageData(0, 0, source.width, source.height).data;
    let left = source.width, top = source.height, right = 0, bottom = 0;
    const step = Math.max(1, Math.floor(Math.min(source.width, source.height) / 800));
    for (let y = 0; y < source.height; y += step) {
      for (let x = 0; x < source.width; x += step) {
        const index = (y * source.width + x) * 4;
        const brightness = (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
        if (brightness < 238) {
          left = Math.min(left, x); right = Math.max(right, x);
          top = Math.min(top, y); bottom = Math.max(bottom, y);
        }
      }
    }
    if (right <= left || bottom <= top) return;
    const padding = Math.round(Math.min(source.width, source.height) * 0.025);
    setCrop({
      x: Math.max(0, left - padding), y: Math.max(0, top - padding),
      width: Math.min(source.width - Math.max(0, left - padding), right - left + padding * 2),
      height: Math.min(source.height - Math.max(0, top - padding), bottom - top + padding * 2)
    });
    requestAnimationFrame(drawPreview);
  }

  async function upload() {
    if (!file) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let uploadFile = file;
      const source = baseRef.current;
      if (source && file.type !== "application/pdf") {
        const rect = crop && crop.width > 8 && crop.height > 8
          ? crop : { x: 0, y: 0, width: source.width, height: source.height };
        const output = document.createElement("canvas");
        output.width = Math.round(rect.width);
        output.height = Math.round(rect.height);
        output.getContext("2d")?.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, output.width, output.height);
        const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, "image/jpeg", 0.9));
        if (!blob) throw new Error("Bildverarbeitung fehlgeschlagen.");
        uploadFile = new File([blob], "bonvault-scan.jpg", { type: "image/jpeg" });
      }
      const data = new FormData();
      data.set("workspaceId", workspaceId);
      data.set("file", uploadFile);
      if (returnDays) data.set("returnDays", returnDays);
      if (manufacturerWarrantyMonths) data.set("manufacturerWarrantyMonths", manufacturerWarrantyMonths);
      const response = await fetch("/api/receipts", { method: "POST", body: data });
      const result = await response.json() as { id?: string; error?: string };
      if (!response.ok || !result.id) throw new Error(result.error ?? "Upload fehlgeschlagen");
      setMessage("Beleg hochgeladen. Die Texterkennung läuft im Hintergrund.");
      router.push(`/receipts/${result.id}?workspaceId=${workspaceId}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Upload fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-[#282c35] bg-[#121419] p-4 sm:p-6">
      <div className="mb-5">
        <h2 className="font-semibold">Beleg scannen oder hochladen</h2>
        <p className="mt-1 text-sm text-[#9298a5]">JPG, PNG, WebP oder PDF · maximal 20 MB</p>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <button onClick={openCamera} className="inline-flex items-center gap-2 rounded-lg bg-[#377dff] px-3.5 py-2.5 text-sm font-medium"><Camera size={17} /> Kamera öffnen</button>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#363b46] px-3.5 py-2.5 text-sm font-medium hover:bg-[#1b1e25]">
          <Upload size={17} /> Datei auswählen<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => {
            const selected = event.target.files?.[0];
            if (selected) loadImage(selected);
          }} />
        </label>
      </div>
      {cameraOpen && <div className="mb-5">
        <video ref={videoRef} autoPlay playsInline className="max-h-[55vh] w-full rounded-xl bg-black object-contain" />
        <div className="mt-3 flex gap-2">
          <button onClick={captureCamera} className="rounded-lg bg-[#377dff] px-4 py-2 text-sm font-semibold">Foto aufnehmen</button>
          <button onClick={closeCamera} className="rounded-lg border border-[#363b46] px-4 py-2 text-sm">Schließen</button>
        </div>
      </div>}
      {file && <div className="space-y-4">
        {file.type === "application/pdf" ? <div className="rounded-lg border border-[#303540] bg-[#0b0c0f] p-5 text-sm text-[#c4c9d2]">PDF bereit: {file.name}</div> :
          <canvas ref={canvasRef} onPointerDown={beginCrop} onPointerMove={moveCrop} onPointerUp={() => setDragStart(null)} className="max-h-[65vh] w-full touch-none cursor-crosshair rounded-lg border border-[#303540] bg-[#0b0c0f] object-contain" aria-label="Vorschau. Ziehe einen Bereich zum Zuschneiden." />}
        {file.type !== "application/pdf" && <div className="space-y-3 rounded-lg border border-[#282c35] bg-[#0e1014] p-4">
          <div className="flex flex-wrap gap-2">
            <button onClick={autoCrop} className="inline-flex items-center gap-2 rounded-md border border-[#363b46] px-3 py-2 text-xs"><WandSparkles size={15} /> Auto-Zuschnitt</button>
            <button onClick={() => { setCrop(null); requestAnimationFrame(drawPreview); }} className="inline-flex items-center gap-2 rounded-md border border-[#363b46] px-3 py-2 text-xs"><Crop size={15} /> Zuschnitt zurücksetzen</button>
            <button onClick={() => setRotation((value) => value - 90)} className="inline-flex items-center gap-2 rounded-md border border-[#363b46] px-3 py-2 text-xs"><RotateCcw size={15} /> Links drehen</button>
            <button onClick={() => setRotation((value) => value + 90)} className="inline-flex items-center gap-2 rounded-md border border-[#363b46] px-3 py-2 text-xs"><RotateCw size={15} /> Rechts drehen</button>
          </div>
          <label className="block text-xs text-[#b8bec9]">Kontrast: {contrast}%<input className="mt-2 block w-full accent-[#377dff]" type="range" min="100" max="240" value={contrast} onChange={(event) => {
            setContrast(Number(event.target.value));
          }} /></label>
          <label className="flex items-center gap-2 text-xs text-[#b8bec9]"><input type="checkbox" checked={grayscale} onChange={(event) => {
            setGrayscale(event.target.checked);
          }} /> Thermopapier-Kontrast optimieren (Graustufen)</label>
          <p className="text-[11px] text-[#747b88]">Zum manuellen Zuschneiden einen Rahmen auf dem Bild ziehen.</p>
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-[#b8bec9]">Rückgabefrist
            <select value={returnDays} onChange={(event) => setReturnDays(event.target.value)} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm">
              <option value="">Nicht festlegen</option><option value="14">14 Tage</option><option value="30">30 Tage</option><option value="60">60 Tage</option>
            </select>
          </label>
          <label className="block text-xs text-[#b8bec9]">Herstellergarantie
            <select value={manufacturerWarrantyMonths} onChange={(event) => setManufacturerWarrantyMonths(event.target.value)} className="mt-2 block w-full rounded-lg border border-[#303540] bg-[#0b0c0f] px-3 py-2.5 text-sm">
              <option value="">Nicht festlegen</option><option value="12">1 Jahr</option><option value="24">2 Jahre</option><option value="36">3 Jahre</option><option value="60">5 Jahre</option><option value="120">10 Jahre</option>
            </select>
          </label>
        </div>
      </div>}
      {error && <p role="alert" className="mt-4 text-sm text-[#ff858c]">{error}</p>}
      {message && <p role="status" className="mt-4 text-sm text-[#7bd5a0]">{message}</p>}
      <button disabled={!file || busy} onClick={upload} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#377dff] px-4 py-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">
        <Check size={17} /> {busy ? "Wird hochgeladen …" : "Beleg sicher speichern"}
      </button>
    </section>
  );
}
