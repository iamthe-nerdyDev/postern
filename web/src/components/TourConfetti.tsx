import { useEffect, useMemo, useState, type CSSProperties } from "react";

const COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
  "var(--color-accent-500)",
  "var(--color-accent-700)",
];

type ConfettiStyle = CSSProperties & {
  "--tx": string;
  "--ty": string;
  "--rot": string;
  "--delay": string;
  "--duration": string;
};

export function TourConfetti() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 2600);
    return () => window.clearTimeout(timer);
  }, []);

  const pieces = useMemo(
    () =>
      Array.from({ length: 90 }, (_, i) => {
        const angle = Math.random() * Math.PI * 2;
        const distance = 160 + Math.random() * 420;
        const tx = Math.cos(angle) * distance;
        const ty = Math.sin(angle) * distance - 80;
        const round = Math.random() > 0.72;
        const size = 6 + Math.random() * 6;
        const style: ConfettiStyle = {
          "--tx": `${tx.toFixed(0)}px`,
          "--ty": `${ty.toFixed(0)}px`,
          "--rot": `${(Math.random() * 720 - 360).toFixed(0)}deg`,
          "--delay": `${(Math.random() * 120).toFixed(0)}ms`,
          "--duration": `${(1200 + Math.random() * 700).toFixed(0)}ms`,
          width: `${size.toFixed(0)}px`,
          height: `${(round ? size : 10 + Math.random() * 8).toFixed(0)}px`,
          backgroundColor: COLORS[i % COLORS.length],
          borderRadius: round ? "999px" : "2px",
        };
        return { key: i, style };
      }),
    [],
  );

  if (!visible) return null;

  return (
    <div className="tour-confetti" aria-hidden="true">
      {pieces.map((piece) => (
        <span
          key={piece.key}
          className="tour-confetti__piece"
          style={piece.style}
        />
      ))}
    </div>
  );
}
