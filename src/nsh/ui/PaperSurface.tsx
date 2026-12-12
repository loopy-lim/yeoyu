import { Canvas } from "nsh";
import { useThemeAccessor } from "./theme";

export function PaperSurface(props: { wash?: boolean }) {
  const theme = useThemeAccessor();

  return (
    <Canvas
      class="absolute inset-0 pointer-events-none"
      draw={(cx, { width, height }) => {
        if (width <= 0 || height <= 0) return;
        const t = theme();
        if (props.wash) {
          const grad = cx.createLinearGradient(0, height * 0.3, width, height * 0.7);
          grad.addColorStop(0, t.paperEdge);
          grad.addColorStop(1, t.paperEnd);
          cx.fillStyle = grad;
        } else {
          cx.fillStyle = t.paperEdge;
        }
        cx.fillRect(0, 0, width, height);
      }}
    />
  );
}
