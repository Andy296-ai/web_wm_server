import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "../lib/fsApi";
import { getWindowParams } from "./windowParams";

GlobalWorkerOptions.workerSrc = workerUrl;

export function PdfViewer({ windowId }: { windowId: string }) {
  const filePath = getWindowParams(windowId)?.filePath;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!filePath) return;
    let cancelled = false;
    const task = getDocument({ url: mediaUrl(filePath) });
    task.promise
      .then((doc) => {
        if (cancelled) return;
        setPdf(doc);
        setNumPages(doc.numPages);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
      void task.destroy();
    };
  }, [filePath]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    void pdf.getPage(pageNum).then(async (page) => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const viewport = page.getViewport({ scale: 1.3 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      await page.render({ canvas, viewport }).promise;
    });
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNum]);

  if (!filePath) return <div className="pdfv-error">файл не указан</div>;
  if (error) return <div className="pdfv-error">Не удалось открыть PDF: {error}</div>;

  return (
    <div className="pdfv">
      <div className="pdfv-canvas-wrap">
        <canvas ref={canvasRef} />
      </div>
      <div className="pdfv-bar">
        <button className="btn" disabled={pageNum <= 1} onClick={() => setPageNum((p) => p - 1)}>
          ‹
        </button>
        <span>
          {pageNum} / {numPages || "…"}
        </span>
        <button
          className="btn"
          disabled={pageNum >= numPages}
          onClick={() => setPageNum((p) => p + 1)}
        >
          ›
        </button>
      </div>
    </div>
  );
}
