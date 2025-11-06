"use client";

import NextImage from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type ImageInfo = {
  width: number;
  height: number;
  size: number;
};

type ProcessedImage = ImageInfo & {
  blob: Blob;
  url: string;
  mimeType: string;
  fileName: string;
};

const ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

const SUPPORTED_CANVAS_EXPORTS = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

const formatBytes = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;

export default function Home() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [originalInfo, setOriginalInfo] = useState<ImageInfo | null>(null);
  const [compressed, setCompressed] = useState<ProcessedImage | null>(null);
  const [quality, setQuality] = useState(0.7);
  const [maxWidth, setMaxWidth] = useState<number | "">("");
  const [maxHeight, setMaxHeight] = useState<number | "">("");
  const [format, setFormat] = useState<"original" | "jpeg" | "png" | "webp">(
    "jpeg",
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      return;
    }

    const url = URL.createObjectURL(file);
    setPreviewUrl(url);

    const image = new Image();
    image.src = url;
    image.onload = () => {
      setOriginalInfo({
        width: image.naturalWidth,
        height: image.naturalHeight,
        size: file.size,
      });
    };
    image.onerror = () => {
      setError("Failed to read image metadata. Please try another file.");
    };

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const reset = useCallback(() => {
    setFile(null);
    setPreviewUrl(null);
    setOriginalInfo(null);
    setCompressed(null);
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }, []);

  const handleFile = useCallback(
    (incomingFile: File | null) => {
      if (!incomingFile) {
        return;
      }

      if (!ACCEPTED_TYPES.includes(incomingFile.type)) {
        setError("Unsupported file type. Choose JPEG, PNG, WEBP, GIF, or AVIF.");
        return;
      }

      setError(null);
      setCompressed(null);
      setFile(incomingFile);
    },
    [],
  );

  const onDrop = useCallback(
    (event: React.DragEvent<HTMLLabelElement>) => {
      event.preventDefault();
      const droppedFile = event.dataTransfer.files?.[0];
      handleFile(droppedFile ?? null);
    },
    [handleFile],
  );

  const onDragOver = useCallback((event: React.DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
  }, []);

  const targetInfo = useMemo(() => {
    if (!originalInfo) {
      return null;
    }

    const widthLimit = typeof maxWidth === "number" ? maxWidth : null;
    const heightLimit = typeof maxHeight === "number" ? maxHeight : null;

    let targetWidth = originalInfo.width;
    let targetHeight = originalInfo.height;

    if (widthLimit || heightLimit) {
      const widthRatio = widthLimit ? widthLimit / originalInfo.width : 1;
      const heightRatio = heightLimit ? heightLimit / originalInfo.height : 1;
      const ratio = Math.min(widthRatio, heightRatio);
      if (ratio < 1) {
        targetWidth = Math.floor(originalInfo.width * ratio);
        targetHeight = Math.floor(originalInfo.height * ratio);
      }
    }

    return { width: targetWidth, height: targetHeight };
  }, [originalInfo, maxWidth, maxHeight]);

  const compress = useCallback(async () => {
    if (!file || !originalInfo) {
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");

      if (!context) {
        throw new Error("Unable to initialize canvas context.");
      }

      const image = document.createElement("img");
      image.src = URL.createObjectURL(file);

      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("Failed to load image."));
      });

      let { width, height } = originalInfo;

      if (targetInfo) {
        width = targetInfo.width;
        height = targetInfo.height;
      }

      canvas.width = width;
      canvas.height = height;

      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);

      URL.revokeObjectURL(image.src);

      let desiredMime =
        format === "jpeg"
          ? "image/jpeg"
          : format === "png"
            ? "image/png"
            : format === "webp"
              ? "image/webp"
              : file.type;

      if (!SUPPORTED_CANVAS_EXPORTS.has(desiredMime)) {
        desiredMime = "image/png";
      }

      const blob = await new Promise<Blob>((resolve, reject) => {
        const qualityParam =
          desiredMime === "image/jpeg" || desiredMime === "image/webp"
            ? quality
            : undefined;
        canvas.toBlob(
          (value) => {
            if (value) {
              resolve(value);
            } else {
              reject(new Error("Compression failed."));
            }
          },
          desiredMime,
          qualityParam,
        );
      });

      const compressedUrl = URL.createObjectURL(blob);
      const fileExtension =
        desiredMime === "image/png"
          ? "png"
          : desiredMime === "image/webp"
            ? "webp"
            : "jpg";

      const outputName = `${
        file.name.replace(/\.[^/.]+$/, "") || "compressed"
      }-${Math.round(quality * 100)}.${fileExtension}`;

      setCompressed({
        blob,
        url: compressedUrl,
        width: canvas.width,
        height: canvas.height,
        size: blob.size,
        mimeType: desiredMime,
        fileName: outputName,
      });
    } catch (compressionError) {
      const message =
        compressionError instanceof Error
          ? compressionError.message
          : "Something went wrong while compressing the image.";
      setError(message);
    } finally {
      setIsProcessing(false);
    }
  }, [file, originalInfo, quality, format, targetInfo]);

  useEffect(() => {
    return () => {
      if (compressed?.url) {
        URL.revokeObjectURL(compressed.url);
      }
    };
  }, [compressed]);

  return (
    <div className="min-h-screen bg-slate-950/5 py-10 text-slate-950 selection:bg-blue-200 selection:text-blue-950 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 sm:px-6">
        <header className="flex flex-col gap-2 text-center sm:text-left">
          <h1 className="text-3xl font-semibold sm:text-4xl">
            Image Compressor
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Drop any image to shrink its size, tune quality, and download a
            production-ready result right in the browser.
          </p>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/70">
          <label
            onDragOver={onDragOver}
            onDrop={onDrop}
            className="flex min-h-[200px] cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center transition-colors hover:border-blue-400 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-400 dark:hover:bg-slate-800/60"
          >
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              className="hidden"
              onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
            />
            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700 dark:bg-blue-500/20 dark:text-blue-200">
              Step 1
            </span>
            <h2 className="text-lg font-medium">Upload or drop your image</h2>
            <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">
              Supports JPEG, PNG, WebP, GIF, and AVIF up to 20 MB. Everything
              happens locally—your files never leave the browser.
            </p>
            {file && (
              <div className="mt-4 flex flex-col items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <span className="font-medium">{file.name}</span>
                {originalInfo && (
                  <span>
                    {originalInfo.width}×{originalInfo.height} ·{" "}
                    {formatBytes(originalInfo.size)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={reset}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-300 dark:hover:text-blue-200"
                >
                  Clear selection
                </button>
              </div>
            )}
          </label>
        </section>

        {file && (
          <section className="grid gap-6 rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/70 lg:grid-cols-[1.2fr_1fr]">
            <div className="flex flex-col gap-6">
              <div className="flex flex-wrap gap-4">
                <div className="flex flex-1 min-w-[180px] flex-col gap-2">
                  <label htmlFor="quality" className="text-sm font-semibold">
                    Quality ({Math.round(quality * 100)}%)
                  </label>
                  <input
                    id="quality"
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={quality}
                    onChange={(event) =>
                      setQuality(Number.parseFloat(event.target.value))
                    }
                    className="accent-blue-500"
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Lower quality reduces file size, best for photos.
                  </p>
                </div>

                <div className="flex min-w-[180px] flex-1 flex-col gap-2">
                  <label htmlFor="format" className="text-sm font-semibold">
                    Output format
                  </label>
                  <select
                    id="format"
                    value={format}
                    onChange={(event) =>
                      setFormat(event.target.value as typeof format)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <option value="jpeg">JPEG (best universal support)</option>
                    <option value="webp">WebP (modern & smaller)</option>
                    <option value="png">PNG (lossless)</option>
                    <option value="original">Keep original format</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-semibold">
                    Max width (px)
                  </label>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={maxWidth}
                    onChange={(event) => {
                      const value = event.target.value;
                      setMaxWidth(value === "" ? "" : Number.parseInt(value, 10));
                    }}
                    placeholder={
                      originalInfo ? originalInfo.width.toString() : "auto"
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Leave blank to keep the original width.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <label className="text-sm font-semibold">
                    Max height (px)
                  </label>
                  <input
                    type="number"
                    min={1}
                    inputMode="numeric"
                    value={maxHeight}
                    onChange={(event) => {
                      const value = event.target.value;
                      setMaxHeight(
                        value === "" ? "" : Number.parseInt(value, 10),
                      );
                    }}
                    placeholder={
                      originalInfo ? originalInfo.height.toString() : "auto"
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Leave blank to keep the original height.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isProcessing}
                onClick={compress}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:bg-blue-400 dark:bg-blue-500 dark:hover:bg-blue-400"
              >
                {isProcessing ? "Compressing…" : "Compress image"}
              </button>

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-600 dark:bg-red-500/10 dark:text-red-200">
                  {error}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-6">
              {previewUrl && (
                <div className="flex w-full flex-col gap-2">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Original
                  </span>
                  <div
                    className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
                    style={{
                      aspectRatio: originalInfo
                        ? `${originalInfo.width}/${originalInfo.height}`
                        : "4/3",
                    }}
                  >
                    <NextImage
                      src={previewUrl}
                      alt="Original preview"
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 400px, 100vw"
                      className="object-contain"
                    />
                  </div>
                </div>
              )}

              {compressed && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Compressed
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-200">
                      {compressed.width}×{compressed.height} ·{" "}
                      {formatBytes(compressed.size)}
                    </span>
                  </div>
                  <div
                    className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
                    style={{
                      aspectRatio: `${compressed.width}/${compressed.height}`,
                    }}
                  >
                    <NextImage
                      src={compressed.url}
                      alt="Compressed preview"
                      fill
                      unoptimized
                      sizes="(min-width: 1024px) 400px, 100vw"
                      className="object-contain"
                    />
                  </div>
                  {originalInfo && (
                    <div className="grid gap-2 rounded-lg bg-slate-100 p-3 text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-300 sm:grid-cols-2">
                      <div>
                        <span className="font-semibold">Saved:</span>{" "}
                        {formatBytes(
                          Math.max(originalInfo.size - compressed.size, 0),
                        )}{" "}
                        (
                        {originalInfo.size
                          ? Math.max(
                              0,
                              100 -
                                Math.round(
                                  (compressed.size / originalInfo.size) * 100,
                                ),
                            )
                          : 0}
                        %)
                      </div>
                      <div>
                        <span className="font-semibold">Format:</span>{" "}
                        {compressed.mimeType}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        downloadBlob(compressed.blob, compressed.fileName)
                      }
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-blue-600 px-4 py-2 text-sm font-semibold text-blue-600 transition hover:bg-blue-50 dark:border-blue-400 dark:text-blue-200 dark:hover:bg-blue-500/10"
                    >
                      Download
                    </button>
                    <a
                      href={compressed.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700/50"
                    >
                      Open
                    </a>
                  </div>
                </div>
              )}
              {!compressed && (
                <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  Adjust options and click “Compress image” to generate a
                  smaller download-ready file. A preview will appear here.
                </p>
              )}
            </div>
          </section>
        )}

        <footer className="pb-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Entirely client-side · No uploads · Built for quick email and web
          sharing.
        </footer>
      </div>
    </div>
  );
}
