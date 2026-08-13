import { useState, type ReactNode } from "react";

const MONTH_NAMES = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];
const WEEKDAY_NAMES = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function Calendar() {
  const today = new Date();
  const [year, setYear] = useState(today.getFullYear());
  const [month, setMonth] = useState(today.getMonth());

  function shift(delta: number): void {
    let m = month + delta;
    let y = year;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setMonth(m);
    setYear(y);
  }

  const first = new Date(year, month, 1);
  const start = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: ReactNode[] = WEEKDAY_NAMES.map((w) => (
    <span key={`w${w}`} className="wd">
      {w}
    </span>
  ));
  for (let i = 0; i < start; i++) {
    const d = new Date(year, month, -(start - i - 1));
    cells.push(
      <span key={`o${i}`} className="dd oth">
        {d.getDate()}
      </span>,
    );
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday =
      d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
    cells.push(
      <span key={`d${d}`} className={"dd" + (isToday ? " today" : "")}>
        {d}
      </span>,
    );
  }

  return (
    <div id="cal">
      <div className="c-hd">
        <button onClick={() => shift(-1)}>‹</button>
        <b>
          {MONTH_NAMES[month]} {year}
        </b>
        <button onClick={() => shift(1)}>›</button>
      </div>
      <div className="c-gr">{cells}</div>
    </div>
  );
}
