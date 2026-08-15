import type { WebosConfig } from "./types.js";

export const DEFAULT_CONF = `# █ webos.conf — конфигурация webOS «Tide»
# Синтаксис повторяет Hyprland: секции { ключ = значение },
# переменные $имя, бинды bind = МОДЫ, КЛАВИША, ДЕЙСТВИЕ[, арг].
# Правки применяются мгновенно: Ctrl+S в редакторе или SUPER+SHIFT+E.

$accent  = rgba(43d9adff)
$accent2 = rgba(64b6ffcc)
$ink     = rgba(0f171dd9)

general {
    layout = dwindle            # dwindle | master
    gaps_in = 6                 # зазор между окнами
    gaps_out = 14                # зазор от краёв экрана
    border_size = 2
    rounding = 10
    col.active_border = $accent $accent2 45deg
    col.inactive_border = rgba(3c4c5466)
    # super | ctrl+alt | leader — physical Super обычно перехватывается ОС вне fullscreen,
    # поэтому по умолчанию Ctrl+Alt дублирует SUPER, пока не выдан navigator.keyboard.lock()
    mod_key = ctrl+alt
    theme = dark                # dark | light — базовая палитра бара/панелей/текста
}

decoration {
    window_bg = $ink
    active_opacity = 1.0
    inactive_opacity = 0.86
    blur {
        enabled = true
        size = 6
    }
}

animations {
    enabled = true
    speed = 8                   # больше — быстрее
}

misc {
    wallpaper = waves           # waves | grid | peaks | dots | flat — процедурные, без картинки
    # wallpaper_image = pics/sunset.jpg   # путь внутри файлового джейла — картинка вместо процедурных обоев
    # wallpaper_fit = cover               # cover | contain | tile | center
    # wallpaper_blur = 0                  # px, 0-40
    # wallpaper_dim = 0                   # затемнение поверх, 0-1
    # slideshow_enabled = false           # true — обои циклом из slideshow_dir
    # slideshow_dir = pics                # путь внутри файлового джейла
    # slideshow_interval = 30             # секунды, минимум 3
    accent = $accent
    hostname = webos
    ui_font = grotesk            # grotesk | unbounded | mono — шрифт интерфейса
}

apps {
    pdf_ext = pdf
    audio_ext = mp3,flac,wav,ogg,oga,m4a,aac,opus
    video_ext = mp4,webm,mkv,mov,avi
    image_ext = png,jpg,jpeg,gif,webp,svg,bmp,avif
}

dock {
    enabled = true
    apps = terminal,files,conf
}

widgets {
    enabled = true
    weather_location =
}

# Автозапуск при входе
exec-once = terminal

# ── Бинды ──────────────────────────────────────────────
bind = SUPER, Return, exec, terminal
bind = SUPER, Q, exec, terminal
bind = SUPER, Space, launcher
bind = SUPER, C, killactive
bind = SUPER, V, togglefloating
bind = SUPER, M, fullscreen
bind = SUPER, F, exec, files
bind = SUPER, R, exec, conf
bind = SUPER, N, exec, notes
bind = SUPER, W, wallpaper, next
bind = SUPER, Slash, exec, about
bind = ALT, Tab, cyclefocus
bind = SUPER SHIFT, E, reload
bind = SUPER, Left, focus, l
bind = SUPER, Right, focus, r
bind = SUPER, Up, focus, u
bind = SUPER, Down, focus, d
bind = SUPER SHIFT, Left, swap, l
bind = SUPER SHIFT, Right, swap, r
bind = SUPER SHIFT, Up, swap, u
bind = SUPER SHIFT, Down, swap, d
bind = SUPER CTRL, Left, resize, l
bind = SUPER CTRL, Right, resize, r
bind = SUPER CTRL, Up, resize, u
bind = SUPER CTRL, Down, resize, d
bind = SUPER, 1, workspace, 1
bind = SUPER, 2, workspace, 2
bind = SUPER, 3, workspace, 3
bind = SUPER, 4, workspace, 4
bind = SUPER, 5, workspace, 5
bind = SUPER, 6, workspace, 6
bind = SUPER, 7, workspace, 7
bind = SUPER, 8, workspace, 8
bind = SUPER, 9, workspace, 9
bind = SUPER, 0, workspace, 10
bind = SUPER SHIFT, 1, movetoworkspace, 1
bind = SUPER SHIFT, 2, movetoworkspace, 2
bind = SUPER SHIFT, 3, movetoworkspace, 3
bind = SUPER SHIFT, 4, movetoworkspace, 4
bind = SUPER SHIFT, 5, movetoworkspace, 5
bind = SUPER SHIFT, 6, movetoworkspace, 6
bind = SUPER SHIFT, 7, movetoworkspace, 7
bind = SUPER SHIFT, 8, movetoworkspace, 8
bind = SUPER SHIFT, 9, movetoworkspace, 9
bind = SUPER SHIFT, 0, movetoworkspace, 10
`;

export const DEFAULT_WEBOS_CONFIG: WebosConfig = {
  general: {
    layout: "dwindle",
    gapsIn: 6,
    gapsOut: 14,
    borderSize: 2,
    rounding: 10,
    activeBorder: "linear-gradient(45deg, rgba(67, 217, 173, 1.000), rgba(100, 182, 255, 0.800))",
    inactiveBorder: "rgba(60, 76, 84, 0.400)",
    modKey: "ctrl+alt",
    theme: "dark",
  },
  decoration: {
    windowBg: "rgba(15, 23, 29, 0.851)",
    activeOpacity: 1.0,
    inactiveOpacity: 0.86,
    blurEnabled: true,
    blurSize: 6,
  },
  animations: {
    enabled: true,
    speed: 8,
  },
  misc: {
    wallpaper: "waves",
    wallpaperImage: "",
    wallpaperFit: "cover",
    wallpaperBlur: 0,
    wallpaperDim: 0,
    slideshowEnabled: false,
    slideshowDir: "",
    slideshowIntervalSec: 30,
    accent: "rgba(67, 217, 173, 1.000)",
    accentRgb: [67, 217, 173],
    hostname: "webos",
    uiFont: "grotesk",
  },
  apps: {
    pdfExt: ["pdf"],
    audioExt: ["mp3", "flac", "wav", "ogg", "oga", "m4a", "aac", "opus"],
    videoExt: ["mp4", "webm", "mkv", "mov", "avi"],
    imageExt: ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"],
  },
  dock: {
    enabled: true,
    apps: ["terminal", "files", "conf"],
  },
  widgets: {
    enabled: true,
    weatherLocation: "",
  },
  binds: [],
  execs: ["terminal"],
};
