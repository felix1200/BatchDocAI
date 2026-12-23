import { createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";

export async function renderPdfPageToPng(pdfBytes: Uint8Array, pageNumber: number): Promise<Uint8Array> {
  if (!Number.isInteger(pageNumber) || pageNumber < 1) throw new Error("INVALID_PDF_PAGE_NUMBER");

  const runtime = globalThis as unknown as Record<string, unknown>;
  runtime.DOMMatrix ??= DOMMatrix;
  runtime.ImageData ??= ImageData;
  runtime.Path2D ??= Path2D;

  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: true,
    stopAtErrors: true,
  });

  let page: Awaited<ReturnType<Awaited<typeof loadingTask.promise>["getPage"]>> | null = null;
  try {
    const pdf = await loadingTask.promise;
    if (pageNumber > pdf.numPages) throw new Error("PDF_PAGE_NUMBER_OUT_OF_RANGE");

    page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const maxDimension = Math.max(baseViewport.width, baseViewport.height);
    const scale = Math.min(2.5, 2400 / maxDimension);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: context as unknown as CanvasRenderingContext2D,
      viewport,
      background: "rgb(255,255,255)",
    }).promise;

    const png = await canvas.encode("png");
    return new Uint8Array(png);
  } finally {
    page?.cleanup();
    await loadingTask.destroy().catch(() => undefined);
  }
}
