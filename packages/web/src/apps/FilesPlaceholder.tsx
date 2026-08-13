import { FilesIcon } from "../components/icons";

/** Real file listing needs /api/fs — that's stage 4. This just makes SUPER+F open *something*. */
export function FilesPlaceholder() {
  return (
    <div className="files">
      <div style={{ width: 40, height: 40, color: "var(--acc)" }}>
        <FilesIcon />
      </div>
      <p>Файловый менеджер появится на этапе 4 (нужен /api/fs).</p>
    </div>
  );
}
