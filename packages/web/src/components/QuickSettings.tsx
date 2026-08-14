import { DEFAULT_CONF, DEFAULT_WALLPAPERS, type Wallpaper } from "@webos-tide/shared";
import { useEffect, useRef, type ReactNode } from "react";
import { configStore } from "../config/configStore";
import { useConfig } from "../config/useConfig";
import { drawWallpaper } from "../lib/wallpaper";
import { notify } from "./notifications";

const ACCENTS: Array<[string, string]> = [
  ["Морской", "#43d9ad"],
  ["Лагуна", "#64b6ff"],
  ["Шартрез", "#b8e34d"],
  ["Янтарь", "#ffb454"],
  ["Коралл", "#ff7a6b"],
  ["Фуксия", "#e467c8"],
];

function hexToConfColor(hex: string, alpha = "ff"): string {
  return `rgba(${hex.slice(1)}${alpha})`;
}

function patch(path: string, value: string): void {
  void configStore.patchValue(path, value);
}

interface QRowProps {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange: (v: number) => void;
}

function QRow({ label, min, max, value, onChange }: QRowProps) {
  return (
    <div className="q-row">
      <label>{label}</label>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output>{value}</output>
    </div>
  );
}

function WallpaperThumb({
  name,
  active,
  accentRgb,
  onClick,
}: {
  name: Wallpaper;
  active: boolean;
  accentRgb: readonly [number, number, number];
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx) drawWallpaper(ctx, 104, 68, name, 1.7, accentRgb);
  }, [name, accentRgb]);

  return (
    <button className={active ? "act" : ""} onClick={onClick}>
      <canvas ref={ref} width={104} height={68} />
      <span>{name}</span>
    </button>
  );
}

export interface QuickSettingsProps {
  onOpenConf: () => void;
}

export function QuickSettings({ onOpenConf }: QuickSettingsProps): ReactNode {
  const config = useConfig();

  return (
    <div id="qs">
      <div className="q-sec">Раскладка</div>
      <div className="q-pills">
        {(["dwindle", "master"] as const).map((v) => (
          <button
            key={v}
            className={"q-p" + (config.general.layout === v ? " act" : "")}
            onClick={() => {
              patch("general:layout", v);
              notify("Раскладка", `layout = ${v}`);
            }}
          >
            {v}
          </button>
        ))}
      </div>

      <div className="q-sec">Геометрия</div>
      <QRow
        label="Скругление"
        min={0}
        max={24}
        value={config.general.rounding}
        onChange={(v) => patch("general:rounding", String(v))}
      />
      <QRow
        label="Рамка"
        min={0}
        max={6}
        value={config.general.borderSize}
        onChange={(v) => patch("general:border_size", String(v))}
      />
      <QRow
        label="gaps_in"
        min={0}
        max={24}
        value={config.general.gapsIn}
        onChange={(v) => patch("general:gaps_in", String(v))}
      />
      <QRow
        label="gaps_out"
        min={0}
        max={40}
        value={config.general.gapsOut}
        onChange={(v) => patch("general:gaps_out", String(v))}
      />

      <div className="q-sec">Окна</div>
      <QRow
        label="Размытие окон"
        min={0}
        max={14}
        value={config.decoration.blurSize}
        onChange={(v) => patch("decoration:blur:size", String(v))}
      />
      <QRow
        label="Неактив. %"
        min={40}
        max={100}
        value={Math.round(config.decoration.inactiveOpacity * 100)}
        onChange={(v) => patch("decoration:inactive_opacity", (v / 100).toFixed(2))}
      />
      <QRow
        label="Скорость аним."
        min={1}
        max={14}
        value={config.animations.speed}
        onChange={(v) => patch("animations:speed", String(v))}
      />

      <div className="q-sec">Акцент</div>
      <div className="q-sw">
        {ACCENTS.map(([name, hex]) => (
          <button
            key={hex}
            style={{ background: hex }}
            title={name}
            onClick={() => {
              patch("misc:accent", hexToConfColor(hex));
              patch(
                "general:col.active_border",
                `${hexToConfColor(hex)} ${hexToConfColor(hex, "99")} 45deg`,
              );
            }}
          />
        ))}
      </div>

      <div className="q-sec">Обои</div>
      <div className="q-wp">
        {DEFAULT_WALLPAPERS.map((name) => (
          <WallpaperThumb
            key={name}
            name={name}
            active={
              !config.misc.wallpaperImage &&
              !config.misc.slideshowEnabled &&
              config.misc.wallpaper === name
            }
            accentRgb={config.misc.accentRgb}
            onClick={() => {
              patch("misc:wallpaper", name);
              // Switching to a procedural pattern only has an effect once any picture/slideshow
              // wallpaper is cleared — Wallpaper.tsx prefers those whenever they're active.
              if (config.misc.wallpaperImage) patch("misc:wallpaper_image", "");
              if (config.misc.slideshowEnabled) patch("misc:slideshow_enabled", "false");
              notify("Обои", name);
            }}
          />
        ))}
      </div>

      {config.misc.slideshowDir && (
        <div className="q-row">
          <label>Слайд-шоу из «{config.misc.slideshowDir}»</label>
          <input
            type="checkbox"
            checked={config.misc.slideshowEnabled}
            onChange={(e) => patch("misc:slideshow_enabled", String(e.target.checked))}
          />
        </div>
      )}
      {config.misc.slideshowEnabled && (
        <QRow
          label="Интервал, с"
          min={3}
          max={300}
          value={config.misc.slideshowIntervalSec}
          onChange={(v) => patch("misc:slideshow_interval", String(v))}
        />
      )}

      {(config.misc.wallpaperImage || config.misc.slideshowEnabled) && (
        <>
          {config.misc.wallpaperImage && !config.misc.slideshowEnabled && (
            <div className="q-row">
              <label>Картинка</label>
              <output
                style={{
                  flex: 1,
                  textAlign: "right",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {config.misc.wallpaperImage.split("/").pop()}
              </output>
            </div>
          )}
          <div className="q-pills">
            {(["cover", "contain", "tile", "center"] as const).map((fit) => (
              <button
                key={fit}
                className={"q-p" + (config.misc.wallpaperFit === fit ? " act" : "")}
                onClick={() => patch("misc:wallpaper_fit", fit)}
              >
                {fit}
              </button>
            ))}
          </div>
          <QRow
            label="Размытие обоев"
            min={0}
            max={40}
            value={config.misc.wallpaperBlur}
            onChange={(v) => patch("misc:wallpaper_blur", String(v))}
          />
          <QRow
            label="Затемнение %"
            min={0}
            max={100}
            value={Math.round(config.misc.wallpaperDim * 100)}
            onChange={(v) => patch("misc:wallpaper_dim", (v / 100).toFixed(2))}
          />
        </>
      )}

      <div className="q-foot">
        <button
          className="btn"
          onClick={() => {
            void configStore.applyText(DEFAULT_CONF).then((res) => {
              if (res.ok) notify("Конфигурация", "Сброс к заводскому webos.conf");
            });
          }}
        >
          Сброс конфига
        </button>
        <button className="btn acc" onClick={onOpenConf}>
          webos.conf ↗
        </button>
      </div>
    </div>
  );
}
