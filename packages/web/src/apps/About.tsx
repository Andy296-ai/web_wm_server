import { BrandIcon } from "../components/icons";

const KEYS: Array<[string, string]> = [
  ["SUPER + Enter / Q", "терминал"],
  ["SUPER + Space", "лаунчер"],
  ["SUPER + C", "закрыть окно"],
  ["SUPER + V", "float / тайл"],
  ["SUPER + M", "полный экран"],
  ["SUPER + 1…0", "воркспейсы"],
  ["SUPER + SHIFT + 1…0", "перенести окно"],
  ["SUPER + стрелки", "фокус"],
  ["SUPER + SHIFT + стрелки", "поменять местами"],
  ["SUPER + CTRL + стрелки", "размер"],
  ["ALT + Tab", "цикл окон"],
  ["SUPER + W", "след. обои"],
  ["SUPER + R", "webos.conf"],
  ["SUPER + /", "эта справка"],
];

export function About() {
  return (
    <div className="about">
      <div className="a-head">
        <BrandIcon />
        <h1>
          web<i>OS</i> Tide
        </h1>
      </div>
      <div className="a-ver">v1.0.4-tide · webwm (dwindle/master) · сборка 2026.08</div>
      <p>
        Тайлинговый веб-десктоп, вдохновлённый <b>Hyprland</b>. Вся система конфигурируется одним
        файлом <b>webos.conf</b>: геометрия, цвета рамок, блюр, обои, автозапуск и горячие клавиши.
        Откройте редактор (<b>SUPER+R</b>), поменяйте что угодно и нажмите <b>Ctrl+S</b> — изменения
        применяются мгновенно.
      </p>
      <p style={{ color: "var(--amber)", fontSize: 12 }}>
        ⚠ Если ваша ОС перехватывает клавишу Super — перепишите бинды в webos.conf на ALT.
      </p>
      <div className="a-sec">Горячие клавиши</div>
      <div className="a-keys">
        {KEYS.map(([kbd, desc]) => (
          <div key={kbd}>
            <span>{desc}</span>
            <kbd>{kbd}</kbd>
          </div>
        ))}
      </div>
    </div>
  );
}
